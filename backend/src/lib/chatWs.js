import jwt from 'jsonwebtoken';
import { WebSocketServer } from 'ws';
import { env } from '../config/env.js';
import { prisma } from './prisma.js';
import {
  publishToUsers,
  registerUserSocket,
  sendSocketEvent,
  unregisterUserSocket,
} from './chatEvents.js';
import {
  createAndBroadcastMessage,
  createAndBroadcastTeamMessage,
  getProjectTeamChannelContext,
  markConversationMessagesRead,
  markTeamMessagesRead,
} from './chatService.js';

function extractTokenFromRequest(req) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    return header.slice('Bearer '.length).trim();
  }
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    return url.searchParams.get('token')?.trim() || '';
  } catch {
    return '';
  }
}

export function attachChatWebSocketServer(httpServer) {
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/api/chat/ws',
  });

  wss.on('error', (err) => {
    console.error('[ChatWS] WebSocket server error:', err);
  });

  wss.on('connection', async (ws, req) => {
    let authenticatedUser = null;
    let isDisposed = false;
    const pendingRawMessages = [];

    const cleanup = () => {
      isDisposed = true;
      pendingRawMessages.length = 0;
      if (authenticatedUser) {
        unregisterUserSocket(authenticatedUser.id, ws);
      }
    };

    const handleMessage = async (raw, activeUser = authenticatedUser) => {
      if (!activeUser) {
        if (pendingRawMessages.length < 25) {
          pendingRawMessages.push(raw);
        }
        return;
      }

      let payload;
      try {
        payload = JSON.parse(raw.toString('utf8'));
      } catch {
        sendSocketEvent(ws, 'error', { message: 'Invalid WebSocket JSON payload' });
        return;
      }

      if (!payload || typeof payload.type !== 'string') return;

      try {
        if (payload.type === 'send_message' && typeof payload.conversationId === 'string') {
          const message = await createAndBroadcastMessage({
            conversationId: payload.conversationId,
            senderUserId: activeUser.id,
            content: payload.content,
            attachmentIds: Array.isArray(payload.attachmentIds) ? payload.attachmentIds : [],
          });
          if (payload.clientTempId) {
            sendSocketEvent(ws, 'message_ack', {
              clientTempId: payload.clientTempId,
              messageId: message.id,
              conversationId: message.conversationId,
            });
          }
          return;
        }

        if (payload.type === 'mark_read' && typeof payload.conversationId === 'string') {
          await markConversationMessagesRead({
            conversationId: payload.conversationId,
            readerUserId: activeUser.id,
          });
          return;
        }

        if (payload.type === 'typing' && typeof payload.conversationId === 'string') {
          const conversation = await prisma.conversation.findUnique({
            where: { id: payload.conversationId },
            select: { clientUserId: true, freelancerUserId: true },
          });
          if (!conversation) return;
          if (
            conversation.clientUserId !== activeUser.id &&
            conversation.freelancerUserId !== activeUser.id
          ) {
            return;
          }
          const otherUserId =
            conversation.clientUserId === activeUser.id
              ? conversation.freelancerUserId
              : conversation.clientUserId;
          publishToUsers([otherUserId], 'typing', {
            conversationId: payload.conversationId,
            userId: activeUser.id,
            isTyping: Boolean(payload.isTyping),
          });
          return;
        }

        if (payload.type === 'send_team_message' && typeof payload.ideaSessionId === 'string') {
          const message = await createAndBroadcastTeamMessage({
            ideaSessionId: payload.ideaSessionId,
            senderUserId: activeUser.id,
            content: payload.content,
            attachmentIds: Array.isArray(payload.attachmentIds) ? payload.attachmentIds : [],
          });
          if (payload.clientTempId) {
            sendSocketEvent(ws, 'team_message_ack', {
              clientTempId: payload.clientTempId,
              messageId: message.id,
              ideaSessionId: message.ideaSessionId,
            });
          }
          return;
        }

        if (payload.type === 'mark_team_read' && typeof payload.ideaSessionId === 'string') {
          await markTeamMessagesRead({
            ideaSessionId: payload.ideaSessionId,
            readerUserId: activeUser.id,
          });
          return;
        }

        if (payload.type === 'team_typing' && typeof payload.ideaSessionId === 'string') {
          const { participantIds } = await getProjectTeamChannelContext(
            payload.ideaSessionId,
            activeUser.id,
          );
          const otherIds = participantIds.filter((id) => id !== activeUser.id);
          if (otherIds.length > 0) {
            publishToUsers(otherIds, 'team_typing', {
              ideaSessionId: payload.ideaSessionId,
              userId: activeUser.id,
              userName: activeUser.fullName,
              isTyping: Boolean(payload.isTyping),
            });
          }
        }
      } catch (err) {
        sendSocketEvent(ws, 'error', {
          message: err instanceof Error ? err.message : 'WebSocket action failed',
          clientTempId: payload.clientTempId ?? null,
        });
      }
    };

    ws.on('message', (raw) => {
      void handleMessage(raw);
    });
    ws.on('pong', () => {
      ws.isAlive = true;
    });
    ws.on('close', cleanup);
    ws.on('error', cleanup);

    const token = extractTokenFromRequest(req);
    if (!token) {
      ws.close(4001, 'Authentication required');
      return;
    }

    let user;
    try {
      const decoded = jwt.verify(token, env.jwtSecret);
      if (typeof decoded?.sub !== 'string' || !decoded.sub.trim()) {
        ws.close(4001, 'Invalid session token subject');
        return;
      }
      user = await prisma.user.findUnique({
        where: { id: decoded.sub },
        select: { id: true, fullName: true, isActive: true, emailVerified: true },
      });
      if (!user || !user.isActive) {
        ws.close(4001, 'Invalid or inactive account');
        return;
      }
      if (env.requireEmailVerification && !user.emailVerified) {
        ws.close(4003, 'Email verification required');
        return;
      }
    } catch {
      ws.close(4001, 'Invalid or expired session token');
      return;
    }

    if (isDisposed || ws.readyState !== 1) return;

    ws.isAlive = true;
    ws.userId = user.id;
    registerUserSocket(user.id, ws);
    sendSocketEvent(ws, 'connected', { userId: user.id });

    // Keep authenticatedUser null while draining so concurrent incoming messages
    // stay queued behind earlier messages in FIFO order.
    while (pendingRawMessages.length > 0 && !isDisposed && ws.readyState === 1) {
      const queued = pendingRawMessages.splice(0, pendingRawMessages.length);
      for (const raw of queued) {
        if (isDisposed || ws.readyState !== 1) break;
        await handleMessage(raw, user);
      }
    }

    if (isDisposed || ws.readyState !== 1) {
      unregisterUserSocket(user.id, ws);
      return;
    }
    authenticatedUser = user;
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      try {
        ws.ping();
      } catch {
        // Ignore ping errors
      }
    }
  }, 25000);
  heartbeat.unref();

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  return wss;
}
