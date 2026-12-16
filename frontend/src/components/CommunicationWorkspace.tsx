import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  Check,
  CheckCheck,
  Clock,
  DollarSign,
  FileSignature,
  FolderKanban,
  Loader2,
  MessageSquare,
  Search,
  Send,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatInitials } from '../lib/avatar';
import { createChatWebSocket, type ChatWebSocketHandle } from '../lib/chatSocket';
import type { ChatConversation, ChatMessageItem } from '../types/chat';
import { FreelancerAvatar } from './FreelancerAvatar';

interface CommunicationWorkspaceProps {
  initialConversationId?: string | null;
  searchQuery?: string;
  onUnreadCountChange?: (count: number) => void;
  onOpenRelatedWorkspace?: () => void;
  onOpenContracts?: (matchId?: string | null, contractId?: string | null) => void;
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDayLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatListTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  if (date.toDateString() === today.toDateString()) {
    return formatMessageTime(iso);
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function CounterpartyAvatar({
  name,
  role,
  avatarUrl,
  id,
  sizeClassName = 'h-11 w-11',
}: {
  name: string;
  role: string;
  avatarUrl: string | null;
  id: string;
  sizeClassName?: string;
}) {
  if (role === 'FREELANCER' || avatarUrl) {
    return (
      <FreelancerAvatar
        name={name}
        avatarUrl={avatarUrl}
        fallbackSeed={id}
        sizeClassName={sizeClassName}
      />
    );
  }
  return (
    <div
      className={`${sizeClassName} rounded-full bg-gradient-to-br from-[#7367F0] to-[#00CFE8] flex items-center justify-center text-xs font-bold text-white shrink-0`}
    >
      {formatInitials(name)}
    </div>
  );
}

export function CommunicationWorkspace({
  initialConversationId = null,
  searchQuery = '',
  onUnreadCountChange,
  onOpenRelatedWorkspace,
  onOpenContracts,
}: CommunicationWorkspaceProps) {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(
    initialConversationId,
  );
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [localSearch, setLocalSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState<string>('ALL');
  const [composerText, setComposerText] = useState('');
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [typingByConversation, setTypingByConversation] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const selectedIdRef = useRef<string | null>(selectedConversationId);
  const socketRef = useRef<ChatWebSocketHandle | null>(null);
  const typingStopTimerRef = useRef<number | null>(null);
  const remoteTypingTimersRef = useRef<Map<string, number>>(new Map());
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    selectedIdRef.current = selectedConversationId;
  }, [selectedConversationId]);

  useEffect(() => {
    if (initialConversationId) {
      setSelectedConversationId(initialConversationId);
    }
  }, [initialConversationId]);

  const loadConversations = useCallback(async () => {
    try {
      const res = await apiRequest<{
        conversations: ChatConversation[];
        totalUnreadCount: number;
      }>('/chat/conversations');
      setConversations(res.conversations);
      onUnreadCountChange?.(res.totalUnreadCount);
      setSelectedConversationId((currentId) => {
        if (currentId && res.conversations.some((c) => c.id === currentId)) {
          return currentId;
        }
        if (
          initialConversationId &&
          res.conversations.some((c) => c.id === initialConversationId)
        ) {
          return initialConversationId;
        }
        return res.conversations[0]?.id ?? null;
      });
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load conversations');
    } finally {
      setLoadingConversations(false);
    }
  }, [initialConversationId, onUnreadCountChange]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (loadingConversations) return;
    const total = conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
    onUnreadCountChange?.(total);
  }, [conversations, loadingConversations, onUnreadCountChange]);

  useEffect(() => {
    if (!selectedConversationId) {
      setMessages([]);
      return;
    }

    let cancelled = false;
    setLoadingMessages(true);
    setError(null);

    apiRequest<{
      conversation: ChatConversation;
      messages: ChatMessageItem[];
    }>(`/chat/conversations/${selectedConversationId}/messages`)
      .then((res) => {
        if (cancelled) return;
        setMessages(res.messages);
        setConversations((prev) =>
          prev.map((c) =>
            c.id === selectedConversationId ? { ...c, unreadCount: 0 } : c,
          ),
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load messages');
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingMessages(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedConversationId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, selectedConversationId]);

  useEffect(() => {
    const remoteTimers = remoteTypingTimersRef.current;
    const handle = createChatWebSocket({
      onStatusChange: (connected) => {
        setWsConnected(connected);
        if (!connected) {
          setSending(false);
        }
      },
      onEvent: (event) => {
        if (event.type === 'message_created') {
          const activeId = selectedIdRef.current;
          const isIncoming = event.message.senderUserId !== user?.id;

          setTypingByConversation((prev) =>
            prev[event.conversationId] ? { ...prev, [event.conversationId]: false } : prev,
          );

          if (event.conversationId === activeId) {
            setMessages((prev) =>
              prev.some((m) => m.id === event.message.id) ? prev : [...prev, event.message],
            );
            if (isIncoming) {
              const sentRead = socketRef.current?.sendJson({
                type: 'mark_read',
                conversationId: event.conversationId,
              });
              if (!sentRead) {
                void apiRequest(`/chat/conversations/${event.conversationId}/read`, {
                  method: 'POST',
                }).catch(() => {});
              }
            }
          }

          if (!isIncoming) {
            setSending(false);
          }

          setConversations((prev) => {
            const exists = prev.some((c) => c.id === event.conversationId);
            if (!exists) {
              void loadConversations();
              return prev;
            }
            const updated = prev.map((c) => {
              if (c.id !== event.conversationId) return c;
              const nextUnread =
                isIncoming && event.conversationId !== activeId ? c.unreadCount + 1 : 0;
              return {
                ...c,
                lastMessage: event.message,
                lastMessageAt: event.message.createdAt,
                unreadCount: nextUnread,
              };
            });
            return [...updated].sort((a, b) => {
              const ta = new Date(a.lastMessageAt ?? a.updatedAt).getTime();
              const tb = new Date(b.lastMessageAt ?? b.updatedAt).getTime();
              return tb - ta;
            });
          });
          return;
        }

        if (event.type === 'message_ack') {
          setSending(false);
          return;
        }

        if (event.type === 'messages_read') {
          if (event.conversationId === selectedIdRef.current && event.readerUserId !== user?.id) {
            setMessages((prev) =>
              prev.map((m) =>
                m.senderUserId === user?.id && !m.readAt ? { ...m, readAt: event.readAt } : m,
              ),
            );
          }
          return;
        }

        if (event.type === 'typing') {
          if (event.userId === user?.id) return;
          const existingTimer = remoteTimers.get(event.conversationId);
          if (existingTimer !== undefined) {
            window.clearTimeout(existingTimer);
            remoteTimers.delete(event.conversationId);
          }
          setTypingByConversation((prev) => ({
            ...prev,
            [event.conversationId]: event.isTyping,
          }));
          if (event.isTyping) {
            const timer = window.setTimeout(() => {
              setTypingByConversation((prev) => ({
                ...prev,
                [event.conversationId]: false,
              }));
              remoteTimers.delete(event.conversationId);
            }, 3500);
            remoteTimers.set(event.conversationId, timer);
          }
          return;
        }

        if (event.type === 'invitation_updated' || event.type === 'contract_updated') {
          void loadConversations();
          return;
        }

        if (event.type === 'error') {
          setSending(false);
          setError(event.message);
        }
      },
    });

    socketRef.current = handle;

    return () => {
      if (typingStopTimerRef.current !== null) {
        window.clearTimeout(typingStopTimerRef.current);
      }
      for (const timer of remoteTimers.values()) {
        window.clearTimeout(timer);
      }
      remoteTimers.clear();
      socketRef.current = null;
      handle.close();
    };
  }, [user?.id, loadConversations]);

  function emitTypingState(conversationId: string, isTyping: boolean) {
    socketRef.current?.sendJson({
      type: 'typing',
      conversationId,
      isTyping,
    });
  }

  function handleComposerChange(value: string) {
    setComposerText(value);
    if (!selectedConversationId) return;

    if (typingStopTimerRef.current !== null) {
      window.clearTimeout(typingStopTimerRef.current);
    }

    if (value.trim().length > 0) {
      emitTypingState(selectedConversationId, true);
      typingStopTimerRef.current = window.setTimeout(() => {
        if (selectedIdRef.current) {
          emitTypingState(selectedIdRef.current, false);
        }
      }, 2000);
    } else {
      emitTypingState(selectedConversationId, false);
    }
  }

  async function handleSendMessage() {
    const trimmed = composerText.trim();
    if (!trimmed || !selectedConversationId || sending) return;

    setSending(true);
    setError(null);
    if (typingStopTimerRef.current !== null) {
      window.clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    emitTypingState(selectedConversationId, false);

    const clientTempId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const sentOverWs = socketRef.current?.sendJson({
      type: 'send_message',
      conversationId: selectedConversationId,
      content: trimmed,
      clientTempId,
    });

    if (sentOverWs) {
      setComposerText('');
      return;
    }

    // Fallback to HTTP POST if WebSocket is momentarily reconnecting
    try {
      const res = await apiRequest<{ message: ChatMessageItem }>(
        `/chat/conversations/${selectedConversationId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ content: trimmed }),
        },
      );
      setComposerText('');
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
      );
      setConversations((prev) => {
        const updated = prev.map((c) =>
          c.id === selectedConversationId
            ? {
                ...c,
                lastMessage: res.message,
                lastMessageAt: res.message.createdAt,
                unreadCount: 0,
              }
            : c,
        );
        return [...updated].sort((a, b) => {
          const ta = new Date(a.lastMessageAt ?? a.updatedAt).getTime();
          const tb = new Date(b.lastMessageAt ?? b.updatedAt).getTime();
          return tb - ta;
        });
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message');
    } finally {
      setSending(false);
    }
  }

  function handleComposerKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSendMessage();
    }
  }

  const projectOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const conv of conversations) {
      map.set(conv.project.id, conv.project.title);
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  }, [conversations]);

  const effectiveSearch = (localSearch || searchQuery).trim().toLowerCase();

  const filteredConversations = useMemo(() => {
    return conversations.filter((c) => {
      if (projectFilter !== 'ALL' && c.project.id !== projectFilter) {
        return false;
      }
      if (!effectiveSearch) return true;
      const haystack = [
        c.counterparty.fullName,
        c.counterparty.headline,
        c.counterparty.companyName,
        c.project.title,
        c.lastMessage?.content,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(effectiveSearch);
    });
  }, [conversations, projectFilter, effectiveSearch]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConversationId) ?? null,
    [conversations, selectedConversationId],
  );
  const activeCounterpartyTyping = activeConversation
    ? Boolean(typingByConversation[activeConversation.id])
    : false;

  if (loadingConversations) {
    return (
      <div className="rounded-2xl border border-[#3B4063] bg-[#25283E] p-12 flex flex-col items-center justify-center gap-3 text-xs text-[#CBD0EC]">
        <Loader2 className="w-6 h-6 animate-spin text-[#7367F0]" />
        <span>Loading your project conversations...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="rounded-2xl border border-[#3B4063] bg-[#25283E] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-[0_10px_30px_rgba(12,14,28,0.3)]">
        <div className="flex items-center gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#28C76F] to-[#00CFE8] flex items-center justify-center shadow-[0_6px_18px_rgba(40,199,111,0.35)] shrink-0">
            <MessageSquare className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-[17px] font-bold text-white tracking-tight">
                Communication
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                  wsConnected
                    ? 'bg-[#28C76F]/15 border-[#28C76F]/40 text-[#55E392]'
                    : 'bg-[#FF9F43]/15 border-[#FF9F43]/40 text-[#FFB976]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    wsConnected ? 'bg-[#28C76F]' : 'bg-[#FF9F43]'
                  }`}
                />
                {wsConnected ? 'WebSocket Live' : 'Reconnecting WebSocket...'}
              </span>
            </div>
            <p className="text-xs text-[#B6BBD6] mt-0.5">
              {user?.primaryRole === 'CLIENT'
                ? 'Real-time WebSocket chat with freelancers who accepted your invitation.'
                : 'Real-time WebSocket chat with clients whose invitations you accepted.'}
            </p>
          </div>
        </div>

        {onOpenRelatedWorkspace && (
          <button
            type="button"
            onClick={onOpenRelatedWorkspace}
            className="inline-flex items-center gap-2 rounded-xl border border-[#454B73] bg-[#1C1F33] hover:border-[#7367F0] px-3.5 py-2 text-xs font-semibold text-[#E6E8F6] transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#7367F0]" />
            {user?.primaryRole === 'CLIENT' ? 'View Projects & Invites' : 'View Matched Jobs'}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-[#EA5455]/50 bg-[#EA5455]/15 px-4 py-3 text-xs font-medium text-[#FFD0D0]">
          {error}
        </div>
      )}

      {conversations.length === 0 ? (
        <div className="rounded-2xl border border-[#3B4063] bg-[#25283E] p-10 text-center space-y-3 shadow-[0_12px_32px_rgba(12,14,28,0.28)]">
          <MessageSquare className="w-10 h-10 text-[#00CFE8] mx-auto" />
          <h3 className="text-base font-bold text-white">No Active Project Chats Yet</h3>
          <p className="text-xs text-[#A2A6C3] max-w-md mx-auto leading-relaxed">
            {user?.primaryRole === 'CLIENT'
              ? 'Invite a freelancer for a project from Projects or Find Freelancers. As soon as they accept your invitation, your live WebSocket chat opens automatically here.'
              : 'Accept a project invitation in Matched Jobs to open a real-time WebSocket chat window with the client here.'}
          </p>
          {onOpenRelatedWorkspace && (
            <button
              type="button"
              onClick={onOpenRelatedWorkspace}
              className="inline-flex items-center gap-2 rounded-xl bg-[#7367F0] hover:bg-[#6256E3] px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
            >
              {user?.primaryRole === 'CLIENT' ? 'Go to Projects' : 'Go to Matched Jobs'}
            </button>
          )}
        </div>
      ) : (
        /* WhatsApp-style Split Chat Container */
        <div className="overflow-hidden rounded-2xl border border-[#3B4063] bg-[#25283E] shadow-[0_12px_32px_rgba(12,14,28,0.3)] grid grid-cols-1 lg:grid-cols-12 h-[640px]">
          {/* Left Panel: Conversations organized with Project Badges */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#323652] bg-[#1E2136] flex flex-col min-h-0">
            <div className="p-3.5 space-y-2.5 border-b border-[#323652] shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#8E93B4] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={localSearch}
                  onChange={(e) => setLocalSearch(e.target.value)}
                  placeholder="Search person or project..."
                  className="w-full rounded-xl border border-[#3B4063] bg-[#16192B] pl-8 pr-3 py-2 text-xs text-white placeholder:text-[#787DA0] focus:border-[#7367F0] focus:outline-none"
                />
              </div>

              <select
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                className="w-full rounded-xl border border-[#3B4063] bg-[#16192B] px-3 py-1.5 text-xs text-[#E6E8F6] focus:border-[#7367F0] focus:outline-none"
              >
                <option value="ALL">All Projects ({conversations.length} chats)</option>
                {projectOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    Project: {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#2B2F4A]">
              {filteredConversations.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#8E93B4]">
                  No conversations match your filter.
                </div>
              ) : (
                filteredConversations.map((conv) => {
                  const isActive = conv.id === selectedConversationId;
                  const isTyping = Boolean(typingByConversation[conv.id]);
                  const lastPreview = isTyping
                    ? 'typing...'
                    : conv.lastMessage
                      ? `${conv.lastMessage.senderUserId === user?.id ? 'You: ' : ''}${conv.lastMessage.content}`
                      : 'Invitation accepted — start chatting!';
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => setSelectedConversationId(conv.id)}
                      className={`w-full text-left p-3.5 transition flex items-start gap-3 cursor-pointer ${
                        isActive
                          ? 'bg-[#2B3050] border-l-4 border-l-[#7367F0]'
                          : 'hover:bg-[#252942] border-l-4 border-l-transparent'
                      }`}
                    >
                      <div className="relative shrink-0">
                        <CounterpartyAvatar
                          name={conv.counterparty.fullName}
                          role={conv.counterparty.role}
                          avatarUrl={conv.counterparty.avatarUrl}
                          id={conv.counterparty.id}
                          sizeClassName="h-11 w-11"
                        />
                        <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-[#28C76F] ring-2 ring-[#1E2136]" />
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white truncate">
                            {conv.counterparty.fullName}
                          </span>
                          <span className="text-[10px] text-[#8E93B4] shrink-0">
                            {formatListTime(conv.lastMessageAt ?? conv.updatedAt)}
                          </span>
                        </div>

                        <div className="inline-flex items-center gap-1 max-w-full rounded-md bg-[#7367F0]/18 border border-[#7367F0]/35 px-2 py-0.5 text-[10px] font-semibold text-[#D3CEFF]">
                          <FolderKanban className="w-3 h-3 shrink-0 text-[#00CFE8]" />
                          <span className="truncate">{conv.project.title}</span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <p
                            className={`text-[11px] truncate ${
                              isTyping ? 'text-[#55E392] font-medium' : 'text-[#A2A6C3]'
                            }`}
                          >
                            {lastPreview}
                          </p>
                          {conv.unreadCount > 0 && (
                            <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#28C76F] text-[10px] font-bold text-[#0B1E13] flex items-center justify-center shrink-0">
                              {conv.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Panel: WhatsApp-Style Chat Window with Sticky Project Context */}
          <div className="lg:col-span-8 flex flex-col min-h-0 bg-[#16192B]">
            {!activeConversation ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2 text-xs text-[#8E93B4]">
                <MessageSquare className="w-8 h-8 text-[#7367F0]" />
                <p>Select a conversation on the left to start chatting.</p>
              </div>
            ) : (
              <>
                {/* Sticky Chat Header with Person + Exact Project Context */}
                <div className="px-5 py-3.5 border-b border-[#323652] bg-[#22253B] flex flex-wrap items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <CounterpartyAvatar
                      name={activeConversation.counterparty.fullName}
                      role={activeConversation.counterparty.role}
                      avatarUrl={activeConversation.counterparty.avatarUrl}
                      id={activeConversation.counterparty.id}
                      sizeClassName="h-10 w-10"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-white truncate">
                          {activeConversation.counterparty.fullName}
                        </h3>
                        <span className="rounded-full bg-[#28C76F]/15 border border-[#28C76F]/35 px-2 py-0.5 text-[10px] font-semibold text-[#55E392]">
                          {activeConversation.counterparty.role === 'FREELANCER'
                            ? 'Freelancer'
                            : activeConversation.counterparty.companyName || 'Client'}
                        </span>
                      </div>
                      <p
                        className={`text-[11px] truncate ${
                          activeCounterpartyTyping ? 'text-[#55E392] font-medium' : 'text-[#A2A6C3]'
                        }`}
                      >
                        {activeCounterpartyTyping
                          ? 'typing...'
                          : activeConversation.counterparty.headline}
                      </p>
                    </div>
                  </div>

                  {/* Project Reminder Pill so neither person forgets which project they are discussing */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="rounded-xl border border-[#3B4063] bg-[#181B2C] px-3 py-2 text-[11px] max-w-sm">
                      <div className="flex items-center gap-1.5 font-semibold text-[#D3CEFF]">
                        <FolderKanban className="w-3.5 h-3.5 text-[#00CFE8] shrink-0" />
                        <span className="truncate">{activeConversation.project.title}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 mt-0.5 text-[10px] text-[#9AA0C2]">
                        {activeConversation.project.clientTargetBudget && (
                          <span className="inline-flex items-center gap-1 text-[#55E392]">
                            <DollarSign className="w-3 h-3" />
                            {activeConversation.project.clientTargetBudget}
                          </span>
                        )}
                        {activeConversation.project.estimatedTimeline && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-[#00CFE8]" />
                            {activeConversation.project.estimatedTimeline}
                          </span>
                        )}
                      </div>
                    </div>

                    {onOpenContracts &&
                      (user?.primaryRole === 'CLIENT' || activeConversation.contractId) && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenContracts(
                              activeConversation.freelancerMatchId,
                              activeConversation.contractId ?? null,
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#7367F0]/20 border border-[#7367F0]/50 hover:bg-[#7367F0]/30 px-3 py-2 text-[11px] font-semibold text-[#D3CEFF] transition cursor-pointer"
                        >
                          <FileSignature className="w-3.5 h-3.5 text-[#00CFE8]" />
                          {activeConversation.contractId ? 'View Contract' : 'Draft Contract'}
                        </button>
                      )}
                  </div>
                </div>

                {/* Message Thread */}
                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3 bg-[radial-gradient(circle_at_top,_rgba(115,103,240,0.08),_transparent_55%)]">
                  {loadingMessages ? (
                    <div className="h-full flex items-center justify-center gap-2 text-xs text-[#B6BBD6]">
                      <Loader2 className="w-5 h-5 animate-spin text-[#7367F0]" />
                      Loading messages...
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center space-y-2 px-4">
                      <div className="rounded-full bg-[#7367F0]/15 border border-[#7367F0]/35 px-3.5 py-1.5 text-xs font-semibold text-[#D3CEFF]">
                        Project chat unlocked for {activeConversation.project.title}
                      </div>
                      <p className="text-xs text-[#8E93B4] max-w-sm">
                        Send your first message to {activeConversation.counterparty.fullName} to align on milestones, requirements, and kickoff.
                      </p>
                    </div>
                  ) : (
                    messages.map((msg, idx) => {
                      const isMine = msg.senderUserId === user?.id;
                      const prevMsg = idx > 0 ? messages[idx - 1] : null;
                      const dayLabel = formatDayLabel(msg.createdAt);
                      const prevDayLabel = prevMsg ? formatDayLabel(prevMsg.createdAt) : '';
                      const showDayDivider = dayLabel && dayLabel !== prevDayLabel;

                      return (
                        <div key={msg.id} className="space-y-2.5">
                          {showDayDivider && (
                            <div className="flex justify-center my-2">
                              <span className="rounded-full bg-[#22253B] border border-[#323652] px-3 py-0.5 text-[10px] font-medium text-[#A2A6C3]">
                                {dayLabel}
                              </span>
                            </div>
                          )}

                          <div className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                            <div
                              className={`max-w-[78%] sm:max-w-[70%] rounded-2xl px-3.5 py-2.5 text-xs shadow-md ${
                                isMine
                                  ? 'bg-[#7367F0] text-white rounded-br-sm'
                                  : 'bg-[#22253B] border border-[#353A5C] text-[#E6E8F6] rounded-bl-sm'
                              }`}
                            >
                              {!isMine && (
                                <div className="text-[10px] font-semibold text-[#00CFE8] mb-1">
                                  {activeConversation.counterparty.fullName}
                                </div>
                              )}
                              <p className="whitespace-pre-wrap break-words leading-relaxed">
                                {msg.content}
                              </p>
                              <div
                                className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                                  isMine ? 'text-[#E2DFFF]/80' : 'text-[#8E93B4]'
                                }`}
                              >
                                <span>{formatMessageTime(msg.createdAt)}</span>
                                {isMine &&
                                  (msg.readAt ? (
                                    <CheckCheck className="w-3.5 h-3.5 text-[#4CE4F7]" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5 text-[#E2DFFF]/75" />
                                  ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Message Composer */}
                <div className="p-3.5 border-t border-[#323652] bg-[#22253B] flex items-end gap-2.5 shrink-0">
                  <textarea
                    rows={1}
                    value={composerText}
                    onChange={(e) => handleComposerChange(e.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    placeholder={`Message ${activeConversation.counterparty.fullName} about ${activeConversation.project.title}...`}
                    className="flex-1 resize-none rounded-xl border border-[#3B4063] bg-[#16192B] px-3.5 py-2.5 text-xs text-white placeholder:text-[#787DA0] focus:border-[#7367F0] focus:outline-none max-h-28"
                  />
                  <button
                    type="button"
                    disabled={sending || !composerText.trim()}
                    onClick={() => void handleSendMessage()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#28C76F] hover:bg-[#22B362] disabled:opacity-50 px-4 py-2.5 text-xs font-bold text-[#0B1E13] transition cursor-pointer shrink-0"
                  >
                    {sending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    Send
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
