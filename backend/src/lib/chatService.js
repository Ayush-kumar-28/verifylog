import { MatchStatus } from '@prisma/client';
import { prisma } from './prisma.js';
import { publishToUsers } from './chatEvents.js';

export function formatChatMessage(msg) {
  return {
    id: msg.id,
    conversationId: msg.conversationId,
    senderUserId: msg.senderUserId,
    senderName: msg.sender?.fullName ?? null,
    content: msg.content,
    readAt: msg.readAt,
    createdAt: msg.createdAt,
  };
}

export async function createAndBroadcastMessage({ conversationId, senderUserId, content }) {
  const trimmed = typeof content === 'string' ? content.trim() : '';
  if (!trimmed) {
    const err = new Error('Message cannot be empty');
    err.statusCode = 400;
    throw err;
  }
  if (trimmed.length > 4000) {
    const err = new Error('Message cannot exceed 4000 characters');
    err.statusCode = 400;
    throw err;
  }

  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      freelancerMatch: { select: { status: true } },
    },
  });

  if (!conversation) {
    const err = new Error('Conversation not found');
    err.statusCode = 404;
    throw err;
  }
  if (conversation.clientUserId !== senderUserId && conversation.freelancerUserId !== senderUserId) {
    const err = new Error('You do not have access to this conversation');
    err.statusCode = 403;
    throw err;
  }
  if (conversation.freelancerMatch?.status !== MatchStatus.ACCEPTED) {
    const err = new Error('Chat unlocks after the freelancer accepts the invitation');
    err.statusCode = 403;
    throw err;
  }

  const now = new Date();
  const created = await prisma.$transaction(async (tx) => {
    const msg = await tx.chatMessage.create({
      data: {
        conversationId: conversation.id,
        senderUserId,
        content: trimmed,
      },
      include: {
        sender: { select: { id: true, fullName: true } },
      },
    });
    await tx.conversation.update({
      where: { id: conversation.id },
      data: { lastMessageAt: now },
    });
    return msg;
  });

  const formatted = formatChatMessage(created);
  publishToUsers(
    [conversation.clientUserId, conversation.freelancerUserId],
    'message_created',
    {
      conversationId: conversation.id,
      message: formatted,
    },
  );

  return formatted;
}

export async function markConversationMessagesRead({ conversationId, readerUserId }) {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    select: { id: true, clientUserId: true, freelancerUserId: true },
  });

  if (!conversation) {
    const err = new Error('Conversation not found');
    err.statusCode = 404;
    throw err;
  }
  if (conversation.clientUserId !== readerUserId && conversation.freelancerUserId !== readerUserId) {
    const err = new Error('You do not have access to this conversation');
    err.statusCode = 403;
    throw err;
  }

  const now = new Date();
  const updated = await prisma.chatMessage.updateMany({
    where: {
      conversationId: conversation.id,
      senderUserId: { not: readerUserId },
      readAt: null,
    },
    data: { readAt: now },
  });

  if (updated.count > 0) {
    const otherUserId =
      conversation.clientUserId === readerUserId
        ? conversation.freelancerUserId
        : conversation.clientUserId;
    publishToUsers([otherUserId], 'messages_read', {
      conversationId: conversation.id,
      readerUserId,
      readAt: now.toISOString(),
    });
  }

  return updated.count;
}
