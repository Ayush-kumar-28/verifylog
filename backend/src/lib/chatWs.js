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
import { createAndBroadcastMessage, markConversationMessagesRead } from './chatService.js';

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

  wss.on('connection', async (ws, req) => {
    const token = extractTokenFromRequest(req);
    if (!token) {
      ws.close(4001, 'Authentication required');
      return;
    }

    let user;
    try {
      const decoded = jwt.verify(token, env.jwtSecret);
      user = await prisma.user.findUnique({
        where: { id: decoded.sub },
        select: { id: true, fullName: true, isActive: true },
      });
      if (!user || !user.isActive) {
        ws.close(4001, 'Invalid or inactive account');
        return;
      }
    } catch {
      ws.close(4001, 'Invalid or expired session token');
      return;
    }

    if (ws.readyState !== 1) return;

    ws.isAlive = true;
    ws.userId = user.id;
    registerUserSocket(user.id, ws);
    sendSocketEvent(ws, 'connected', { userId: user.id });

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', async (raw) => {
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
            senderUserId: user.id,
            content: payload.content,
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
            readerUserId: user.id,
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
            conversation.clientUserId !== user.id &&
            conversation.freelancerUserId !== user.id
          ) {
            return;
          }
          const otherUserId =
            conversation.clientUserId === user.id
              ? conversation.freelancerUserId
              : conversation.clientUserId;
          publishToUsers([otherUserId], 'typing', {
            conversationId: payload.conversationId,
            userId: user.id,
            isTyping: Boolean(payload.isTyping),
          });
        }
      } catch (err) {
        sendSocketEvent(ws, 'error', {
          message: err instanceof Error ? err.message : 'WebSocket action failed',
          clientTempId: payload.clientTempId ?? null,
        });
      }
    });

    ws.on('close', () => {
      unregisterUserSocket(user.id, ws);
    });

    ws.on('error', () => {
      unregisterUserSocket(user.id, ws);
    });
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

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  return wss;
}
