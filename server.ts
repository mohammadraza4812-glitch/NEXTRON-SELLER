import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import express, { type Request, type Response, type NextFunction } from 'express';
import { and, desc, eq, gt, gte, ilike, lte, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  admins,
  conversations,
  listings,
  messages,
  notifications,
  orders,
  passwordResetRequests,
  paymentSubmissions,
  sessions,
  siteSettings,
  users,
  type HistoryEntry,
} from './src/db/schema.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import {
  generateOrderCode,
  generateResetCode,
  generateSessionToken,
  hashPassword,
  hashPaymentReference,
  hashToken,
  maskPaymentReference,
  normalizePaymentReference,
  runAutomatedPaymentVerification,
  sanitizeImageUrl,
  verifyPassword,
} from './src/server/security.ts';
import { ensureUploadDir, resolveSafeUploadPath, saveBase64Image } from './src/server/uploads.ts';
import {
  attachWebSocketServer,
  emitToAdmins,
  emitToBuyer,
  emitToOrderParties,
} from './src/server/ws.ts';
import { runSafeBootstrap, SAMPLE_LISTINGS } from './src/server/seed.ts';

const PORT = Number(process.env['PORT'] || 3000);
const SESSION_TTL_BUYER_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const SESSION_TTL_ADMIN_MS = 1000 * 60 * 60 * 12; // 12 hours

interface BuyerPrincipal {
  id: number;
  username: string;
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
  status: 'active' | 'suspended';
  createdAt: Date;
}

interface AdminPrincipal {
  id: number;
  username: string;
  displayName: string;
  createdAt: Date;
}

interface AuthedRequest extends Request {
  buyer?: BuyerPrincipal;
  admin?: AdminPrincipal;
  rawToken?: string;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '16mb' }));

// Basic security headers compatible with iframe preview
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

async function createSession(principalType: 'buyer' | 'admin', principalId: number) {
  const rawToken = generateSessionToken();
  const tokenHash = hashToken(rawToken);
  const ttl = principalType === 'admin' ? SESSION_TTL_ADMIN_MS : SESSION_TTL_BUYER_MS;
  const expiresAt = new Date(Date.now() + ttl);
  await db.insert(sessions).values({
    tokenHash,
    principalType,
    principalId,
    expiresAt,
  });
  return { token: rawToken, expiresAt: expiresAt.toISOString() };
}

async function requireBuyer(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  try {
    const [session] = await db
      .select()
      .from(sessions)
      .where(
        and(
          eq(sessions.tokenHash, hashToken(token)),
          eq(sessions.principalType, 'buyer'),
          gt(sessions.expiresAt, new Date()),
        ),
      )
      .limit(1);
    if (!session) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    const [buyer] = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        email: users.email,
        avatarUrl: users.avatarUrl,
        status: users.status,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, session.principalId))
      .limit(1);
    if (!buyer) {
      res.status(401).json({ error: 'Account not found.' });
      return;
    }
    if (buyer.status === 'suspended') {
      res.status(403).json({ error: 'This buyer account is currently suspended. Contact admin for review.' });
      return;
    }
    req.buyer = buyer;
    req.rawToken = token;
    next();
  } catch (err) {
    console.error('Buyer auth error:', err);
    res.status(500).json({ error: 'Authentication verification failed.' });
  }
}

async function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  try {
    const [session] = await db
      .select()
      .from(sessions)
      .where(
        and(
          eq(sessions.tokenHash, hashToken(token)),
          eq(sessions.principalType, 'admin'),
          gt(sessions.expiresAt, new Date()),
        ),
      )
      .limit(1);
    if (!session) {
      res.status(401).json({ error: 'Admin session expired or invalid.' });
      return;
    }
    const [admin] = await db
      .select({
        id: admins.id,
        username: admins.username,
        displayName: admins.displayName,
        createdAt: admins.createdAt,
      })
      .from(admins)
      .where(eq(admins.id, session.principalId))
      .limit(1);
    if (!admin) {
      res.status(401).json({ error: 'Admin account not found.' });
      return;
    }
    req.admin = admin;
    req.rawToken = token;
    next();
  } catch (err) {
    console.error('Admin auth error:', err);
    res.status(500).json({ error: 'Admin verification failed.' });
  }
}

async function requireAnyAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  try {
    const [session] = await db
      .select()
      .from(sessions)
      .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date())))
      .limit(1);
    if (!session) {
      res.status(401).json({ error: 'Session expired.' });
      return;
    }
    req.rawToken = token;
    if (session.principalType === 'admin') {
      const [admin] = await db
        .select({ id: admins.id, username: admins.username, displayName: admins.displayName, createdAt: admins.createdAt })
        .from(admins)
        .where(eq(admins.id, session.principalId))
        .limit(1);
      if (!admin) {
        res.status(401).json({ error: 'Admin not found.' });
        return;
      }
      req.admin = admin;
    } else {
      const [buyer] = await db
        .select({
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          email: users.email,
          avatarUrl: users.avatarUrl,
          status: users.status,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(eq(users.id, session.principalId))
        .limit(1);
      if (!buyer || buyer.status === 'suspended') {
        res.status(403).json({ error: 'Account unavailable.' });
        return;
      }
      req.buyer = buyer;
    }
    next();
  } catch (err) {
    console.error('Auth error:', err);
    res.status(500).json({ error: 'Verification error.' });
  }
}

async function pushNotification(
  buyerId: number,
  type: 'order_accepted' | 'order_rejected' | 'order_status' | 'chat_message' | 'password_reset' | 'payment_verified',
  title: string,
  message: string,
  linkOrderId?: number,
) {
  const [created] = await db
    .insert(notifications)
    .values({
      buyerId,
      type,
      title,
      message,
      linkOrderId: linkOrderId ?? null,
    })
    .returning();
  if (created) {
    emitToBuyer(buyerId, 'notification:new', created);
  }
  return created;
}

function appendHistory(existing: HistoryEntry[] | null | undefined, actor: string, action: string): HistoryEntry[] {
  const list = Array.isArray(existing) ? existing.slice(-49) : [];
  list.push({ at: new Date().toISOString(), actor, action });
  return list;
}

async function getSettingMap(): Promise<Record<string, string>> {
  const rows = await db.select().from(siteSettings);
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

function isUniqueViolation(err: unknown): boolean {
  if (typeof err === 'object' && err !== null) {
    const e = err as { code?: string; cause?: { code?: string } };
    return e.code === '23505' || e.cause?.code === '23505';
  }
  return false;
}

// ============================================================================
// PUBLIC CONFIG & HEALTH
// ============================================================================
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/config/public', async (_req, res) => {
  try {
    const s = await getSettingMap();
    res.json({
      paymentUpiId: s['payment_upi_id'] || '',
      acceptGooglePlayRedeem: s['accept_google_play_redeem'] !== 'false',
      autoVerifyEnabled: s['auto_verify_enabled'] !== 'false',
      marketplaceNotice:
        s['marketplace_notice'] ||
        'Verify game terms of service before purchasing or transferring third-party accounts.',
    });
  } catch (err) {
    console.error('Public config error:', err);
    res.status(500).json({ error: 'Unable to load storefront configuration.' });
  }
});

// ============================================================================
// UPLOADS (confined local storage, magic-byte validated)
// ============================================================================
app.post('/api/uploads', requireAnyAuth, (req: AuthedRequest, res) => {
  const parsed = z.object({ dataUrl: z.string().min(30).max(8_000_000) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid image payload.' });
    return;
  }
  try {
    const saved = saveBase64Image(parsed.data.dataUrl);
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
  }
});

app.get('/api/uploads/:filename', (req, res) => {
  const safePath = resolveSafeUploadPath(req.params.filename || '');
  if (!safePath) {
    res.status(404).json({ error: 'Image not found.' });
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
  res.sendFile(safePath);
});

// ============================================================================
// BUYER AUTH
// ============================================================================
const signupSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Username must be at least 3 characters.')
    .max(24, 'Username must be 24 characters or fewer.')
    .regex(/^[a-z0-9_]+$/, 'Username can only contain lowercase letters, numbers, and underscores.'),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(128),
  displayName: z.string().trim().min(2).max(40).optional(),
});

app.post('/api/auth/signup', async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid signup input.' });
    return;
  }
  const { username, password } = parsed.data;
  const displayName = parsed.data.displayName || username;
  if (username === 'admin' || username === 'administrator' || username === 'root') {
    res.status(400).json({ error: 'That username is reserved.' });
    return;
  }
  try {
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
    if (existing) {
      res.status(409).json({ error: 'That username is already taken.' });
      return;
    }
    const [created] = await db
      .insert(users)
      .values({
        username,
        displayName,
        passwordHash: hashPassword(password),
        status: 'active',
      })
      .returning({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        email: users.email,
        avatarUrl: users.avatarUrl,
        status: users.status,
        createdAt: users.createdAt,
      });
    const session = await createSession('buyer', created.id);
    res.status(201).json({ role: 'buyer', user: created, ...session });
  } catch (err) {
    if (isUniqueViolation(err)) {
      res.status(409).json({ error: 'That username is already taken.' });
      return;
    }
    console.error('Signup error:', err);
    res.status(500).json({ error: 'Unable to create account right now.' });
  }
});

const loginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1),
  password: z.string().min(1).max(128),
});

app.post('/api/auth/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter your username and password.' });
    return;
  }
  try {
    const [buyer] = await db
      .select()
      .from(users)
      .where(eq(users.username, parsed.data.username))
      .limit(1);
    if (!buyer || !verifyPassword(parsed.data.password, buyer.passwordHash)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }
    if (buyer.status === 'suspended') {
      res.status(403).json({ error: 'Your account has been suspended by an administrator.' });
      return;
    }
    const session = await createSession('buyer', buyer.id);
    res.json({
      role: 'buyer',
      user: {
        id: buyer.id,
        username: buyer.username,
        displayName: buyer.displayName,
        email: buyer.email,
        avatarUrl: buyer.avatarUrl,
        status: buyer.status,
        createdAt: buyer.createdAt,
      },
      ...session,
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed.' });
  }
});

// Optional Google Sign-In via Firebase Auth ID token
app.post('/api/auth/google', async (req, res) => {
  const parsed = z.object({ idToken: z.string().min(20) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Missing Google sign-in token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(parsed.data.idToken);
    const uid = decoded.uid;
    const email = decoded.email || null;
    const [existing] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    let buyer = existing;
    if (!buyer) {
      const baseUsername = (email ? email.split('@')[0] : 'player')
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '')
        .slice(0, 14) || 'player';
      let candidate = baseUsername;
      if (candidate === 'admin' || candidate === 'administrator' || candidate === 'root') {
        candidate = `user_${uid.slice(0, 6).toLowerCase()}`;
      }
      const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.username, candidate)).limit(1);
      if (taken) {
        candidate = `${candidate}_${uid.slice(0, 5).toLowerCase()}`;
      }
      const [created] = await db
        .insert(users)
        .values({
          uid,
          username: candidate,
          displayName: decoded.name || candidate,
          email,
          avatarUrl: sanitizeImageUrl(decoded.picture) || null,
          status: 'active',
        })
        .returning();
      buyer = created;
    }
    if (buyer.status === 'suspended') {
      res.status(403).json({ error: 'Your account has been suspended by an administrator.' });
      return;
    }
    const session = await createSession('buyer', buyer.id);
    res.json({
      role: 'buyer',
      user: {
        id: buyer.id,
        username: buyer.username,
        displayName: buyer.displayName,
        email: buyer.email,
        avatarUrl: buyer.avatarUrl,
        status: buyer.status,
        createdAt: buyer.createdAt,
      },
      ...session,
    });
  } catch (err) {
    console.error('Google auth verification failed:', err);
    res.status(401).json({ error: 'Unable to verify Google sign-in.' });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  const token = extractBearer(req);
  if (token) {
    await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token))).catch(() => {});
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAnyAuth, async (req: AuthedRequest, res) => {
  if (req.admin) {
    res.json({ role: 'admin', user: req.admin });
    return;
  }
  res.json({ role: 'buyer', user: req.buyer });
});

app.patch('/api/buyer/profile', requireBuyer, async (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      displayName: z.string().trim().min(2).max(40).optional(),
      avatarUrl: z.string().max(300).nullable().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update.' });
    return;
  }
  const updateData: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
  if (parsed.data.displayName !== undefined) {
    updateData.displayName = parsed.data.displayName;
  }
  if (parsed.data.avatarUrl !== undefined) {
    const safeUrl = sanitizeImageUrl(parsed.data.avatarUrl);
    if (parsed.data.avatarUrl && !safeUrl) {
      res.status(400).json({ error: 'Invalid profile picture URL.' });
      return;
    }
    updateData.avatarUrl = safeUrl;
  }
  try {
    const [updated] = await db
      .update(users)
      .set(updateData)
      .where(eq(users.id, req.buyer!.id))
      .returning({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        email: users.email,
        avatarUrl: users.avatarUrl,
        status: users.status,
        createdAt: users.createdAt,
      });
    res.json({ user: updated });
  } catch (err) {
    console.error('Profile update failed:', err);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

// ============================================================================
// PASSWORD RESET REQUESTS (Admin-Approved Flow — Never Exposes Existing Passwords)
// ============================================================================
app.post('/api/auth/password-reset/request', async (req, res) => {
  const parsed = z
    .object({
      username: z.string().trim().toLowerCase().min(3).max(24),
      reason: z.string().trim().max(400).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid buyer username.' });
    return;
  }
  try {
    const [buyer] = await db
      .select({ id: users.id, username: users.username })
      .from(users)
      .where(eq(users.username, parsed.data.username))
      .limit(1);
    if (buyer) {
      const [created] = await db
        .insert(passwordResetRequests)
        .values({
          buyerId: buyer.id,
          username: buyer.username,
          reason: parsed.data.reason || 'Requested via Forgot Password form',
          status: 'pending',
        })
        .returning({ id: passwordResetRequests.id, username: passwordResetRequests.username, status: passwordResetRequests.status, createdAt: passwordResetRequests.createdAt });
      emitToAdmins('reset:new', created);
    }
    // Uniform response to prevent username enumeration
    res.status(201).json({
      ok: true,
      message: 'If that buyer account exists, your password reset request has been sent to the admin for review.',
    });
  } catch (err) {
    console.error('Reset request failed:', err);
    res.status(500).json({ error: 'Unable to submit password reset request.' });
  }
});

app.post('/api/auth/password-reset/complete', async (req, res) => {
  const parsed = z
    .object({
      username: z.string().trim().toLowerCase().min(3).max(24),
      resetCode: z.string().trim().toUpperCase().min(6).max(20),
      newPassword: z.string().min(6, 'Password must be at least 6 characters.').max(128),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset input.' });
    return;
  }
  try {
    const codeHash = hashToken(parsed.data.resetCode.replace(/[^A-Z0-9-]/g, ''));
    const [reqRow] = await db
      .select()
      .from(passwordResetRequests)
      .where(
        and(
          eq(passwordResetRequests.username, parsed.data.username),
          eq(passwordResetRequests.status, 'approved'),
          eq(passwordResetRequests.resetCodeHash, codeHash),
          gt(passwordResetRequests.resetExpiresAt, new Date()),
        ),
      )
      .limit(1);
    if (!reqRow) {
      res.status(400).json({ error: 'Invalid, used, or expired reset code.' });
      return;
    }
    await db
      .update(users)
      .set({ passwordHash: hashPassword(parsed.data.newPassword), updatedAt: new Date() })
      .where(eq(users.id, reqRow.buyerId));
    await db
      .update(passwordResetRequests)
      .set({ resetCodeHash: null, adminNote: `${reqRow.adminNote ? `${reqRow.adminNote} · ` : ''}Completed by buyer` })
      .where(eq(passwordResetRequests.id, reqRow.id));
    await db
      .delete(sessions)
      .where(and(eq(sessions.principalType, 'buyer'), eq(sessions.principalId, reqRow.buyerId)));
    res.json({ ok: true, message: 'Password updated successfully. You can now sign in.' });
  } catch (err) {
    console.error('Complete reset error:', err);
    res.status(500).json({ error: 'Failed to complete password reset.' });
  }
});

// ============================================================================
// ADMIN AUTH (Bootstrap Claim or Secure Server-Side Credential Verification)
// ============================================================================
app.get('/api/admin/auth/status', async (_req, res) => {
  try {
    const rows = await db.select({ id: admins.id }).from(admins).limit(1);
    const hasEnvPass = Boolean(process.env['ADMIN_INITIAL_PASSWORD']?.trim());
    res.json({
      setupRequired: rows.length === 0 && !hasEnvPass,
    });
  } catch (err) {
    console.error('Admin status error:', err);
    res.status(500).json({ error: 'Unable to check admin status.' });
  }
});

app.post('/api/admin/auth/claim', async (req, res) => {
  const parsed = z
    .object({
      username: z
        .string()
        .trim()
        .toLowerCase()
        .min(3)
        .max(24)
        .regex(/^[a-z0-9_]+$/),
      password: z.string().min(8, 'Admin password must be at least 8 characters.').max(128),
      displayName: z.string().trim().min(2).max(40).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup input.' });
    return;
  }
  try {
    if (process.env['ADMIN_INITIAL_PASSWORD']?.trim()) {
      res.status(403).json({ error: 'Admin account is already configured via environment secrets.' });
      return;
    }
    const existing = await db.select({ id: admins.id }).from(admins).limit(1);
    if (existing.length > 0) {
      res.status(403).json({ error: 'Admin account has already been claimed.' });
      return;
    }
    const [created] = await db
      .insert(admins)
      .values({
        username: parsed.data.username,
        displayName: parsed.data.displayName || 'NEXTRON Owner',
        passwordHash: hashPassword(parsed.data.password),
      })
      .returning({
        id: admins.id,
        username: admins.username,
        displayName: admins.displayName,
        createdAt: admins.createdAt,
      });
    const session = await createSession('admin', created.id);
    res.status(201).json({ role: 'admin', user: created, ...session });
  } catch (err) {
    if (isUniqueViolation(err)) {
      res.status(403).json({ error: 'Admin account has already been claimed.' });
      return;
    }
    console.error('Admin claim error:', err);
    res.status(500).json({ error: 'Unable to claim admin account.' });
  }
});

app.post('/api/admin/auth/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter your admin ID and password.' });
    return;
  }
  try {
    const envPass = process.env['ADMIN_INITIAL_PASSWORD']?.trim();
    const envUser = (process.env['ADMIN_INITIAL_USERNAME'] || 'admin').trim().toLowerCase();

    let [adminRow] = await db
      .select()
      .from(admins)
      .where(eq(admins.username, parsed.data.username))
      .limit(1);

    // Allow env-secret admin login to override/bootstrap seamlessly
    if (envPass && parsed.data.username === envUser && parsed.data.password === envPass) {
      if (!adminRow) {
        const [inserted] = await db
          .insert(admins)
          .values({
            username: envUser,
            displayName: 'NEXTRON Owner',
            passwordHash: hashPassword(envPass),
          })
          .returning();
        adminRow = inserted;
      }
      const session = await createSession('admin', adminRow.id);
      res.json({
        role: 'admin',
        user: {
          id: adminRow.id,
          username: adminRow.username,
          displayName: adminRow.displayName,
          createdAt: adminRow.createdAt,
        },
        ...session,
      });
      return;
    }

    if (!adminRow || !verifyPassword(parsed.data.password, adminRow.passwordHash)) {
      res.status(401).json({ error: 'Invalid admin credentials.' });
      return;
    }
    const session = await createSession('admin', adminRow.id);
    res.json({
      role: 'admin',
      user: {
        id: adminRow.id,
        username: adminRow.username,
        displayName: adminRow.displayName,
        createdAt: adminRow.createdAt,
      },
      ...session,
    });
  } catch (err) {
    console.error('Admin login error:', err);
    res.status(500).json({ error: 'Admin login failed.' });
  }
});

app.post('/api/admin/auth/change-password', requireAdmin, async (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password input.' });
    return;
  }
  try {
    const [adminRow] = await db.select().from(admins).where(eq(admins.id, req.admin!.id)).limit(1);
    if (!adminRow || !verifyPassword(parsed.data.currentPassword, adminRow.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    await db
      .update(admins)
      .set({ passwordHash: hashPassword(parsed.data.newPassword), updatedAt: new Date() })
      .where(eq(admins.id, req.admin!.id));
    // Revoke other admin sessions
    await db
      .delete(sessions)
      .where(
        and(
          eq(sessions.principalType, 'admin'),
          eq(sessions.principalId, req.admin!.id),
          ne(sessions.tokenHash, hashToken(req.rawToken || '')),
        ),
      );
    res.json({ ok: true, message: 'Admin password updated securely.' });
  } catch (err) {
    console.error('Change admin password error:', err);
    res.status(500).json({ error: 'Failed to update admin password.' });
  }
});

// ============================================================================
// PUBLIC LISTINGS (Free Fire & Roblox)
// ============================================================================
app.get('/api/listings', async (req, res) => {
  try {
    const gameType = req.query['gameType'];
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    const status = req.query['status'];
    const rank = typeof req.query['rank'] === 'string' ? req.query['rank'].trim() : '';
    const minPrice = req.query['minPrice'] ? Number(req.query['minPrice']) : null;
    const maxPrice = req.query['maxPrice'] ? Number(req.query['maxPrice']) : null;
    const minLevel = req.query['minLevel'] ? Number(req.query['minLevel']) : null;
    const featured = req.query['featured'];
    const sort = typeof req.query['sort'] === 'string' ? req.query['sort'] : 'newest';

    const conditions = [eq(listings.published, true)];
    if (gameType === 'free_fire' || gameType === 'roblox') {
      conditions.push(eq(listings.gameType, gameType));
    }
    if (status === 'available' || status === 'sold') {
      conditions.push(eq(listings.status, status));
    }
    if (featured === 'true') {
      conditions.push(eq(listings.featured, true));
    }
    if (rank && rank !== 'all') {
      conditions.push(ilike(listings.rank, `%${rank}%`));
    }
    if (minPrice !== null && Number.isFinite(minPrice)) {
      conditions.push(gte(listings.priceInr, Math.max(0, Math.floor(minPrice))));
    }
    if (maxPrice !== null && Number.isFinite(maxPrice)) {
      conditions.push(lte(listings.priceInr, Math.floor(maxPrice)));
    }
    if (minLevel !== null && Number.isFinite(minLevel)) {
      conditions.push(gte(listings.level, Math.max(0, Math.floor(minLevel))));
    }
    if (q) {
      conditions.push(
        or(
          ilike(listings.title, `%${q}%`),
          ilike(listings.description, `%${q}%`),
          ilike(listings.rareItems, `%${q}%`),
          ilike(listings.rank, `%${q}%`),
        )!,
      );
    }

    const orderBy =
      sort === 'price_asc'
        ? listings.priceInr
        : sort === 'price_desc'
          ? desc(listings.priceInr)
          : sort === 'level_desc'
            ? desc(listings.level)
            : desc(listings.createdAt);

    const rows = await db
      .select()
      .from(listings)
      .where(and(...conditions))
      .orderBy(orderBy)
      .limit(120);

    res.json({ listings: rows });
  } catch (err) {
    console.error('List listings error:', err);
    res.status(500).json({ error: 'Unable to load listings.' });
  }
});

app.get('/api/listings/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid listing ID.' });
    return;
  }
  try {
    const [row] = await db
      .select()
      .from(listings)
      .where(and(eq(listings.id, id), eq(listings.published, true)))
      .limit(1);
    if (!row) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }
    res.json({ listing: row });
  } catch (err) {
    console.error('Get listing error:', err);
    res.status(500).json({ error: 'Unable to load account details.' });
  }
});

// ============================================================================
// BUYER ORDERS & AUTOMATED PAYMENT VERIFICATION
// ============================================================================
const createOrderSchema = z.object({
  listingId: z.number().int().positive(),
  buyerContact: z.string().trim().min(4, 'Enter an email or phone number for transfer updates.').max(120),
  buyerNote: z.string().trim().max(500).optional(),
});

app.post('/api/orders', requireBuyer, async (req: AuthedRequest, res) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid order request.' });
    return;
  }
  try {
    const [listing] = await db
      .select()
      .from(listings)
      .where(and(eq(listings.id, parsed.data.listingId), eq(listings.published, true)))
      .limit(1);
    if (!listing) {
      res.status(404).json({ error: 'Selected account listing was not found.' });
      return;
    }
    if (listing.status === 'sold') {
      res.status(409).json({ error: 'This account has already been sold.' });
      return;
    }
    const orderCode = generateOrderCode();
    const [created] = await db
      .insert(orders)
      .values({
        orderCode,
        listingId: listing.id,
        buyerId: req.buyer!.id,
        buyerContact: parsed.data.buyerContact,
        buyerNote: parsed.data.buyerNote || '',
        priceInrSnapshot: listing.priceInr,
        gameTypeSnapshot: listing.gameType,
        listingTitleSnapshot: listing.title,
        status: 'pending',
        chatEnabled: false,
        history: appendHistory([], req.buyer!.username, 'Created purchase request'),
      })
      .returning();

    emitToAdmins('order:new', { ...created, buyerUsername: req.buyer!.username });
    res.status(201).json({ order: created });
  } catch (err) {
    console.error('Create order error:', err);
    res.status(500).json({ error: 'Unable to submit purchase request.' });
  }
});

app.get('/api/buyer/orders', requireBuyer, async (req: AuthedRequest, res) => {
  try {
    const rows = await db
      .select({
        id: orders.id,
        orderCode: orders.orderCode,
        listingId: orders.listingId,
        buyerContact: orders.buyerContact,
        buyerNote: orders.buyerNote,
        priceInrSnapshot: orders.priceInrSnapshot,
        gameTypeSnapshot: orders.gameTypeSnapshot,
        listingTitleSnapshot: orders.listingTitleSnapshot,
        status: orders.status,
        adminNote: orders.adminNote,
        chatEnabled: orders.chatEnabled,
        history: orders.history,
        createdAt: orders.createdAt,
        updatedAt: orders.updatedAt,
        conversationId: conversations.id,
        unreadForBuyer: conversations.unreadForBuyer,
      })
      .from(orders)
      .leftJoin(conversations, eq(conversations.orderId, orders.id))
      .where(eq(orders.buyerId, req.buyer!.id))
      .orderBy(desc(orders.createdAt));

    const orderIds = rows.map((r) => r.id);
    let paymentMap = new Map<number, Array<{
      id: number;
      method: string;
      referenceMasked: string;
      submittedAmountInr: number;
      autoVerifyStatus: string;
      autoVerifyScore: number;
      autoVerifyChecks: unknown;
      verificationStatus: string;
      verificationNote: string;
      createdAt: Date;
    }>>();

    if (orderIds.length > 0) {
      const payments = await db
        .select({
          id: paymentSubmissions.id,
          orderId: paymentSubmissions.orderId,
          method: paymentSubmissions.method,
          referenceMasked: paymentSubmissions.referenceMasked,
          submittedAmountInr: paymentSubmissions.submittedAmountInr,
          autoVerifyStatus: paymentSubmissions.autoVerifyStatus,
          autoVerifyScore: paymentSubmissions.autoVerifyScore,
          autoVerifyChecks: paymentSubmissions.autoVerifyChecks,
          verificationStatus: paymentSubmissions.verificationStatus,
          verificationNote: paymentSubmissions.verificationNote,
          createdAt: paymentSubmissions.createdAt,
        })
        .from(paymentSubmissions)
        .where(eq(paymentSubmissions.buyerId, req.buyer!.id))
        .orderBy(desc(paymentSubmissions.createdAt));
      for (const p of payments) {
        const list = paymentMap.get(p.orderId) || [];
        list.push(p);
        paymentMap.set(p.orderId, list);
      }
    }

    res.json({
      orders: rows.map((r) => ({
        ...r,
        payments: paymentMap.get(r.id) || [],
      })),
    });
  } catch (err) {
    console.error('Buyer orders error:', err);
    res.status(500).json({ error: 'Unable to load orders.' });
  }
});

const submitPaymentSchema = z.object({
  method: z.enum(['upi', 'google_play_redeem', 'bank_transfer']),
  reference: z.string().trim().min(6, 'Enter a valid payment reference or redeem code.').max(64),
  submittedAmountInr: z.number().int().positive('Amount must be a positive INR figure.'),
  consentAcknowledged: z.boolean(),
});

// Buyer pre-check endpoint (live structural validation feedback before submit — never stores code)
app.post('/api/orders/:id/payments/precheck', requireBuyer, async (req: AuthedRequest, res) => {
  const orderId = Number(req.params.id);
  const parsed = submitPaymentSchema.safeParse(req.body);
  if (!Number.isInteger(orderId) || !parsed.success) {
    res.status(400).json({ error: 'Provide payment method, reference, and INR amount.' });
    return;
  }
  try {
    const [order] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.buyerId, req.buyer!.id)))
      .limit(1);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const normalizedRef = normalizePaymentReference(parsed.data.method, parsed.data.reference);
    const refHash = hashPaymentReference(normalizedRef);
    const [dup] = await db
      .select({ id: paymentSubmissions.id })
      .from(paymentSubmissions)
      .where(eq(paymentSubmissions.referenceHash, refHash))
      .limit(1);
    const [existingApproved] = await db
      .select({ id: paymentSubmissions.id })
      .from(paymentSubmissions)
      .where(and(eq(paymentSubmissions.orderId, order.id), eq(paymentSubmissions.verificationStatus, 'approved')))
      .limit(1);

    const result = runAutomatedPaymentVerification({
      method: parsed.data.method,
      normalizedRef,
      submittedAmountInr: parsed.data.submittedAmountInr,
      expectedAmountInr: order.priceInrSnapshot,
      consentAcknowledged: parsed.data.consentAcknowledged,
      isDuplicate: Boolean(dup),
      existingApprovedOnOrder: Boolean(existingApproved),
    });

    res.json({
      normalizedMasked: maskPaymentReference(parsed.data.method, normalizedRef),
      ...result,
    });
  } catch (err) {
    console.error('Precheck failed:', err);
    res.status(500).json({ error: 'Automated pre-check failed.' });
  }
});

// Submit payment reference / redeem code with immediate automated verification pipeline
app.post('/api/orders/:id/payments', requireBuyer, async (req: AuthedRequest, res) => {
  const orderId = Number(req.params.id);
  const parsed = submitPaymentSchema.safeParse(req.body);
  if (!Number.isInteger(orderId) || !parsed.success) {
    res.status(400).json({ error: parsed.error?.issues[0]?.message || 'Invalid payment submission.' });
    return;
  }
  if (!parsed.data.consentAcknowledged) {
    res.status(400).json({
      error: 'Please acknowledge the transparency notice before submitting your payment reference or redeem code.',
    });
    return;
  }
  try {
    const settings = await getSettingMap();
    if (parsed.data.method === 'google_play_redeem' && settings['accept_google_play_redeem'] === 'false') {
      res.status(400).json({ error: 'Google Play redeem codes are currently disabled by the admin.' });
      return;
    }

    const [order] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.buyerId, req.buyer!.id)))
      .limit(1);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.status === 'rejected' || order.status === 'completed') {
      res.status(409).json({ error: `Cannot submit payment for an order that is ${order.status}.` });
      return;
    }

    const normalizedRef = normalizePaymentReference(parsed.data.method, parsed.data.reference);
    const refHash = hashPaymentReference(normalizedRef);
    const masked = maskPaymentReference(parsed.data.method, normalizedRef);

    const [dup] = await db
      .select({ id: paymentSubmissions.id })
      .from(paymentSubmissions)
      .where(eq(paymentSubmissions.referenceHash, refHash))
      .limit(1);

    const [existingApproved] = await db
      .select({ id: paymentSubmissions.id })
      .from(paymentSubmissions)
      .where(and(eq(paymentSubmissions.orderId, order.id), eq(paymentSubmissions.verificationStatus, 'approved')))
      .limit(1);

    const autoVerify = runAutomatedPaymentVerification({
      method: parsed.data.method,
      normalizedRef,
      submittedAmountInr: parsed.data.submittedAmountInr,
      expectedAmountInr: order.priceInrSnapshot,
      consentAcknowledged: parsed.data.consentAcknowledged,
      isDuplicate: Boolean(dup),
      existingApprovedOnOrder: Boolean(existingApproved),
    });

    const [submission] = await db
      .insert(paymentSubmissions)
      .values({
        orderId: order.id,
        buyerId: req.buyer!.id,
        method: parsed.data.method,
        referenceMasked: masked,
        referenceValue: normalizedRef,
        referenceHash: refHash,
        submittedAmountInr: parsed.data.submittedAmountInr,
        consentAcknowledged: true,
        autoVerifyStatus: autoVerify.status,
        autoVerifyScore: autoVerify.score,
        autoVerifyChecks: autoVerify.checks,
        verificationStatus: 'pending_review',
        verificationNote:
          autoVerify.status === 'auto_verified_format'
            ? 'Passed automated structure, duplicate, and amount checks. Ready for fast-track authorized admin verification.'
            : autoVerify.status === 'flagged_duplicate'
              ? 'Flagged automatically: matching reference hash already exists.'
              : autoVerify.status === 'format_invalid'
                ? 'Flagged automatically: reference format or pattern requires correction.'
                : autoVerify.status === 'amount_mismatch'
                  ? 'Flagged automatically: submitted INR amount differs from order total.'
                  : 'Queued for manual admin review.',
      })
      .returning({
        id: paymentSubmissions.id,
        orderId: paymentSubmissions.orderId,
        method: paymentSubmissions.method,
        referenceMasked: paymentSubmissions.referenceMasked,
        submittedAmountInr: paymentSubmissions.submittedAmountInr,
        autoVerifyStatus: paymentSubmissions.autoVerifyStatus,
        autoVerifyScore: paymentSubmissions.autoVerifyScore,
        autoVerifyChecks: paymentSubmissions.autoVerifyChecks,
        verificationStatus: paymentSubmissions.verificationStatus,
        verificationNote: paymentSubmissions.verificationNote,
        createdAt: paymentSubmissions.createdAt,
      });

    // Advance order to payment_verification if it was pending or accepted
    if (order.status === 'pending' || order.status === 'accepted') {
      const [updatedOrder] = await db
        .update(orders)
        .set({
          status: 'payment_verification',
          history: appendHistory(
            order.history,
            'auto-verify',
            `Payment submitted (${masked}) — triage: ${autoVerify.status} (${autoVerify.score}/100)`,
          ),
          updatedAt: new Date(),
        })
        .where(eq(orders.id, order.id))
        .returning();
      emitToOrderParties(req.buyer!.id, 'order:updated', updatedOrder);
    }

    await pushNotification(
      req.buyer!.id,
      'order_status',
      `Payment triage complete (${autoVerify.score}/100)`,
      autoVerify.status === 'auto_verified_format'
        ? `Order ${order.orderCode} reference ${masked} passed automated checks and is fast-tracked for authorized admin confirmation.`
        : `Order ${order.orderCode} reference ${masked} was flagged (${autoVerify.status.replace(/_/g, ' ')}) and requires review.`,
      order.id,
    );

    emitToAdmins('payment:new', { ...submission, orderCode: order.orderCode, buyerUsername: req.buyer!.username });
    res.status(201).json({ submission });
  } catch (err) {
    console.error('Payment submission error:', err);
    res.status(500).json({ error: 'Unable to submit payment reference.' });
  }
});

// ============================================================================
// BUYER NOTIFICATIONS
// ============================================================================
app.get('/api/buyer/notifications', requireBuyer, async (req: AuthedRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.buyerId, req.buyer!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(80);
    res.json({ notifications: rows });
  } catch (err) {
    console.error('Notifications error:', err);
    res.status(500).json({ error: 'Unable to load notifications.' });
  }
});

app.post('/api/buyer/notifications/read-all', requireBuyer, async (req: AuthedRequest, res) => {
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(eq(notifications.buyerId, req.buyer!.id));
  res.json({ ok: true });
});

app.post('/api/buyer/notifications/:id/read', requireBuyer, async (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid notification ID.' });
    return;
  }
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.id, id), eq(notifications.buyerId, req.buyer!.id)));
  res.json({ ok: true });
});

// ============================================================================
// REAL-TIME PRIVATE ORDER CHAT (Buyer & Admin)
// ============================================================================
app.get('/api/conversations', requireAnyAuth, async (req: AuthedRequest, res) => {
  try {
    const baseQuery = db
      .select({
        id: conversations.id,
        orderId: conversations.orderId,
        buyerId: conversations.buyerId,
        lastMessagePreview: conversations.lastMessagePreview,
        lastMessageAt: conversations.lastMessageAt,
        unreadForBuyer: conversations.unreadForBuyer,
        unreadForAdmin: conversations.unreadForAdmin,
        orderCode: orders.orderCode,
        orderStatus: orders.status,
        listingTitle: orders.listingTitleSnapshot,
        gameType: orders.gameTypeSnapshot,
        priceInr: orders.priceInrSnapshot,
        buyerUsername: users.username,
        buyerDisplayName: users.displayName,
      })
      .from(conversations)
      .innerJoin(orders, eq(orders.id, conversations.orderId))
      .innerJoin(users, eq(users.id, conversations.buyerId));

    const rows = req.admin
      ? await baseQuery.orderBy(desc(conversations.lastMessageAt)).limit(100)
      : await baseQuery
          .where(and(eq(conversations.buyerId, req.buyer!.id), eq(orders.chatEnabled, true)))
          .orderBy(desc(conversations.lastMessageAt))
          .limit(100);

    res.json({ conversations: rows });
  } catch (err) {
    console.error('List conversations error:', err);
    res.status(500).json({ error: 'Unable to load conversations.' });
  }
});

app.get('/api/conversations/:id/messages', requireAnyAuth, async (req: AuthedRequest, res) => {
  const convId = Number(req.params.id);
  if (!Number.isInteger(convId)) {
    res.status(400).json({ error: 'Invalid conversation ID.' });
    return;
  }
  try {
    const [conv] = await db
      .select({
        id: conversations.id,
        orderId: conversations.orderId,
        buyerId: conversations.buyerId,
        chatEnabled: orders.chatEnabled,
        orderCode: orders.orderCode,
        orderStatus: orders.status,
        listingTitle: orders.listingTitleSnapshot,
      })
      .from(conversations)
      .innerJoin(orders, eq(orders.id, conversations.orderId))
      .where(eq(conversations.id, convId))
      .limit(1);

    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    if (!req.admin && (conv.buyerId !== req.buyer!.id || !conv.chatEnabled)) {
      res.status(403).json({ error: 'You do not have access to this conversation.' });
      return;
    }

    const rows = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, convId))
      .orderBy(messages.createdAt)
      .limit(300);

    // Mark opposite party's messages as read
    const now = new Date();
    if (req.admin) {
      await db
        .update(messages)
        .set({ readAt: now })
        .where(and(eq(messages.conversationId, convId), eq(messages.senderType, 'buyer'), sql`${messages.readAt} IS NULL`));
      await db.update(conversations).set({ unreadForAdmin: 0 }).where(eq(conversations.id, convId));
    } else {
      await db
        .update(messages)
        .set({ readAt: now })
        .where(and(eq(messages.conversationId, convId), eq(messages.senderType, 'admin'), sql`${messages.readAt} IS NULL`));
      await db.update(conversations).set({ unreadForBuyer: 0 }).where(eq(conversations.id, convId));
    }

    emitToOrderParties(conv.buyerId, 'chat:read', {
      conversationId: convId,
      readBy: req.admin ? 'admin' : 'buyer',
      readAt: now.toISOString(),
    });

    res.json({ conversation: conv, messages: rows });
  } catch (err) {
    console.error('Get messages error:', err);
    res.status(500).json({ error: 'Unable to load messages.' });
  }
});

app.post('/api/conversations/:id/messages', requireAnyAuth, async (req: AuthedRequest, res) => {
  const convId = Number(req.params.id);
  const parsed = z.object({ body: z.string().trim().min(1).max(2000) }).safeParse(req.body);
  if (!Number.isInteger(convId) || !parsed.success) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }
  try {
    const [conv] = await db
      .select({
        id: conversations.id,
        orderId: conversations.orderId,
        buyerId: conversations.buyerId,
        unreadForBuyer: conversations.unreadForBuyer,
        unreadForAdmin: conversations.unreadForAdmin,
        chatEnabled: orders.chatEnabled,
        orderCode: orders.orderCode,
      })
      .from(conversations)
      .innerJoin(orders, eq(orders.id, conversations.orderId))
      .where(eq(conversations.id, convId))
      .limit(1);

    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    if (!req.admin && (conv.buyerId !== req.buyer!.id || !conv.chatEnabled)) {
      res.status(403).json({ error: 'Chat is not enabled for this order yet.' });
      return;
    }

    const senderType = req.admin ? 'admin' : 'buyer';
    const senderId = req.admin ? req.admin.id : req.buyer!.id;
    const [created] = await db
      .insert(messages)
      .values({
        conversationId: convId,
        senderType,
        senderId,
        body: parsed.data.body,
      })
      .returning();

    const preview = parsed.data.body.slice(0, 120);
    await db
      .update(conversations)
      .set({
        lastMessagePreview: preview,
        lastMessageAt: new Date(),
        unreadForBuyer: senderType === 'admin' ? conv.unreadForBuyer + 1 : conv.unreadForBuyer,
        unreadForAdmin: senderType === 'buyer' ? conv.unreadForAdmin + 1 : conv.unreadForAdmin,
      })
      .where(eq(conversations.id, convId));

    emitToOrderParties(conv.buyerId, 'chat:message', {
      conversationId: convId,
      orderId: conv.orderId,
      message: created,
    });

    if (senderType === 'admin') {
      await pushNotification(
        conv.buyerId,
        'chat_message',
        `New message on ${conv.orderCode}`,
        preview,
        conv.orderId,
      );
    }

    res.status(201).json({ message: created });
  } catch (err) {
    console.error('Send message error:', err);
    res.status(500).json({ error: 'Unable to send message.' });
  }
});

// ============================================================================
// ADMIN DASHBOARD & OPERATIONS (Protected by requireAdmin)
// ============================================================================
app.get('/api/admin/dashboard', requireAdmin, async (_req, res) => {
  try {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [
      buyerCount,
      orderCounts,
      listingCounts,
      dailyUploadCount,
      pendingResetCount,
      paymentCounts,
    ] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(users),
      db
        .select({
          status: orders.status,
          count: sql<number>`count(*)::int`,
        })
        .from(orders)
        .groupBy(orders.status),
      db
        .select({
          status: listings.status,
          count: sql<number>`count(*)::int`,
        })
        .from(listings)
        .groupBy(listings.status),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(listings)
        .where(gte(listings.createdAt, startOfToday)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(passwordResetRequests)
        .where(eq(passwordResetRequests.status, 'pending')),
      db
        .select({
          autoVerifyStatus: paymentSubmissions.autoVerifyStatus,
          verificationStatus: paymentSubmissions.verificationStatus,
          count: sql<number>`count(*)::int`,
        })
        .from(paymentSubmissions)
        .groupBy(paymentSubmissions.autoVerifyStatus, paymentSubmissions.verificationStatus),
    ]);

    const orderMap: Record<string, number> = {};
    let totalOrders = 0;
    for (const row of orderCounts) {
      orderMap[row.status] = row.count;
      totalOrders += row.count;
    }

    let availableAccounts = 0;
    let soldAccounts = 0;
    for (const row of listingCounts) {
      if (row.status === 'available') availableAccounts = row.count;
      if (row.status === 'sold') soldAccounts = row.count;
    }

    let pendingPayments = 0;
    let fastTrackReady = 0;
    let flaggedDuplicates = 0;
    for (const p of paymentCounts) {
      if (p.verificationStatus === 'pending_review') {
        pendingPayments += p.count;
        if (p.autoVerifyStatus === 'auto_verified_format') fastTrackReady += p.count;
        if (p.autoVerifyStatus === 'flagged_duplicate') flaggedDuplicates += p.count;
      }
    }

    res.json({
      stats: {
        totalBuyers: buyerCount[0]?.count ?? 0,
        totalOrders,
        pendingRequests: orderMap['pending'] ?? 0,
        acceptedOrders: orderMap['accepted'] ?? 0,
        paymentVerificationOrders: orderMap['payment_verification'] ?? 0,
        processingOrders: orderMap['processing'] ?? 0,
        completedOrders: orderMap['completed'] ?? 0,
        rejectedOrders: orderMap['rejected'] ?? 0,
        availableAccounts,
        soldAccounts,
        dailyUploads: dailyUploadCount[0]?.count ?? 0,
        pendingResets: pendingResetCount[0]?.count ?? 0,
        pendingPayments,
        fastTrackReady,
        flaggedDuplicates,
      },
    });
  } catch (err) {
    console.error('Admin dashboard error:', err);
    res.status(500).json({ error: 'Unable to load dashboard metrics.' });
  }
});

// Admin Listings CRUD
const listingPayloadSchema = z.object({
  gameType: z.enum(['free_fire', 'roblox']),
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(2500),
  priceInr: z.number().int().min(1).max(10_000_000),
  status: z.enum(['available', 'sold']).optional(),
  published: z.boolean().optional(),
  featured: z.boolean().optional(),
  level: z.number().int().min(1).max(9999).default(1),
  rank: z.string().trim().min(1).max(60).default('Unranked'),
  diamondsOrRobux: z.number().int().min(0).max(100_000_000).default(0),
  rareItems: z.string().trim().max(1500).default(''),
  region: z.string().trim().max(60).default('India'),
  screenshots: z.array(z.string().max(400)).max(10).default([]),
});

app.get('/api/admin/listings', requireAdmin, async (_req, res) => {
  try {
    const rows = await db.select().from(listings).orderBy(desc(listings.createdAt));
    res.json({ listings: rows });
  } catch (err) {
    console.error('Admin listings error:', err);
    res.status(500).json({ error: 'Unable to load listings.' });
  }
});

app.post('/api/admin/listings', requireAdmin, async (req: AuthedRequest, res) => {
  const parsed = listingPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid listing data.' });
    return;
  }
  const safeShots = parsed.data.screenshots
    .map((u) => sanitizeImageUrl(u))
    .filter((u): u is string => Boolean(u));

  try {
    const [created] = await db
      .insert(listings)
      .values({
        ...parsed.data,
        screenshots: safeShots,
        status: parsed.data.status || 'available',
        published: parsed.data.published ?? true,
        featured: parsed.data.featured ?? false,
        history: appendHistory([], req.admin!.username, 'Created listing'),
      })
      .returning();
    res.status(201).json({ listing: created });
  } catch (err) {
    console.error('Create listing error:', err);
    res.status(500).json({ error: 'Unable to create listing.' });
  }
});

app.patch('/api/admin/listings/:id', requireAdmin, async (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const parsed = listingPayloadSchema.partial().safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    res.status(400).json({ error: 'Invalid listing update.' });
    return;
  }
  try {
    const [existing] = await db.select().from(listings).where(eq(listings.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }
    const changes: string[] = [];
    if (parsed.data.status && parsed.data.status !== existing.status) changes.push(`Status -> ${parsed.data.status}`);
    if (parsed.data.published !== undefined && parsed.data.published !== existing.published)
      changes.push(parsed.data.published ? 'Published' : 'Unpublished');
    if (parsed.data.priceInr !== undefined && parsed.data.priceInr !== existing.priceInr)
      changes.push(`Price -> INR ${parsed.data.priceInr}`);
    const actionText = changes.length ? changes.join(', ') : 'Updated account details';

    const updateFields: Partial<typeof listings.$inferInsert> = {
      ...parsed.data,
      updatedAt: new Date(),
      history: appendHistory(existing.history, req.admin!.username, actionText),
    };
    if (parsed.data.screenshots) {
      updateFields.screenshots = parsed.data.screenshots
        .map((u) => sanitizeImageUrl(u))
        .filter((u): u is string => Boolean(u));
    }

    const [updated] = await db.update(listings).set(updateFields).where(eq(listings.id, id)).returning();
    res.json({ listing: updated });
  } catch (err) {
    console.error('Update listing error:', err);
    res.status(500).json({ error: 'Unable to update listing.' });
  }
});

app.delete('/api/admin/listings/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid listing ID.' });
    return;
  }
  await db.delete(listings).where(eq(listings.id, id));
  res.json({ ok: true });
});

app.post('/api/admin/listings/load-samples', requireAdmin, async (_req, res) => {
  try {
    await db.insert(listings).values(SAMPLE_LISTINGS);
    res.json({ ok: true });
  } catch (err) {
    console.error('Load samples error:', err);
    res.status(500).json({ error: 'Unable to load sample catalog.' });
  }
});

// Admin Order Management
app.get('/api/admin/orders', requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: orders.id,
        orderCode: orders.orderCode,
        listingId: orders.listingId,
        buyerId: orders.buyerId,
        buyerUsername: users.username,
        buyerDisplayName: users.displayName,
        buyerContact: orders.buyerContact,
        buyerNote: orders.buyerNote,
        priceInrSnapshot: orders.priceInrSnapshot,
        gameTypeSnapshot: orders.gameTypeSnapshot,
        listingTitleSnapshot: orders.listingTitleSnapshot,
        status: orders.status,
        adminNote: orders.adminNote,
        chatEnabled: orders.chatEnabled,
        history: orders.history,
        createdAt: orders.createdAt,
        updatedAt: orders.updatedAt,
        conversationId: conversations.id,
        unreadForAdmin: conversations.unreadForAdmin,
      })
      .from(orders)
      .innerJoin(users, eq(users.id, orders.buyerId))
      .leftJoin(conversations, eq(conversations.orderId, orders.id))
      .orderBy(desc(orders.createdAt));

    res.json({ orders: rows });
  } catch (err) {
    console.error('Admin orders error:', err);
    res.status(500).json({ error: 'Unable to load orders.' });
  }
});

app.patch('/api/admin/orders/:id/status', requireAdmin, async (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const parsed = z
    .object({
      status: z.enum(['pending', 'accepted', 'payment_verification', 'processing', 'completed', 'rejected']),
      adminNote: z.string().trim().max(500).optional(),
      markListingSold: z.boolean().optional(),
    })
    .safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    res.status(400).json({ error: 'Invalid order status update.' });
    return;
  }
  try {
    const [existing] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const shouldEnableChat =
      existing.chatEnabled || ['accepted', 'payment_verification', 'processing', 'completed'].includes(parsed.data.status);

    let convId: number | null = null;
    if (shouldEnableChat) {
      const [conv] = await db
        .select()
        .from(conversations)
        .where(eq(conversations.orderId, existing.id))
        .limit(1);
      if (!conv) {
        const [newConv] = await db
          .insert(conversations)
          .values({
            orderId: existing.id,
            buyerId: existing.buyerId,
            lastMessagePreview: 'Order accepted. Private chat is now open.',
          })
          .returning();
        convId = newConv.id;
        // Insert an initial welcome message from admin so buyer immediately sees context on clicking Chat
        await db.insert(messages).values({
          conversationId: newConv.id,
          senderType: 'admin',
          senderId: req.admin!.id,
          body: `Your request for "${existing.listingTitleSnapshot}" (${existing.orderCode}) has been accepted. You can reply here for payment confirmation and account handover steps.`,
        });
        await db
          .update(conversations)
          .set({ unreadForBuyer: 1, lastMessageAt: new Date() })
          .where(eq(conversations.id, newConv.id));
      } else {
        convId = conv.id;
      }
    }

    const [updated] = await db
      .update(orders)
      .set({
        status: parsed.data.status,
        adminNote: parsed.data.adminNote ?? existing.adminNote,
        chatEnabled: shouldEnableChat,
        history: appendHistory(
          existing.history,
          req.admin!.username,
          `Status changed to ${parsed.data.status.replace(/_/g, ' ')}${parsed.data.adminNote ? ` — ${parsed.data.adminNote}` : ''}`,
        ),
        updatedAt: new Date(),
      })
      .where(eq(orders.id, id))
      .returning();

    if ((parsed.data.markListingSold || parsed.data.status === 'completed') && existing.listingId) {
      const [listingRow] = await db.select().from(listings).where(eq(listings.id, existing.listingId)).limit(1);
      if (listingRow && listingRow.status !== 'sold') {
        await db
          .update(listings)
          .set({
            status: 'sold',
            history: appendHistory(listingRow.history, req.admin!.username, `Marked sold via order ${existing.orderCode}`),
            updatedAt: new Date(),
          })
          .where(eq(listings.id, listingRow.id));
      }
    }

    const notifType =
      parsed.data.status === 'accepted'
        ? 'order_accepted'
        : parsed.data.status === 'rejected'
          ? 'order_rejected'
          : 'order_status';
    const prettyStatus = parsed.data.status.replace(/_/g, ' ');
    await pushNotification(
      existing.buyerId,
      notifType,
      parsed.data.status === 'accepted'
        ? `Order ${existing.orderCode} accepted`
        : `Order ${existing.orderCode}: ${prettyStatus}`,
      parsed.data.status === 'accepted'
        ? 'Your purchase request was accepted. Click Chat on your order to talk directly with the admin.'
        : parsed.data.adminNote || `Order status updated to ${prettyStatus}.`,
      existing.id,
    );

    emitToOrderParties(existing.buyerId, 'order:updated', { ...updated, conversationId: convId });
    res.json({ order: { ...updated, conversationId: convId } });
  } catch (err) {
    console.error('Update order status error:', err);
    res.status(500).json({ error: 'Unable to update order status.' });
  }
});

// Admin Payment & Redeem Code Submissions (Masked in Bulk List; Authorized Reveal Endpoint)
app.get('/api/admin/payments', requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: paymentSubmissions.id,
        orderId: paymentSubmissions.orderId,
        orderCode: orders.orderCode,
        orderStatus: orders.status,
        expectedAmountInr: orders.priceInrSnapshot,
        listingTitle: orders.listingTitleSnapshot,
        buyerId: paymentSubmissions.buyerId,
        buyerUsername: users.username,
        method: paymentSubmissions.method,
        referenceMasked: paymentSubmissions.referenceMasked,
        submittedAmountInr: paymentSubmissions.submittedAmountInr,
        consentAcknowledged: paymentSubmissions.consentAcknowledged,
        autoVerifyStatus: paymentSubmissions.autoVerifyStatus,
        autoVerifyScore: paymentSubmissions.autoVerifyScore,
        autoVerifyChecks: paymentSubmissions.autoVerifyChecks,
        verificationStatus: paymentSubmissions.verificationStatus,
        verificationNote: paymentSubmissions.verificationNote,
        verifiedAt: paymentSubmissions.verifiedAt,
        createdAt: paymentSubmissions.createdAt,
      })
      .from(paymentSubmissions)
      .innerJoin(orders, eq(orders.id, paymentSubmissions.orderId))
      .innerJoin(users, eq(users.id, paymentSubmissions.buyerId))
      .orderBy(desc(paymentSubmissions.createdAt));

    res.json({ payments: rows });
  } catch (err) {
    console.error('Admin payments error:', err);
    res.status(500).json({ error: 'Unable to load payment submissions.' });
  }
});

// Authorized reveal for copying a specific payment reference/code by admin
app.post('/api/admin/payments/:id/reveal', requireAdmin, async (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid payment ID.' });
    return;
  }
  try {
    const [row] = await db
      .select({
        id: paymentSubmissions.id,
        referenceValue: paymentSubmissions.referenceValue,
        method: paymentSubmissions.method,
      })
      .from(paymentSubmissions)
      .where(eq(paymentSubmissions.id, id))
      .limit(1);
    if (!row) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    res.json({ referenceValue: row.referenceValue, method: row.method });
  } catch (err) {
    console.error('Reveal payment ref error:', err);
    res.status(500).json({ error: 'Unable to retrieve reference.' });
  }
});

// Batch re-run automated verification checks across all pending submissions
app.post('/api/admin/payments/reverify-all', requireAdmin, async (_req, res) => {
  try {
    const pendingSubs = await db
      .select()
      .from(paymentSubmissions)
      .where(eq(paymentSubmissions.verificationStatus, 'pending_review'));

    let processed = 0;
    let fastTrackReady = 0;
    let flagged = 0;

    for (const sub of pendingSubs) {
      const [order] = await db.select().from(orders).where(eq(orders.id, sub.orderId)).limit(1);
      if (!order) continue;

      const [dup] = await db
        .select({ id: paymentSubmissions.id })
        .from(paymentSubmissions)
        .where(and(eq(paymentSubmissions.referenceHash, sub.referenceHash), ne(paymentSubmissions.id, sub.id)))
        .limit(1);
      const [approvedOther] = await db
        .select({ id: paymentSubmissions.id })
        .from(paymentSubmissions)
        .where(
          and(
            eq(paymentSubmissions.orderId, sub.orderId),
            eq(paymentSubmissions.verificationStatus, 'approved'),
            ne(paymentSubmissions.id, sub.id),
          ),
        )
        .limit(1);

      const autoVerify = runAutomatedPaymentVerification({
        method: sub.method,
        normalizedRef: sub.referenceValue,
        submittedAmountInr: sub.submittedAmountInr,
        expectedAmountInr: order.priceInrSnapshot,
        consentAcknowledged: sub.consentAcknowledged,
        isDuplicate: Boolean(dup),
        existingApprovedOnOrder: Boolean(approvedOther),
      });

      await db
        .update(paymentSubmissions)
        .set({
          autoVerifyStatus: autoVerify.status,
          autoVerifyScore: autoVerify.score,
          autoVerifyChecks: autoVerify.checks,
        })
        .where(eq(paymentSubmissions.id, sub.id));

      processed += 1;
      if (autoVerify.status === 'auto_verified_format') fastTrackReady += 1;
      else flagged += 1;
    }

    res.json({ processed, fastTrackReady, flagged });
  } catch (err) {
    console.error('Batch reverify error:', err);
    res.status(500).json({ error: 'Unable to re-run automated checks.' });
  }
});

// Safe CSV audit export (masked references only — never exports raw redeem codes)
function csvEscape(val: unknown): string {
  const str = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

app.get('/api/admin/payments/export.csv', requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select({
        orderCode: orders.orderCode,
        buyerUsername: users.username,
        method: paymentSubmissions.method,
        referenceMasked: paymentSubmissions.referenceMasked,
        submittedAmountInr: paymentSubmissions.submittedAmountInr,
        expectedAmountInr: orders.priceInrSnapshot,
        autoVerifyStatus: paymentSubmissions.autoVerifyStatus,
        autoVerifyScore: paymentSubmissions.autoVerifyScore,
        verificationStatus: paymentSubmissions.verificationStatus,
        createdAt: paymentSubmissions.createdAt,
        verifiedAt: paymentSubmissions.verifiedAt,
      })
      .from(paymentSubmissions)
      .innerJoin(orders, eq(orders.id, paymentSubmissions.orderId))
      .innerJoin(users, eq(users.id, paymentSubmissions.buyerId))
      .orderBy(desc(paymentSubmissions.createdAt));

    const header = [
      'Order Code',
      'Buyer',
      'Method',
      'Masked Reference',
      'Submitted INR',
      'Expected INR',
      'Auto-Verify Status',
      'Score',
      'Verification Status',
      'Submitted At',
      'Verified At',
    ].join(',');

    const lines = rows.map((r) =>
      [
        r.orderCode,
        r.buyerUsername,
        r.method,
        r.referenceMasked,
        r.submittedAmountInr,
        r.expectedAmountInr,
        r.autoVerifyStatus,
        r.autoVerifyScore,
        r.verificationStatus,
        r.createdAt.toISOString(),
        r.verifiedAt ? r.verifiedAt.toISOString() : '',
      ]
        .map(csvEscape)
        .join(','),
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="nextron-payment-audit-masked.csv"');
    res.send([header, ...lines].join('\n'));
  } catch (err) {
    console.error('Export CSV error:', err);
    res.status(500).json({ error: 'Unable to export audit CSV.' });
  }
});

// Re-run automated verification checks on a submission
app.post('/api/admin/payments/:id/reverify', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid payment ID.' });
    return;
  }
  try {
    const [sub] = await db.select().from(paymentSubmissions).where(eq(paymentSubmissions.id, id)).limit(1);
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    const [order] = await db.select().from(orders).where(eq(orders.id, sub.orderId)).limit(1);
    if (!order) {
      res.status(404).json({ error: 'Related order not found.' });
      return;
    }
    const [dup] = await db
      .select({ id: paymentSubmissions.id })
      .from(paymentSubmissions)
      .where(and(eq(paymentSubmissions.referenceHash, sub.referenceHash), ne(paymentSubmissions.id, sub.id)))
      .limit(1);
    const [approvedOther] = await db
      .select({ id: paymentSubmissions.id })
      .from(paymentSubmissions)
      .where(
        and(
          eq(paymentSubmissions.orderId, sub.orderId),
          eq(paymentSubmissions.verificationStatus, 'approved'),
          ne(paymentSubmissions.id, sub.id),
        ),
      )
      .limit(1);

    const autoVerify = runAutomatedPaymentVerification({
      method: sub.method,
      normalizedRef: sub.referenceValue,
      submittedAmountInr: sub.submittedAmountInr,
      expectedAmountInr: order.priceInrSnapshot,
      consentAcknowledged: sub.consentAcknowledged,
      isDuplicate: Boolean(dup),
      existingApprovedOnOrder: Boolean(approvedOther),
    });

    const [updated] = await db
      .update(paymentSubmissions)
      .set({
        autoVerifyStatus: autoVerify.status,
        autoVerifyScore: autoVerify.score,
        autoVerifyChecks: autoVerify.checks,
      })
      .where(eq(paymentSubmissions.id, id))
      .returning({
        id: paymentSubmissions.id,
        autoVerifyStatus: paymentSubmissions.autoVerifyStatus,
        autoVerifyScore: paymentSubmissions.autoVerifyScore,
        autoVerifyChecks: paymentSubmissions.autoVerifyChecks,
      });

    res.json({ payment: updated });
  } catch (err) {
    console.error('Reverify error:', err);
    res.status(500).json({ error: 'Failed to re-run automated checks.' });
  }
});

app.post('/api/admin/payments/:id/decision', requireAdmin, async (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const parsed = z
    .object({
      decision: z.enum(['approved', 'rejected']),
      note: z.string().trim().max(400).optional(),
      advanceOrderToProcessing: z.boolean().optional(),
    })
    .safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    res.status(400).json({ error: 'Invalid verification decision.' });
    return;
  }
  try {
    const [sub] = await db.select().from(paymentSubmissions).where(eq(paymentSubmissions.id, id)).limit(1);
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    const [updated] = await db
      .update(paymentSubmissions)
      .set({
        verificationStatus: parsed.data.decision,
        verificationNote:
          parsed.data.note ||
          (parsed.data.decision === 'approved'
            ? 'Authorized admin confirmed payment receipt.'
            : 'Payment reference could not be verified.'),
        verifiedByAdminId: req.admin!.id,
        verifiedAt: new Date(),
      })
      .where(eq(paymentSubmissions.id, id))
      .returning({
        id: paymentSubmissions.id,
        orderId: paymentSubmissions.orderId,
        verificationStatus: paymentSubmissions.verificationStatus,
        verificationNote: paymentSubmissions.verificationNote,
        verifiedAt: paymentSubmissions.verifiedAt,
      });

    const [order] = await db.select().from(orders).where(eq(orders.id, sub.orderId)).limit(1);
    if (order) {
      if (parsed.data.decision === 'approved' && parsed.data.advanceOrderToProcessing) {
        const [conv] = await db.select().from(conversations).where(eq(conversations.orderId, order.id)).limit(1);
        if (!conv) {
          await db.insert(conversations).values({
            orderId: order.id,
            buyerId: order.buyerId,
            lastMessagePreview: 'Payment verified. Transfer coordination open.',
          });
        }
        const [updatedOrder] = await db
          .update(orders)
          .set({
            status: 'processing',
            chatEnabled: true,
            history: appendHistory(order.history, req.admin!.username, 'Payment verified — order moved to processing'),
            updatedAt: new Date(),
          })
          .where(eq(orders.id, order.id))
          .returning();
        emitToOrderParties(order.buyerId, 'order:updated', updatedOrder);
      }

      await pushNotification(
        order.buyerId,
        'payment_verified',
        parsed.data.decision === 'approved'
          ? `Payment verified for ${order.orderCode}`
          : `Payment declined for ${order.orderCode}`,
        parsed.data.note ||
          (parsed.data.decision === 'approved'
            ? 'Authorized admin confirmed your payment reference. Handover will proceed in order chat.'
            : 'Please double-check your payment reference or contact admin in chat.'),
        order.id,
      );
    }

    res.json({ payment: updated });
  } catch (err) {
    console.error('Payment decision error:', err);
    res.status(500).json({ error: 'Unable to record verification decision.' });
  }
});

// Admin Buyers Management
app.get('/api/admin/buyers', requireAdmin, async (_req, res) => {
  try {
    const buyerRows = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        email: users.email,
        avatarUrl: users.avatarUrl,
        status: users.status,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt));

    const orderStats = await db
      .select({
        buyerId: orders.buyerId,
        totalOrders: sql<number>`count(*)::int`,
        completedOrders: sql<number>`count(*) filter (where ${orders.status} = 'completed')::int`,
      })
      .from(orders)
      .groupBy(orders.buyerId);

    const statMap = new Map(orderStats.map((s) => [s.buyerId, s]));
    res.json({
      buyers: buyerRows.map((b) => ({
        ...b,
        totalOrders: statMap.get(b.id)?.totalOrders ?? 0,
        completedOrders: statMap.get(b.id)?.completedOrders ?? 0,
      })),
    });
  } catch (err) {
    console.error('Admin buyers error:', err);
    res.status(500).json({ error: 'Unable to load buyers.' });
  }
});

app.patch('/api/admin/buyers/:id/status', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const parsed = z.object({ status: z.enum(['active', 'suspended']) }).safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  const [updated] = await db
    .update(users)
    .set({ status: parsed.data.status, updatedAt: new Date() })
    .where(eq(users.id, id))
    .returning({
      id: users.id,
      username: users.username,
      status: users.status,
    });
  if (!updated) {
    res.status(404).json({ error: 'Buyer not found.' });
    return;
  }
  if (parsed.data.status === 'suspended') {
    await db
      .delete(sessions)
      .where(and(eq(sessions.principalType, 'buyer'), eq(sessions.principalId, id)));
  }
  res.json({ buyer: updated });
});

app.get('/api/admin/buyers/:id/orders', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid buyer ID.' });
    return;
  }
  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.buyerId, id))
    .orderBy(desc(orders.createdAt));
  res.json({ orders: rows });
});

// Admin Password Reset Requests
app.get('/api/admin/password-resets', requireAdmin, async (_req, res) => {
  const rows = await db
    .select({
      id: passwordResetRequests.id,
      buyerId: passwordResetRequests.buyerId,
      username: passwordResetRequests.username,
      reason: passwordResetRequests.reason,
      status: passwordResetRequests.status,
      adminNote: passwordResetRequests.adminNote,
      resolvedAt: passwordResetRequests.resolvedAt,
      createdAt: passwordResetRequests.createdAt,
    })
    .from(passwordResetRequests)
    .orderBy(desc(passwordResetRequests.createdAt));
  res.json({ requests: rows });
});

app.post('/api/admin/password-resets/:id/decision', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const parsed = z
    .object({
      decision: z.enum(['approved', 'rejected']),
      adminNote: z.string().trim().max(400).optional(),
    })
    .safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    res.status(400).json({ error: 'Invalid decision.' });
    return;
  }
  try {
    const [reqRow] = await db
      .select()
      .from(passwordResetRequests)
      .where(eq(passwordResetRequests.id, id))
      .limit(1);
    if (!reqRow) {
      res.status(404).json({ error: 'Reset request not found.' });
      return;
    }

    let oneTimeCode: string | null = null;
    let resetCodeHash: string | null = null;
    let resetExpiresAt: Date | null = null;
    if (parsed.data.decision === 'approved') {
      oneTimeCode = generateResetCode();
      resetCodeHash = hashToken(oneTimeCode);
      resetExpiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24); // 24 hours
    }

    const [updated] = await db
      .update(passwordResetRequests)
      .set({
        status: parsed.data.decision,
        resetCodeHash,
        resetExpiresAt,
        adminNote: parsed.data.adminNote || '',
        resolvedAt: new Date(),
      })
      .where(eq(passwordResetRequests.id, id))
      .returning({
        id: passwordResetRequests.id,
        buyerId: passwordResetRequests.buyerId,
        username: passwordResetRequests.username,
        status: passwordResetRequests.status,
        adminNote: passwordResetRequests.adminNote,
        resolvedAt: passwordResetRequests.resolvedAt,
      });

    await pushNotification(
      reqRow.buyerId,
      'password_reset',
      parsed.data.decision === 'approved' ? 'Password reset approved' : 'Password reset declined',
      parsed.data.decision === 'approved'
        ? 'Your password reset request was approved. Use the one-time reset code provided by the admin within 24 hours.'
        : parsed.data.adminNote || 'Your password reset request could not be approved.',
    );

    res.json({ request: updated, oneTimeCode });
  } catch (err) {
    console.error('Reset decision error:', err);
    res.status(500).json({ error: 'Unable to update reset request.' });
  }
});

// Admin Site Settings
app.get('/api/admin/settings', requireAdmin, async (_req, res) => {
  const s = await getSettingMap();
  res.json({ settings: s });
});

app.put('/api/admin/settings', requireAdmin, async (req, res) => {
  const parsed = z
    .object({
      payment_upi_id: z.string().trim().max(120).optional(),
      accept_google_play_redeem: z.enum(['true', 'false']).optional(),
      auto_verify_enabled: z.enum(['true', 'false']).optional(),
      marketplace_notice: z.string().trim().max(400).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload.' });
    return;
  }
  for (const [key, value] of Object.entries(parsed.data)) {
    if (value !== undefined) {
      await db
        .insert(siteSettings)
        .values({ key, value, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: siteSettings.key,
          set: { value, updatedAt: new Date() },
        });
    }
  }
  const s = await getSettingMap();
  res.json({ settings: s });
});

// Unknown API routes -> JSON 404
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: 'An internal server error occurred.' });
});

// Start HTTP + WebSocket + Vite (dev) or static dist (prod)
async function startServer() {
  ensureUploadDir();
  await runSafeBootstrap();

  const server = http.createServer(app);
  attachWebSocketServer(server);

  if (process.env['NODE_ENV'] === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`NEXTRON server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
