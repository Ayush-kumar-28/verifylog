import { getStoredToken } from './api';
import type { ChatMessageItem, TeamMessageItem } from '../types/chat';

export type ChatSocketEvent =
  | { type: 'connected'; userId: string }
  | { type: 'message_created'; conversationId: string; message: ChatMessageItem }
  | { type: 'messages_read'; conversationId: string; readerUserId: string; readAt: string }
  | { type: 'typing'; conversationId: string; userId: string; isTyping: boolean }
  | {
      type: 'invitation_updated';
      matchId: string;
      ideaSessionId: string;
      status: string;
      conversationId?: string | null;
    }
  | {
      type: 'contract_updated';
      contractId: string;
      status: string;
    }
  | {
      type: 'milestone_updated';
      contractId: string;
      milestoneId: string;
      status: string;
      contractCompleted?: boolean;
    }
  | {
      type: 'escrow_updated';
      contractId: string;
      milestoneId?: string;
      typeName?: string;
      amount?: number;
    }
  | {
      type: 'review_submitted';
      contractId: string;
      reviewerUserId: string;
      revieweeUserId: string;
      rating: number;
    }
  | {
      type: 'dispute_updated';
      disputeId: string;
      contractId: string;
      status: string;
    }
  | { type: 'message_ack'; clientTempId: string; messageId: string; conversationId: string }
  | { type: 'team_message_created'; ideaSessionId: string; message: TeamMessageItem }
  | { type: 'team_messages_read'; ideaSessionId: string; readerUserId: string; readAt: string }
  | {
      type: 'team_typing';
      ideaSessionId: string;
      userId: string;
      userName?: string;
      isTyping: boolean;
    }
  | { type: 'team_message_ack'; clientTempId: string; messageId: string; ideaSessionId: string }
  | { type: 'error'; message: string; clientTempId?: string | null };

interface CreateChatWebSocketOptions {
  onEvent: (event: ChatSocketEvent) => void;
  onStatusChange?: (connected: boolean) => void;
}

export interface ChatWebSocketHandle {
  sendJson: (payload: Record<string, unknown>) => boolean;
  isOpen: () => boolean;
  close: () => void;
}

export function buildChatWebSocketUrl(token: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/api/chat/ws?token=${encodeURIComponent(token)}`;
}

export function createChatWebSocket({
  onEvent,
  onStatusChange,
}: CreateChatWebSocketOptions): ChatWebSocketHandle {
  let socket: WebSocket | null = null;
  let disposed = false;
  let reconnectTimer: number | null = null;
  let attempt = 0;

  function clearReconnect() {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function connect() {
    if (disposed) return;
    const token = getStoredToken();
    if (!token) {
      onStatusChange?.(false);
      return;
    }

    const ws = new WebSocket(buildChatWebSocketUrl(token));
    socket = ws;

    ws.onopen = () => {
      if (disposed) {
        ws.close();
        return;
      }
      attempt = 0;
      onStatusChange?.(true);
    };

    ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as ChatSocketEvent;
        if (parsed && typeof parsed.type === 'string') {
          onEvent(parsed);
        }
      } catch {
        // Ignore malformed WebSocket frames
      }
    };

    ws.onclose = (event) => {
      if (socket === ws) {
        socket = null;
      }
      if (disposed) return;
      onStatusChange?.(false);
      // 4001 indicates missing/invalid/expired auth token; don't spin in a reconnect storm.
      if (event.code === 4001) return;
      const delay = Math.min(5000, 1500 + attempt * 1000);
      attempt += 1;
      clearReconnect();
      reconnectTimer = window.setTimeout(connect, delay);
    };

    ws.onerror = () => {
      if (!disposed) {
        onStatusChange?.(false);
      }
    };
  }

  connect();

  return {
    sendJson(payload: Record<string, unknown>): boolean {
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        return false;
      }
      try {
        socket.send(JSON.stringify(payload));
        return true;
      } catch {
        return false;
      }
    },
    isOpen(): boolean {
      return Boolean(socket && socket.readyState === WebSocket.OPEN);
    },
    close() {
      disposed = true;
      clearReconnect();
      if (socket) {
        const current = socket;
        socket = null;
        if (current.readyState === WebSocket.OPEN) {
          current.close(1000, 'Component unmounted');
        }
        // If still CONNECTING (e.g. React StrictMode double-mount), ws.onopen checks `disposed`
        // and closes cleanly after handshake instead of aborting the TCP stream with ECONNRESET.
      }
    },
  };
}
