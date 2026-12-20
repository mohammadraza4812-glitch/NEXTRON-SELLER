import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { and, eq, gt } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { admins, sessions, users } from '../db/schema.ts';
import { hashToken } from './security.ts';

interface ClientMeta {
  ws: WebSocket;
  principalType: 'buyer' | 'admin';
  principalId: number;
  alive: boolean;
}

const clients = new Set<ClientMeta>();

function sendSafe(ws: WebSocket, event: string, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ event, payload }));
  }
}

export function emitToBuyer(buyerId: number, event: string, payload: unknown): void {
  for (const client of clients) {
    if (client.principalType === 'buyer' && client.principalId === buyerId) {
      sendSafe(client.ws, event, payload);
    }
  }
}

export function emitToAdmins(event: string, payload: unknown): void {
  for (const client of clients) {
    if (client.principalType === 'admin') {
      sendSafe(client.ws, event, payload);
    }
  }
}

export function emitToOrderParties(buyerId: number, event: string, payload: unknown): void {
  emitToBuyer(buyerId, event, payload);
  emitToAdmins(event, payload);
}

export function attachWebSocketServer(server: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/ws' });

  const heartbeat = setInterval(() => {
    for (const client of clients) {
      if (!client.alive) {
        clients.delete(client);
        client.ws.terminate();
        continue;
      }
      client.alive = false;
      client.ws.ping();
    }
  }, 30000);

  wss.on('close', () => clearInterval(heartbeat));

  wss.on('connection', (ws) => {
    let authedMeta: ClientMeta | null = null;

    const authTimeout = setTimeout(() => {
      if (!authedMeta) {
        sendSafe(ws, 'auth:error', { error: 'Authentication timeout' });
        ws.close(4001, 'Auth timeout');
      }
    }, 10000);

    ws.on('pong', () => {
      if (authedMeta) authedMeta.alive = true;
    });

    ws.on('message', async (rawData) => {
      let msg: { type?: string; token?: string };
      try {
        msg = JSON.parse(rawData.toString());
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        sendSafe(ws, 'pong', { ts: Date.now() });
        return;
      }

      if (msg.type === 'auth' && typeof msg.token === 'string' && msg.token.length > 10) {
        try {
          const tokenHash = hashToken(msg.token);
          const now = new Date();
          const [session] = await db
            .select()
            .from(sessions)
            .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
            .limit(1);

          if (!session) {
            sendSafe(ws, 'auth:error', { error: 'Invalid or expired session' });
            ws.close(4003, 'Unauthorized');
            return;
          }

          if (session.principalType === 'buyer') {
            const [buyer] = await db
              .select({ id: users.id, status: users.status })
              .from(users)
              .where(eq(users.id, session.principalId))
              .limit(1);
            if (!buyer || buyer.status === 'suspended') {
              sendSafe(ws, 'auth:error', { error: 'Account unavailable' });
              ws.close(4003, 'Forbidden');
              return;
            }
          } else {
            const [admin] = await db
              .select({ id: admins.id })
              .from(admins)
              .where(eq(admins.id, session.principalId))
              .limit(1);
            if (!admin) {
              sendSafe(ws, 'auth:error', { error: 'Admin unavailable' });
              ws.close(4003, 'Forbidden');
              return;
            }
          }

          if (authedMeta) {
            clients.delete(authedMeta);
          }
          clearTimeout(authTimeout);
          authedMeta = {
            ws,
            principalType: session.principalType === 'admin' ? 'admin' : 'buyer',
            principalId: session.principalId,
            alive: true,
          };
          clients.add(authedMeta);
          sendSafe(ws, 'auth:ok', {
            principalType: authedMeta.principalType,
            principalId: authedMeta.principalId,
          });
        } catch (err) {
          console.error('WebSocket auth failed:', err);
          sendSafe(ws, 'auth:error', { error: 'Auth error' });
        }
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (authedMeta) {
        clients.delete(authedMeta);
      }
    });
  });

  return wss;
}
