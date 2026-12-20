import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiRequest, getAuthToken, setAuthToken } from '../lib/api';
import type { AdminUser, BuyerUser, NotificationItem, PublicConfig } from '../types';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

export interface WsEvent {
  event: string;
  payload: unknown;
}

type WsListener = (ev: WsEvent) => void;

interface AppContextValue {
  path: string;
  navigate: (to: string, replace?: boolean) => void;
  role: 'guest' | 'buyer' | 'admin';
  buyer: BuyerUser | null;
  admin: AdminUser | null;
  publicConfig: PublicConfig;
  setSession: (role: 'buyer' | 'admin', user: BuyerUser | AdminUser, token: string) => void;
  updateBuyer: (user: BuyerUser) => void;
  logout: () => Promise<void>;
  notifications: NotificationItem[];
  unreadNotifications: number;
  refreshNotifications: () => Promise<void>;
  unreadChats: number;
  refreshUnreadChats: () => Promise<void>;
  wsConnected: boolean;
  subscribeWs: (listener: WsListener) => () => void;
  toast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

const defaultConfig: PublicConfig = {
  paymentUpiId: '',
  acceptGooglePlayRedeem: true,
  autoVerifyEnabled: true,
  marketplaceNotice:
    'Verify game terms of service before purchasing or transferring third-party accounts.',
};

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [path, setPath] = useState<string>(() => window.location.pathname || '/');
  const [role, setRole] = useState<'guest' | 'buyer' | 'admin'>('guest');
  const [buyer, setBuyer] = useState<BuyerUser | null>(null);
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [publicConfig, setPublicConfig] = useState<PublicConfig>(defaultConfig);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadChats, setUnreadChats] = useState(0);
  const [wsConnected, setWsConnected] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const listenersRef = useRef<Set<WsListener>>(new Set());

  const toast = useCallback((text: string, tone: 'success' | 'error' | 'info' = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const navigate = useCallback((to: string, replace = false) => {
    const target = to.startsWith('/') ? to : `/${to}`;
    if (replace) {
      window.history.replaceState({}, '', target);
    } else {
      window.history.pushState({}, '', target);
    }
    setPath(target);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname || '/');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Load public storefront config once
  useEffect(() => {
    apiRequest<PublicConfig>('/api/config/public')
      .then(setPublicConfig)
      .catch(() => {});
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (role !== 'buyer' || !getAuthToken()) return;
    try {
      const res = await apiRequest<{ notifications: NotificationItem[] }>('/api/buyer/notifications');
      setNotifications(res.notifications);
    } catch {
      // ignore transient error
    }
  }, [role]);

  const refreshUnreadChats = useCallback(async () => {
    if (role === 'guest' || !getAuthToken()) return;
    try {
      const res = await apiRequest<{
        conversations: Array<{ unreadForBuyer: number; unreadForAdmin: number }>;
      }>('/api/conversations');
      const count = res.conversations.reduce(
        (sum, c) => sum + (role === 'admin' ? c.unreadForAdmin : c.unreadForBuyer),
        0,
      );
      setUnreadChats(count);
    } catch {
      // ignore
    }
  }, [role]);

  const setSession = useCallback((nextRole: 'buyer' | 'admin', user: BuyerUser | AdminUser, token: string) => {
    setAuthToken(token);
    setRole(nextRole);
    if (nextRole === 'buyer') {
      setBuyer(user as BuyerUser);
      setAdmin(null);
    } else {
      setAdmin(user as AdminUser);
      setBuyer(null);
    }
  }, []);

  const updateBuyer = useCallback((nextBuyer: BuyerUser) => {
    setBuyer(nextBuyer);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setAuthToken(null);
    setRole('guest');
    setBuyer(null);
    setAdmin(null);
    setNotifications([]);
    setUnreadChats(0);
    setWsConnected(false);
    navigate('/');
    toast('Signed out.', 'info');
  }, [navigate, toast]);

  const subscribeWs = useCallback((listener: WsListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  // Load initial notifications & unread chat count upon login
  useEffect(() => {
    if (role === 'buyer') {
      refreshNotifications();
      refreshUnreadChats();
    } else if (role === 'admin') {
      refreshUnreadChats();
    }
  }, [role, refreshNotifications, refreshUnreadChats]);

  // Authenticated WebSocket connection with automatic reconnect
  useEffect(() => {
    if (role === 'guest') {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      return;
    }

    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      const token = getAuthToken();
      if (!token || cancelled) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = socket;

      socket.onopen = () => {
        socket.send(JSON.stringify({ type: 'auth', token }));
      };

      socket.onmessage = (evt) => {
        try {
          const data = JSON.parse(String(evt.data)) as WsEvent;
          if (data.event === 'auth:ok') {
            setWsConnected(true);
            return;
          }
          if (data.event === 'notification:new' && data.payload) {
            const notif = data.payload as NotificationItem;
            setNotifications((prev) =>
              prev.some((n) => n.id === notif.id) ? prev : [notif, ...prev],
            );
            toast(notif.title, 'info');
          }
          if (data.event === 'chat:message' || data.event === 'chat:read' || data.event === 'order:updated') {
            refreshUnreadChats();
          }
          if (data.event === 'order:new' && role === 'admin') {
            toast('New buyer purchase request received.', 'info');
          }
          if (data.event === 'payment:new' && role === 'admin') {
            toast('New payment reference submitted for verification.', 'info');
          }
          for (const listener of listenersRef.current) {
            listener(data);
          }
        } catch {
          // ignore malformed event
        }
      };

      socket.onclose = () => {
        setWsConnected(false);
        if (!cancelled) {
          reconnectTimer = setTimeout(connect, 3500);
        }
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [role, refreshUnreadChats, toast]);

  const unreadNotifications = notifications.filter((n) => !n.isRead).length;

  return (
    <AppContext.Provider
      value={{
        path,
        navigate,
        role,
        buyer,
        admin,
        publicConfig,
        setSession,
        updateBuyer,
        logout,
        notifications,
        unreadNotifications,
        refreshNotifications,
        unreadChats,
        refreshUnreadChats,
        wsConnected,
        subscribeWs,
        toast,
      }}
    >
      {children}
      {/* Clean toast stack */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto animate-rise rounded-lg border px-4 py-3 text-sm font-medium shadow-xl backdrop-blur-md ${
              t.tone === 'success'
                ? 'border-emerald-500/30 bg-[#0d1915]/95 text-emerald-200'
                : t.tone === 'error'
                  ? 'border-rose-500/30 bg-[#1a0f14]/95 text-rose-200'
                  : 'border-violet-500/30 bg-[#121121]/95 text-slate-100'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
