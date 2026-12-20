import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Send, ArrowLeft, Check, CheckCheck, MessageSquare } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest, formatRelativeTime } from '../lib/api';
import { orderStatusLabel, orderStatusTone } from '../components/Shell';
import type { ChatMessage, ConversationSummary } from '../types';

export const ChatWorkspace: React.FC<{
  initialConversationId?: number | null;
  embedded?: boolean;
}> = ({ initialConversationId = null, embedded = false }) => {
  const { role, navigate, subscribeWs, refreshUnreadChats, toast } = useApp();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(initialConversationId);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      const res = await apiRequest<{ conversations: ConversationSummary[] }>('/api/conversations');
      setConversations(res.conversations);
      if (!selectedId && res.conversations.length > 0 && !embedded) {
        // Keep desktop convenient without hijacking mobile list view
        if (window.innerWidth >= 768) {
          setSelectedId(res.conversations[0].id);
        }
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load conversations.', 'error');
    } finally {
      setLoadingList(false);
    }
  }, [selectedId, embedded, toast]);

  const loadMessages = useCallback(
    async (convId: number) => {
      setLoadingMsgs(true);
      try {
        const res = await apiRequest<{ messages: ChatMessage[] }>(`/api/conversations/${convId}/messages`);
        setMessages(res.messages);
        refreshUnreadChats();
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? { ...c, unreadForAdmin: role === 'admin' ? 0 : c.unreadForAdmin, unreadForBuyer: role === 'buyer' ? 0 : c.unreadForBuyer }
              : c,
          ),
        );
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Unable to open chat.', 'error');
      } finally {
        setLoadingMsgs(false);
      }
    },
    [refreshUnreadChats, role, toast],
  );

  useEffect(() => {
    if (role === 'guest') return;
    loadConversations();
  }, [role, loadConversations]);

  useEffect(() => {
    if (initialConversationId) setSelectedId(initialConversationId);
  }, [initialConversationId]);

  useEffect(() => {
    if (selectedId) loadMessages(selectedId);
  }, [selectedId, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    if (role === 'guest') return;
    return subscribeWs((ev) => {
      if (ev.event === 'chat:message' && ev.payload) {
        const payload = ev.payload as { conversationId: number; message: ChatMessage };
        if (payload.conversationId === selectedId) {
          setMessages((prev) =>
            prev.some((m) => m.id === payload.message.id) ? prev : [...prev, payload.message],
          );
          // Mark incoming message read immediately when conversation is open
          const isIncoming =
            (role === 'admin' && payload.message.senderType === 'buyer') ||
            (role === 'buyer' && payload.message.senderType === 'admin');
          if (isIncoming) {
            apiRequest(`/api/conversations/${selectedId}/messages`).catch(() => {});
          }
        }
        loadConversations();
      } else if (ev.event === 'chat:read' && ev.payload) {
        const payload = ev.payload as { conversationId: number; readBy: 'buyer' | 'admin'; readAt: string };
        if (payload.conversationId === selectedId) {
          setMessages((prev) =>
            prev.map((m) => {
              const mine = m.senderType === (payload.readBy === 'admin' ? 'buyer' : 'admin');
              return mine && !m.readAt ? { ...m, readAt: payload.readAt } : m;
            }),
          );
        }
      } else if (ev.event === 'order:updated') {
        loadConversations();
      }
    });
  }, [role, selectedId, subscribeWs, loadConversations]);

  if (role === 'guest') {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-bold text-white">Sign in required</h1>
        <button
          type="button"
          onClick={() => navigate('/login')}
          className="mt-6 min-h-[44px] rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-6 text-sm font-semibold text-white"
        >
          Go to Login
        </button>
      </div>
    );
  }

  const activeConv = conversations.find((c) => c.id === selectedId) || null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !draft.trim()) return;
    const text = draft.trim();
    setDraft('');
    setSending(true);
    try {
      const res = await apiRequest<{ message: ChatMessage }>(`/api/conversations/${selectedId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: text }),
      });
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
      loadConversations();
    } catch (err) {
      setDraft(text);
      toast(err instanceof Error ? err.message : 'Message failed to send.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={embedded ? '' : 'mx-auto max-w-6xl animate-rise px-4 py-8 sm:px-6 lg:px-8'}>
      {!embedded ? (
        <div className="mb-6 border-b border-white/[0.08] pb-4">
          <h1 className="font-display text-3xl font-bold text-white">Order Chat</h1>
          <p className="mt-1 text-sm text-slate-400">
            Private real-time conversations unlocked when an order is accepted. No external chat links.
          </p>
        </div>
      ) : null}

      <div className="grid min-h-[540px] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0e0f17] md:grid-cols-12">
        {/* Conversation list */}
        <div
          className={`flex flex-col border-b border-white/[0.08] md:col-span-4 md:border-b-0 md:border-r ${
            selectedId ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="border-b border-white/[0.06] px-4 py-3 text-xs font-semibold text-slate-300">
            Conversations ({conversations.length})
          </div>
          {loadingList ? (
            <div className="p-4 text-xs text-slate-500">Loading threads...</div>
          ) : conversations.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <MessageSquare className="mb-2 h-7 w-7 text-slate-600" />
              <p className="text-sm text-slate-400">
                {role === 'admin'
                  ? 'No active order conversations yet. Accept an order to start chatting.'
                  : 'Chat unlocks automatically once the admin accepts one of your orders.'}
              </p>
            </div>
          ) : (
            <div className="flex-1 divide-y divide-white/[0.05] overflow-y-auto">
              {conversations.map((c) => {
                const unread = role === 'admin' ? c.unreadForAdmin : c.unreadForBuyer;
                const active = c.id === selectedId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`flex w-full flex-col items-start px-4 py-3.5 text-left transition-colors hover:bg-white/[0.04] ${
                      active ? 'bg-violet-600/15' : ''
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="truncate font-mono text-xs font-semibold text-white">
                        {c.orderCode}
                        {role === 'admin' ? ` · @${c.buyerUsername}` : ''}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-slate-500">
                        {formatRelativeTime(c.lastMessageAt)}
                      </span>
                    </div>
                    <span className="mt-0.5 truncate text-xs text-slate-300">{c.listingTitle}</span>
                    <div className="mt-1 flex w-full items-center justify-between gap-2">
                      <span className="truncate text-xs text-slate-500">{c.lastMessagePreview || 'Open conversation'}</span>
                      {unread > 0 ? (
                        <span className="font-mono text-xs font-semibold text-violet-300">{unread} new</span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Message pane */}
        <div className={`flex flex-col md:col-span-8 ${!selectedId ? 'hidden md:flex' : 'flex'}`}>
          {!activeConv ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-sm text-slate-500">
              Select a conversation to view message history.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    aria-label="Back to conversations"
                    className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-white/10 text-slate-300 md:hidden"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-white">{activeConv.orderCode}</span>
                      <span aria-hidden="true">·</span>
                      <span className={orderStatusTone[activeConv.orderStatus]}>
                        {orderStatusLabel[activeConv.orderStatus]}
                      </span>
                    </div>
                    <p className="truncate text-xs text-slate-400">
                      {activeConv.listingTitle}
                      {role === 'admin' ? ` — Buyer: ${activeConv.buyerDisplayName} (@${activeConv.buyerUsername})` : ''}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto bg-[#0a0b12] p-4">
                {loadingMsgs ? (
                  <p className="text-xs text-slate-500">Loading messages...</p>
                ) : messages.length === 0 ? (
                  <p className="text-center text-xs text-slate-500">No messages yet. Say hello to begin.</p>
                ) : (
                  messages.map((m) => {
                    const isMine = (role === 'admin' && m.senderType === 'admin') || (role === 'buyer' && m.senderType === 'buyer');
                    return (
                      <div key={m.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                        <div
                          className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                            isMine
                              ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white'
                              : 'border border-white/[0.08] bg-[#141625] text-slate-100'
                          }`}
                        >
                          {m.body}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                          <span className="capitalize">{m.senderType}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">
                            {new Date(m.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                          {isMine ? (
                            m.readAt ? (
                              <CheckCheck className="h-3.5 w-3.5 text-sky-400" />
                            ) : (
                              <Check className="h-3.5 w-3.5 text-slate-500" />
                            )
                          ) : null}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              <form onSubmit={handleSend} className="flex items-center gap-2 border-t border-white/[0.06] bg-[#0e0f17] p-3">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Write a message..."
                  className="min-h-[44px] flex-1 rounded-lg border border-white/[0.12] bg-[#07070c] px-4 text-sm text-white placeholder-slate-500 focus:border-violet-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
