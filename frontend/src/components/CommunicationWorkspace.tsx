import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import {
  Check,
  CheckCheck,
  Clock,
  DollarSign,
  FileSignature,
  FolderKanban,
  Loader2,
  MessageSquare,
  Paperclip,
  Search,
  Send,
  Sparkles,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, uploadContextFiles, validateUploadSelection } from '../lib/api';
import { formatInitials } from '../lib/avatar';
import { createChatWebSocket, type ChatWebSocketHandle } from '../lib/chatSocket';
import type {
  ChatConversation,
  ChatMessageItem,
  TeamChannel,
  TeamMessageItem,
} from '../types/chat';
import { AttachmentList, PendingFilesStrip } from './AttachmentList';
import { FreelancerAvatar } from './FreelancerAvatar';

interface CommunicationWorkspaceProps {
  initialConversationId?: string | null;
  initialTeamSessionId?: string | null;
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
  initialTeamSessionId = null,
  searchQuery = '',
  onUnreadCountChange,
  onOpenRelatedWorkspace,
  onOpenContracts,
}: CommunicationWorkspaceProps) {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [teamChannels, setTeamChannels] = useState<TeamChannel[]>([]);
  const [activeKind, setActiveKind] = useState<'direct' | 'team'>(
    initialTeamSessionId ? 'team' : 'direct',
  );
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(
    initialConversationId,
  );
  const [selectedTeamSessionId, setSelectedTeamSessionId] = useState<string | null>(
    initialTeamSessionId,
  );
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [teamMessages, setTeamMessages] = useState<TeamMessageItem[]>([]);
  const [localSearch, setLocalSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState<string>('ALL');
  const [composerText, setComposerText] = useState('');
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [typingByConversation, setTypingByConversation] = useState<Record<string, boolean>>({});
  const [teamTypingBySession, setTeamTypingBySession] = useState<Record<string, string | null>>({});
  const [error, setError] = useState<string | null>(null);

  const selectedIdRef = useRef<string | null>(selectedConversationId);
  const selectedTeamIdRef = useRef<string | null>(selectedTeamSessionId);
  const activeKindRef = useRef<'direct' | 'team'>(activeKind);
  const conversationIdsRef = useRef<Set<string>>(new Set());
  const teamChannelIdsRef = useRef<Set<string>>(new Set());
  const appliedInitialKeyRef = useRef<string | null>(null);
  const pendingWsDraftRef = useRef<{
    clientTempId: string;
    text: string;
    files: File[];
  } | null>(null);
  const socketRef = useRef<ChatWebSocketHandle | null>(null);
  const typingStopTimerRef = useRef<number | null>(null);
  const remoteTypingTimersRef = useRef<Map<string, number>>(new Map());
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    conversationIdsRef.current = new Set(conversations.map((c) => c.id));
  }, [conversations]);

  useEffect(() => {
    teamChannelIdsRef.current = new Set(teamChannels.map((t) => t.ideaSessionId));
  }, [teamChannels]);

  useEffect(() => {
    setPendingFiles([]);
  }, [activeKind, selectedConversationId, selectedTeamSessionId]);

  function handleSelectFiles(e: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (picked.length === 0) return;
    const check = validateUploadSelection([...pendingFiles, ...picked]);
    if (check.error) {
      setError(check.error);
      return;
    }
    setError(null);
    setPendingFiles(check.files);
  }

  useEffect(() => {
    selectedIdRef.current = selectedConversationId;
  }, [selectedConversationId]);

  useEffect(() => {
    selectedTeamIdRef.current = selectedTeamSessionId;
  }, [selectedTeamSessionId]);

  useEffect(() => {
    activeKindRef.current = activeKind;
  }, [activeKind]);

  useEffect(() => {
    if (initialTeamSessionId) {
      setActiveKind('team');
      setSelectedTeamSessionId(initialTeamSessionId);
    } else if (initialConversationId) {
      setActiveKind('direct');
      setSelectedConversationId(initialConversationId);
    }
  }, [initialConversationId, initialTeamSessionId]);

  const loadConversations = useCallback(async () => {
    try {
      const [directRes, teamRes] = await Promise.all([
        apiRequest<{
          conversations: ChatConversation[];
          totalUnreadCount: number;
        }>('/chat/conversations'),
        apiRequest<{
          channels: TeamChannel[];
          totalUnreadCount: number;
        }>('/chat/team-channels'),
      ]);

      setConversations(directRes.conversations);
      setTeamChannels(teamRes.channels);
      onUnreadCountChange?.(directRes.totalUnreadCount);

      const initialKey = `${initialTeamSessionId ?? ''}:${initialConversationId ?? ''}`;
      const shouldApplyInitial =
        Boolean(initialTeamSessionId || initialConversationId) &&
        appliedInitialKeyRef.current !== initialKey;

      if (
        shouldApplyInitial &&
        initialTeamSessionId &&
        teamRes.channels.some((t) => t.ideaSessionId === initialTeamSessionId)
      ) {
        appliedInitialKeyRef.current = initialKey;
        setActiveKind('team');
        setSelectedTeamSessionId(initialTeamSessionId);
      } else if (
        shouldApplyInitial &&
        initialConversationId &&
        directRes.conversations.some((c) => c.id === initialConversationId)
      ) {
        appliedInitialKeyRef.current = initialKey;
        setActiveKind('direct');
        setSelectedConversationId(initialConversationId);
      } else {
        setSelectedTeamSessionId((curr) =>
          curr && teamRes.channels.some((t) => t.ideaSessionId === curr)
            ? curr
            : teamRes.channels[0]?.ideaSessionId ?? null,
        );
        setSelectedConversationId((curr) =>
          curr && directRes.conversations.some((c) => c.id === curr)
            ? curr
            : directRes.conversations[0]?.id ?? null,
        );
        if (directRes.conversations.length === 0 && teamRes.channels.length > 0) {
          setActiveKind('team');
        } else if (
          activeKindRef.current === 'team' &&
          (!selectedTeamIdRef.current ||
            !teamRes.channels.some((t) => t.ideaSessionId === selectedTeamIdRef.current)) &&
          directRes.conversations.length > 0
        ) {
          setActiveKind('direct');
        }
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load conversations');
    } finally {
      setLoadingConversations(false);
    }
  }, [initialConversationId, initialTeamSessionId, onUnreadCountChange]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (loadingConversations) return;
    const directTotal = conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
    const teamTotal = teamChannels.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
    onUnreadCountChange?.(directTotal + teamTotal);
  }, [conversations, teamChannels, loadingConversations, onUnreadCountChange]);

  useEffect(() => {
    if (activeKind !== 'direct' || !selectedConversationId) {
      if (activeKind === 'direct') setMessages([]);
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
  }, [activeKind, selectedConversationId]);

  useEffect(() => {
    if (activeKind !== 'team' || !selectedTeamSessionId) {
      if (activeKind === 'team') setTeamMessages([]);
      return;
    }

    let cancelled = false;
    setLoadingMessages(true);
    setError(null);

    apiRequest<{
      channel: TeamChannel;
      messages: TeamMessageItem[];
    }>(`/chat/team-channels/${selectedTeamSessionId}/messages`)
      .then((res) => {
        if (cancelled) return;
        setTeamMessages(res.messages);
        setTeamChannels((prev) =>
          prev.map((tc) =>
            tc.ideaSessionId === selectedTeamSessionId ? { ...tc, unreadCount: 0 } : tc,
          ),
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load team messages');
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingMessages(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeKind, selectedTeamSessionId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, teamMessages.length, selectedConversationId, selectedTeamSessionId, activeKind]);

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
          const isActiveDirect =
            activeKindRef.current === 'direct' &&
            event.conversationId === selectedIdRef.current;
          const isIncoming = event.message.senderUserId !== user?.id;

          setTypingByConversation((prev) =>
            prev[event.conversationId] ? { ...prev, [event.conversationId]: false } : prev,
          );

          if (isActiveDirect) {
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

          if (!conversationIdsRef.current.has(event.conversationId)) {
            void loadConversations();
          } else {
            setConversations((prev) => {
              const updated = prev.map((c) => {
                if (c.id !== event.conversationId) return c;
                const nextUnread =
                  isIncoming && !isActiveDirect ? c.unreadCount + 1 : 0;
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
          }
          return;
        }

        if (event.type === 'message_ack' || event.type === 'team_message_ack') {
          if (pendingWsDraftRef.current?.clientTempId === event.clientTempId) {
            pendingWsDraftRef.current = null;
          }
          setSending(false);
          return;
        }

        if (event.type === 'team_message_created') {
          const isIncoming = event.message.senderUserId !== user?.id;
          const isActiveTeam =
            activeKindRef.current === 'team' &&
            selectedTeamIdRef.current === event.ideaSessionId;

          setTeamTypingBySession((prev) =>
            prev[event.ideaSessionId] ? { ...prev, [event.ideaSessionId]: null } : prev,
          );

          if (isActiveTeam) {
            setTeamMessages((prev) =>
              prev.some((m) => m.id === event.message.id) ? prev : [...prev, event.message],
            );
            if (isIncoming) {
              const sentRead = socketRef.current?.sendJson({
                type: 'mark_team_read',
                ideaSessionId: event.ideaSessionId,
              });
              if (!sentRead) {
                void apiRequest(`/chat/team-channels/${event.ideaSessionId}/read`, {
                  method: 'POST',
                }).catch(() => {});
              }
            }
          }

          if (!isIncoming) {
            setSending(false);
          }

          if (!teamChannelIdsRef.current.has(event.ideaSessionId)) {
            void loadConversations();
          } else {
            setTeamChannels((prev) => {
              const updated = prev.map((tc) => {
                if (tc.ideaSessionId !== event.ideaSessionId) return tc;
                const nextUnread = isIncoming && !isActiveTeam ? tc.unreadCount + 1 : 0;
                return {
                  ...tc,
                  lastMessage: event.message,
                  lastMessageAt: event.message.createdAt,
                  unreadCount: nextUnread,
                };
              });
              return [...updated].sort(
                (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime(),
              );
            });
          }
          return;
        }

        if (event.type === 'team_typing') {
          if (event.userId === user?.id) return;
          const key = `team:${event.ideaSessionId}`;
          const existingTimer = remoteTimers.get(key);
          if (existingTimer !== undefined) {
            window.clearTimeout(existingTimer);
            remoteTimers.delete(key);
          }
          setTeamTypingBySession((prev) => ({
            ...prev,
            [event.ideaSessionId]: event.isTyping ? event.userName || 'Teammate' : null,
          }));
          if (event.isTyping) {
            const timer = window.setTimeout(() => {
              setTeamTypingBySession((prev) => ({
                ...prev,
                [event.ideaSessionId]: null,
              }));
              remoteTimers.delete(key);
            }, 3500);
            remoteTimers.set(key, timer);
          }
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
          if (
            event.clientTempId &&
            pendingWsDraftRef.current?.clientTempId === event.clientTempId
          ) {
            const failedDraft = pendingWsDraftRef.current;
            pendingWsDraftRef.current = null;
            setComposerText((curr) => (curr ? curr : failedDraft.text));
            if (failedDraft.files.length > 0) {
              setPendingFiles((curr) => (curr.length > 0 ? curr : failedDraft.files));
            }
          }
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

  function emitTypingState(isTyping: boolean) {
    if (activeKindRef.current === 'team' && selectedTeamIdRef.current) {
      socketRef.current?.sendJson({
        type: 'team_typing',
        ideaSessionId: selectedTeamIdRef.current,
        isTyping,
      });
    } else if (activeKindRef.current === 'direct' && selectedIdRef.current) {
      socketRef.current?.sendJson({
        type: 'typing',
        conversationId: selectedIdRef.current,
        isTyping,
      });
    }
  }

  function handleComposerChange(value: string) {
    setComposerText(value);
    if (activeKind === 'team' && !selectedTeamSessionId) return;
    if (activeKind === 'direct' && !selectedConversationId) return;

    if (typingStopTimerRef.current !== null) {
      window.clearTimeout(typingStopTimerRef.current);
    }

    if (value.trim().length > 0) {
      emitTypingState(true);
      typingStopTimerRef.current = window.setTimeout(() => {
        emitTypingState(false);
      }, 2000);
    } else {
      emitTypingState(false);
    }
  }

  async function handleSendMessage() {
    const trimmed = composerText.trim();
    if ((!trimmed && pendingFiles.length === 0) || sending) return;

    if (activeKind === 'team') {
      if (!selectedTeamSessionId) return;
      setSending(true);
      setError(null);
      if (typingStopTimerRef.current !== null) {
        window.clearTimeout(typingStopTimerRef.current);
        typingStopTimerRef.current = null;
      }
      emitTypingState(false);

      let attachmentIds: string[] = [];
      if (pendingFiles.length > 0) {
        try {
          const uploaded = await uploadContextFiles('CHAT_TEAM', selectedTeamSessionId, pendingFiles);
          attachmentIds = uploaded.map((u) => u.fileId);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to upload attachments');
          setSending(false);
          return;
        }
      }

      const clientTempId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const sentOverWs = socketRef.current?.sendJson({
        type: 'send_team_message',
        ideaSessionId: selectedTeamSessionId,
        content: trimmed,
        attachmentIds,
        clientTempId,
      });

      if (sentOverWs) {
        pendingWsDraftRef.current = { clientTempId, text: trimmed, files: pendingFiles };
        setComposerText('');
        setPendingFiles([]);
        return;
      }

      try {
        const res = await apiRequest<{ message: TeamMessageItem }>(
          `/chat/team-channels/${selectedTeamSessionId}/messages`,
          {
            method: 'POST',
            body: JSON.stringify({ content: trimmed, attachmentIds }),
          },
        );
        setComposerText('');
        setPendingFiles([]);
        setTeamMessages((prev) =>
          prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
        );
        setTeamChannels((prev) =>
          prev.map((tc) =>
            tc.ideaSessionId === selectedTeamSessionId
              ? {
                  ...tc,
                  lastMessage: res.message,
                  lastMessageAt: res.message.createdAt,
                  unreadCount: 0,
                }
              : tc,
          ),
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to send team message');
      } finally {
        setSending(false);
      }
      return;
    }

    if (!selectedConversationId) return;

    setSending(true);
    setError(null);
    if (typingStopTimerRef.current !== null) {
      window.clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    emitTypingState(false);

    let attachmentIds: string[] = [];
    if (pendingFiles.length > 0) {
      try {
        const uploaded = await uploadContextFiles('CHAT_DIRECT', selectedConversationId, pendingFiles);
        attachmentIds = uploaded.map((u) => u.fileId);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to upload attachments');
        setSending(false);
        return;
      }
    }

    const clientTempId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const sentOverWs = socketRef.current?.sendJson({
      type: 'send_message',
      conversationId: selectedConversationId,
      content: trimmed,
      attachmentIds,
      clientTempId,
    });

    if (sentOverWs) {
      pendingWsDraftRef.current = { clientTempId, text: trimmed, files: pendingFiles };
      setComposerText('');
      setPendingFiles([]);
      return;
    }

    // Fallback to HTTP POST if WebSocket is momentarily reconnecting
    try {
      const res = await apiRequest<{ message: ChatMessageItem }>(
        `/chat/conversations/${selectedConversationId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ content: trimmed, attachmentIds }),
        },
      );
      setComposerText('');
      setPendingFiles([]);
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
    for (const tc of teamChannels) {
      map.set(tc.ideaSessionId, tc.projectTitle);
    }
    for (const conv of conversations) {
      map.set(conv.project.id, conv.project.title);
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  }, [conversations, teamChannels]);

  const effectiveSearch = (localSearch || searchQuery).trim().toLowerCase();

  const filteredTeamChannels = useMemo(() => {
    return teamChannels.filter((tc) => {
      if (projectFilter !== 'ALL' && tc.ideaSessionId !== projectFilter) {
        return false;
      }
      if (!effectiveSearch) return true;
      const haystack = [
        tc.projectTitle,
        tc.lastMessage?.content,
        ...tc.members.map((m) => `${m.fullName} ${m.teamRoleTitle}`),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(effectiveSearch);
    });
  }, [teamChannels, projectFilter, effectiveSearch]);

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
  const activeTeamChannel = useMemo(
    () => teamChannels.find((tc) => tc.ideaSessionId === selectedTeamSessionId) ?? null,
    [teamChannels, selectedTeamSessionId],
  );
  const activeCounterpartyTyping = activeConversation
    ? Boolean(typingByConversation[activeConversation.id])
    : false;
  const activeTeamTyperName = activeTeamChannel
    ? teamTypingBySession[activeTeamChannel.ideaSessionId] ?? null
    : null;

  if (loadingConversations) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-12 flex flex-col items-center justify-center gap-3 text-xs text-slate-300">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
        <span>Loading your project conversations...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="rounded-xl border border-white/[0.08] bg-[#131622] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="h-9 w-9 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0 text-emerald-400">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-[17px] font-bold text-white tracking-tight">
                Communication
              </h2>
              {!wsConnected && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/15 px-2.5 py-0.5 text-[10.5px] font-semibold text-amber-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                  Reconnecting...
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              {user?.primaryRole === 'CLIENT'
                ? 'Direct project messaging with freelancers who accepted your invitation.'
                : 'Direct project messaging with clients whose invitations you accepted.'}
            </p>
          </div>
        </div>

        {onOpenRelatedWorkspace && (
          <button
            type="button"
            onClick={onOpenRelatedWorkspace}
            className="inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#0E1019] hover:border-indigo-500 px-3.5 py-2 text-xs font-semibold text-slate-300 transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
            {user?.primaryRole === 'CLIENT' ? 'View Projects & Invites' : 'View Matched Jobs'}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-[#EA5455]/50 bg-[#EA5455]/15 px-4 py-3 text-xs font-medium text-[#FFD0D0]">
          {error}
        </div>
      )}

      {conversations.length === 0 && teamChannels.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-10 text-center space-y-3 shadow-[0_12px_32px_rgba(12,14,28,0.28)]">
          <MessageSquare className="w-10 h-10 text-[#00CFE8] mx-auto" />
          <h3 className="text-base font-bold text-white">No Active Project Chats Yet</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
            {user?.primaryRole === 'CLIENT'
              ? 'Invite a freelancer for a project from Projects or Find Freelancers. As soon as they accept your invitation, your project chat opens automatically here.'
              : 'Accept a project invitation in Matched Jobs to open a direct project chat with the client here.'}
          </p>
          {onOpenRelatedWorkspace && (
            <button
              type="button"
              onClick={onOpenRelatedWorkspace}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
            >
              {user?.primaryRole === 'CLIENT' ? 'Go to Projects' : 'Go to Matched Jobs'}
            </button>
          )}
        </div>
      ) : (
        /* WhatsApp-style Split Chat Container */
        <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#131622] shadow-[0_12px_32px_rgba(12,14,28,0.3)] grid grid-cols-1 lg:grid-cols-12 h-[640px]">
          {/* Left Panel: Conversations organized with Project Badges */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#0E1019] flex flex-col min-h-0">
            <div className="p-3.5 space-y-2.5 border-b border-white/[0.08] shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={localSearch}
                  onChange={(e) => setLocalSearch(e.target.value)}
                  placeholder="Search person or project..."
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] pl-8 pr-3 py-2 text-xs text-white placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <select
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-1.5 text-xs text-slate-300 focus:border-indigo-500 focus:outline-none"
              >
                <option value="ALL">
                  All Projects ({teamChannels.length + conversations.length} channels)
                </option>
                {projectOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    Project: {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#2B2F4A]">
              {filteredTeamChannels.length > 0 && (
                <div className="bg-[#0B0E17]">
                  <div className="px-3.5 py-2 text-[10px] font-bold uppercase tracking-wider text-[#4CE4F7] flex items-center gap-1.5 border-b border-white/[0.06]">
                    <Users className="w-3 h-3" />
                    Project Team Rooms ({filteredTeamChannels.length})
                  </div>
                  <div className="divide-y divide-[#252942]">
                    {filteredTeamChannels.map((tc) => {
                      const isActive =
                        activeKind === 'team' && tc.ideaSessionId === selectedTeamSessionId;
                      const typer = teamTypingBySession[tc.ideaSessionId];
                      const previewBody = tc.lastMessage
                        ? tc.lastMessage.content?.trim() ||
                          (tc.lastMessage.attachments?.length
                            ? `[${tc.lastMessage.attachments.length} attachment${tc.lastMessage.attachments.length === 1 ? '' : 's'}]`
                            : '')
                        : '';
                      const lastPreview = typer
                        ? `${typer} is typing...`
                        : tc.lastMessage
                          ? `${tc.lastMessage.senderUserId === user?.id ? 'You: ' : `${tc.lastMessage.senderName || 'Member'}: `}${previewBody}`
                          : `${tc.members.length} team member${tc.members.length === 1 ? '' : 's'} · Group room`;
                      return (
                        <button
                          key={`team-${tc.ideaSessionId}`}
                          type="button"
                          onClick={() => {
                            setComposerText('');
                            setActiveKind('team');
                            setSelectedTeamSessionId(tc.ideaSessionId);
                          }}
                          className={`w-full text-left p-3.5 transition flex items-start gap-3 cursor-pointer ${
                            isActive
                              ? 'bg-[#212A48] border-l-4 border-l-[#00CFE8]'
                              : 'hover:bg-[#191E32] border-l-4 border-l-transparent'
                          }`}
                        >
                          <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-[#00CFE8]/30 to-[#7367F0]/35 border border-[#00CFE8]/45 flex items-center justify-center shrink-0 text-[#4CE4F7]">
                            <Users className="w-5 h-5" />
                          </div>
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-white truncate">
                                {tc.projectTitle}
                              </span>
                              <span className="text-[10px] text-slate-400 shrink-0">
                                {formatListTime(tc.lastMessageAt)}
                              </span>
                            </div>
                            <div className="inline-flex items-center gap-1 rounded-md bg-[#00CFE8]/15 border border-[#00CFE8]/35 px-2 py-0.5 text-[10px] font-semibold text-[#4CE4F7]">
                              Team · {tc.members.length} member{tc.members.length === 1 ? '' : 's'}
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <p
                                className={`text-[11px] truncate ${
                                  typer ? 'text-[#55E392] font-medium' : 'text-slate-400'
                                }`}
                              >
                                {lastPreview}
                              </p>
                              {tc.unreadCount > 0 && (
                                <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#00CFE8] text-[10px] font-bold text-[#091822] flex items-center justify-center shrink-0">
                                  {tc.unreadCount}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {filteredConversations.length > 0 && filteredTeamChannels.length > 0 && (
                <div className="px-3.5 py-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-[#0B0E17]">
                  Direct Messages ({filteredConversations.length})
                </div>
              )}

              {filteredConversations.length === 0 && filteredTeamChannels.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No conversations match your filter.
                </div>
              ) : (
                filteredConversations.map((conv) => {
                  const isActive = activeKind === 'direct' && conv.id === selectedConversationId;
                  const isTyping = Boolean(typingByConversation[conv.id]);
                  const convPreviewBody = conv.lastMessage
                    ? conv.lastMessage.content?.trim() ||
                      (conv.lastMessage.attachments?.length
                        ? `[${conv.lastMessage.attachments.length} attachment${conv.lastMessage.attachments.length === 1 ? '' : 's'}]`
                        : '')
                    : '';
                  const lastPreview = isTyping
                    ? 'typing...'
                    : conv.lastMessage
                      ? `${conv.lastMessage.senderUserId === user?.id ? 'You: ' : ''}${convPreviewBody}`
                      : 'Invitation accepted — start chatting!';
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => {
                        setComposerText('');
                        setActiveKind('direct');
                        setSelectedConversationId(conv.id);
                      }}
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
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {formatListTime(conv.lastMessageAt ?? conv.updatedAt)}
                          </span>
                        </div>

                        <div className="inline-flex items-center gap-1 max-w-full rounded-md bg-indigo-600/18 border border-indigo-500/35 px-2 py-0.5 text-[10px] font-semibold text-indigo-200">
                          <FolderKanban className="w-3 h-3 shrink-0 text-[#00CFE8]" />
                          <span className="truncate">{conv.project.title}</span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <p
                            className={`text-[11px] truncate ${
                              isTyping ? 'text-[#55E392] font-medium' : 'text-slate-400'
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

          {/* Right Panel: WhatsApp-Style Chat Window or Project Team Room */}
          <div className="lg:col-span-8 flex flex-col min-h-0 bg-[#0E1019]">
            {activeKind === 'team' && activeTeamChannel ? (
              <>
                {/* Team Room Header */}
                <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#131622] space-y-2.5 shrink-0">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#00CFE8]/30 to-[#7367F0]/35 border border-[#00CFE8]/45 flex items-center justify-center shrink-0 text-[#4CE4F7]">
                        <Users className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-white truncate">
                            {activeTeamChannel.projectTitle} · Team Room
                          </h3>
                          <span className="rounded-full bg-[#00CFE8]/15 border border-[#00CFE8]/40 px-2 py-0.5 text-[10px] font-semibold text-[#4CE4F7]">
                            {activeTeamChannel.members.length} Active Member
                            {activeTeamChannel.members.length === 1 ? '' : 's'}
                          </span>
                        </div>
                        <p
                          className={`text-[11px] truncate ${
                            activeTeamTyperName ? 'text-[#55E392] font-medium' : 'text-slate-400'
                          }`}
                        >
                          {activeTeamTyperName
                            ? `${activeTeamTyperName} is typing...`
                            : `${activeTeamChannel.rolesCount} project roles · Shared group workspace`}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[10.5px] text-slate-300">
                      {activeTeamChannel.clientTargetBudget && (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0E1019] px-2.5 py-1 text-[#55E392]">
                          <DollarSign className="w-3 h-3" />
                          {activeTeamChannel.clientTargetBudget}
                        </span>
                      )}
                      {activeTeamChannel.estimatedTimeline && (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0E1019] px-2.5 py-1">
                          <Clock className="w-3 h-3 text-[#00CFE8]" />
                          {activeTeamChannel.estimatedTimeline}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Squad Member Pills */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeTeamChannel.members.map((member) => (
                      <span
                        key={member.userId}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] ${
                          member.role === 'CLIENT'
                            ? 'border-indigo-500/40 bg-indigo-600/15 text-indigo-200'
                            : 'border-[#28C76F]/35 bg-[#28C76F]/10 text-[#55E392]'
                        }`}
                      >
                        <span className="font-semibold">{member.fullName}</span>
                        <span className="opacity-75">· {member.teamRoleTitle}</span>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Team Message Thread */}
                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3 bg-[radial-gradient(circle_at_top,_rgba(0,207,232,0.08),_transparent_55%)]">
                  {loadingMessages ? (
                    <div className="h-full flex items-center justify-center gap-2 text-xs text-slate-300">
                      <Loader2 className="w-5 h-5 animate-spin text-[#00CFE8]" />
                      Loading team messages...
                    </div>
                  ) : teamMessages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center space-y-2 px-4">
                      <div className="rounded-full bg-[#00CFE8]/15 border border-[#00CFE8]/40 px-3.5 py-1.5 text-xs font-semibold text-[#4CE4F7]">
                        Shared Team Room for {activeTeamChannel.projectTitle}
                      </div>
                      <p className="text-xs text-slate-400 max-w-sm">
                        Coordinate architecture, handoffs, and milestone updates across the entire project squad here.
                      </p>
                    </div>
                  ) : (
                    teamMessages.map((msg, idx) => {
                      const isMine = msg.senderUserId === user?.id;
                      const prevMsg = idx > 0 ? teamMessages[idx - 1] : null;
                      const dayLabel = formatDayLabel(msg.createdAt);
                      const prevDayLabel = prevMsg ? formatDayLabel(prevMsg.createdAt) : '';
                      const showDayDivider = dayLabel && dayLabel !== prevDayLabel;

                      return (
                        <div key={msg.id} className="space-y-2.5">
                          {showDayDivider && (
                            <div className="flex justify-center my-2">
                              <span className="rounded-full bg-[#131622] border border-white/[0.08] px-3 py-0.5 text-[10px] font-medium text-slate-400">
                                {dayLabel}
                              </span>
                            </div>
                          )}

                          <div className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                            <div
                              className={`max-w-[78%] sm:max-w-[70%] rounded-2xl px-3.5 py-2.5 text-xs shadow-md ${
                                isMine
                                  ? 'bg-indigo-600 text-white rounded-br-sm'
                                  : 'bg-[#131622] border border-[#353A5C] text-slate-200 rounded-bl-sm'
                              }`}
                            >
                              {!isMine && (
                                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                  <span className="text-[10.5px] font-bold text-[#4CE4F7]">
                                    {msg.senderName || 'Team Member'}
                                  </span>
                                  {msg.senderRoleTitle && (
                                    <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[9.5px] font-medium text-slate-300">
                                      {msg.senderRoleTitle}
                                    </span>
                                  )}
                                </div>
                              )}
                              {msg.content && (
                                <p className="whitespace-pre-wrap break-words leading-relaxed">
                                  {msg.content}
                                </p>
                              )}
                              <AttachmentList attachments={msg.attachments} compact />
                              <div
                                className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                                  isMine ? 'text-[#E2DFFF]/80' : 'text-slate-400'
                                }`}
                              >
                                <span>{formatMessageTime(msg.createdAt)}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Team Message Composer */}
                <div className="p-3.5 border-t border-white/[0.08] bg-[#131622] space-y-2 shrink-0">
                  <PendingFilesStrip
                    files={pendingFiles}
                    onRemove={(idx) =>
                      setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
                    }
                  />
                  <div className="flex items-end gap-2.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="image/*,.pdf,.txt,.csv,.md,.json,.zip,.doc,.docx,.xlsx,.pptx"
                      onChange={handleSelectFiles}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      title="Attach files (max 5, 10MB each)"
                      className="h-10 w-10 rounded-xl border border-white/[0.08] bg-[#0E1019] hover:border-[#00CFE8] text-slate-300 hover:text-[#4CE4F7] flex items-center justify-center shrink-0 transition cursor-pointer"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>
                    <textarea
                      rows={1}
                      value={composerText}
                      onChange={(e) => handleComposerChange(e.target.value)}
                      onKeyDown={handleComposerKeyDown}
                      placeholder={`Message the ${activeTeamChannel.projectTitle} team...`}
                      className="flex-1 resize-none rounded-xl border border-white/[0.08] bg-[#0E1019] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-400 focus:border-[#00CFE8] focus:outline-none max-h-28"
                    />
                    <button
                      type="button"
                      disabled={sending || (!composerText.trim() && pendingFiles.length === 0)}
                      onClick={() => void handleSendMessage()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#00CFE8] hover:bg-[#00B8CE] disabled:opacity-50 px-4 py-2.5 text-xs font-bold text-[#071A21] transition cursor-pointer shrink-0"
                    >
                      {sending ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      Send
                    </button>
                  </div>
                </div>
              </>
            ) : !activeConversation ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2 text-xs text-slate-400">
                <MessageSquare className="w-8 h-8 text-indigo-400" />
                <p>Select a conversation on the left to start chatting.</p>
              </div>
            ) : (
              <>
                {/* Sticky Chat Header with Person + Exact Project Context */}
                <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#131622] flex flex-wrap items-center justify-between gap-3 shrink-0">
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
                          activeCounterpartyTyping ? 'text-[#55E392] font-medium' : 'text-slate-400'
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
                    <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-[11px] max-w-sm">
                      <div className="flex items-center gap-1.5 font-semibold text-indigo-200">
                        <FolderKanban className="w-3.5 h-3.5 text-[#00CFE8] shrink-0" />
                        <span className="truncate">{activeConversation.project.title}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 mt-0.5 text-[10px] text-slate-400">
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
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600/20 border border-indigo-500/50 hover:bg-indigo-600/30 px-3 py-2 text-[11px] font-semibold text-indigo-200 transition cursor-pointer"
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
                    <div className="h-full flex items-center justify-center gap-2 text-xs text-slate-300">
                      <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
                      Loading messages...
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center space-y-2 px-4">
                      <div className="rounded-full bg-indigo-600/15 border border-indigo-500/35 px-3.5 py-1.5 text-xs font-semibold text-indigo-200">
                        Project chat unlocked for {activeConversation.project.title}
                      </div>
                      <p className="text-xs text-slate-400 max-w-sm">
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
                              <span className="rounded-full bg-[#131622] border border-white/[0.08] px-3 py-0.5 text-[10px] font-medium text-slate-400">
                                {dayLabel}
                              </span>
                            </div>
                          )}

                          <div className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                            <div
                              className={`max-w-[78%] sm:max-w-[70%] rounded-2xl px-3.5 py-2.5 text-xs shadow-md ${
                                isMine
                                  ? 'bg-indigo-600 text-white rounded-br-sm'
                                  : 'bg-[#131622] border border-[#353A5C] text-slate-300 rounded-bl-sm'
                              }`}
                            >
                              {!isMine && (
                                <div className="text-[10px] font-semibold text-[#00CFE8] mb-1">
                                  {activeConversation.counterparty.fullName}
                                </div>
                              )}
                              {msg.content && (
                                <p className="whitespace-pre-wrap break-words leading-relaxed">
                                  {msg.content}
                                </p>
                              )}
                              <AttachmentList attachments={msg.attachments} compact />
                              <div
                                className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                                  isMine ? 'text-[#E2DFFF]/80' : 'text-slate-400'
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
                <div className="p-3.5 border-t border-white/[0.08] bg-[#131622] space-y-2 shrink-0">
                  <PendingFilesStrip
                    files={pendingFiles}
                    onRemove={(idx) =>
                      setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
                    }
                  />
                  <div className="flex items-end gap-2.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="image/*,.pdf,.txt,.csv,.md,.json,.zip,.doc,.docx,.xlsx,.pptx"
                      onChange={handleSelectFiles}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      title="Attach files (max 5, 10MB each)"
                      className="h-10 w-10 rounded-xl border border-white/[0.08] bg-[#0E1019] hover:border-indigo-500 text-slate-300 hover:text-white flex items-center justify-center shrink-0 transition cursor-pointer"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>
                    <textarea
                      rows={1}
                      value={composerText}
                      onChange={(e) => handleComposerChange(e.target.value)}
                      onKeyDown={handleComposerKeyDown}
                      placeholder={`Message ${activeConversation.counterparty.fullName} about ${activeConversation.project.title}...`}
                      className="flex-1 resize-none rounded-xl border border-white/[0.08] bg-[#0E1019] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none max-h-28"
                    />
                    <button
                      type="button"
                      disabled={sending || (!composerText.trim() && pendingFiles.length === 0)}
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
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
