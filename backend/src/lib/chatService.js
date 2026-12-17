import { HiringMode, MatchStatus, RoleType } from '@prisma/client';
import { prisma } from './prisma.js';
import { buildDefaultFreelancerAvatarUrl } from './avatar.js';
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

export function buildTeamChannelMembers(session) {
  const members = [
    {
      userId: session.client.id,
      fullName: session.client.fullName,
      role: RoleType.CLIENT,
      teamRoleTitle: 'Project Client',
      headline: session.client.clientProfile?.companyName || session.client.clientProfile?.industry || 'Client',
      avatarUrl: null,
    },
  ];

  const seenIds = new Set([session.client.id]);
  for (const match of session.freelancerMatches ?? []) {
    if (match.status !== MatchStatus.ACCEPTED) continue;
    if (seenIds.has(match.freelancerUserId)) continue;
    seenIds.add(match.freelancerUserId);
    members.push({
      userId: match.freelancerUserId,
      fullName: match.freelancerUser?.fullName ?? 'Team Freelancer',
      role: RoleType.FREELANCER,
      teamRoleTitle: match.teamRole?.title ?? match.roleTitle ?? 'Team Member',
      headline: match.freelancerProfile?.headline ?? 'VerifiedLog Freelancer',
      avatarUrl:
        match.freelancerProfile?.avatarUrl ||
        buildDefaultFreelancerAvatarUrl(match.freelancerUserId),
    });
  }

  return members;
}

export function formatTeamMessage(msg, memberByUserId = new Map()) {
  const member = memberByUserId.get(msg.senderUserId);
  return {
    id: msg.id,
    ideaSessionId: msg.ideaSessionId,
    senderUserId: msg.senderUserId,
    senderName: msg.sender?.fullName ?? member?.fullName ?? null,
    senderRole: member?.role ?? null,
    senderRoleTitle: member?.teamRoleTitle ?? null,
    senderAvatarUrl: member?.avatarUrl ?? null,
    content: msg.content,
    createdAt: msg.createdAt,
  };
}

export async function getProjectTeamChannelContext(ideaSessionId, userId) {
  const session = await prisma.ideaSession.findUnique({
    where: { id: ideaSessionId },
    include: {
      client: {
        select: {
          id: true,
          fullName: true,
          clientProfile: { select: { companyName: true, industry: true } },
        },
      },
      teamRoles: { orderBy: { orderIndex: 'asc' } },
      freelancerMatches: {
        where: { status: MatchStatus.ACCEPTED },
        include: {
          teamRole: { select: { id: true, title: true } },
          freelancerUser: { select: { id: true, fullName: true } },
          freelancerProfile: { select: { headline: true, avatarUrl: true } },
        },
      },
    },
  });

  if (!session) {
    const err = new Error('Project team channel not found');
    err.statusCode = 404;
    throw err;
  }

  const members = buildTeamChannelMembers(session);
  const isParticipant = members.some((m) => m.userId === userId);
  if (!isParticipant) {
    const err = new Error('You do not have access to this project team room');
    err.statusCode = 403;
    throw err;
  }

  if (session.hiringMode !== HiringMode.TEAM && session.freelancerMatches.length < 2) {
    const err = new Error('Team room is available for projects in Team mode');
    err.statusCode = 400;
    throw err;
  }

  const participantIds = members.map((m) => m.userId);
  const memberByUserId = new Map(members.map((m) => [m.userId, m]));

  return { session, members, participantIds, memberByUserId };
}

export async function createAndBroadcastTeamMessage({ ideaSessionId, senderUserId, content }) {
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

  const { participantIds, memberByUserId } = await getProjectTeamChannelContext(
    ideaSessionId,
    senderUserId,
  );

  const now = new Date();
  const created = await prisma.$transaction(async (tx) => {
    const msg = await tx.teamMessage.create({
      data: {
        ideaSessionId,
        senderUserId,
        content: trimmed,
      },
      include: {
        sender: { select: { id: true, fullName: true } },
      },
    });
    await tx.teamChatReadState.upsert({
      where: {
        ideaSessionId_userId: { ideaSessionId, userId: senderUserId },
      },
      create: {
        ideaSessionId,
        userId: senderUserId,
        lastReadAt: now,
      },
      update: {
        lastReadAt: now,
      },
    });
    return msg;
  });

  const formatted = formatTeamMessage(created, memberByUserId);
  publishToUsers(participantIds, 'team_message_created', {
    ideaSessionId,
    message: formatted,
  });

  return formatted;
}

export async function markTeamMessagesRead({ ideaSessionId, readerUserId }) {
  const { participantIds } = await getProjectTeamChannelContext(ideaSessionId, readerUserId);
  const now = new Date();

  await prisma.teamChatReadState.upsert({
    where: {
      ideaSessionId_userId: { ideaSessionId, userId: readerUserId },
    },
    create: {
      ideaSessionId,
      userId: readerUserId,
      lastReadAt: now,
    },
    update: {
      lastReadAt: now,
    },
  });

  const otherIds = participantIds.filter((id) => id !== readerUserId);
  if (otherIds.length > 0) {
    publishToUsers(otherIds, 'team_messages_read', {
      ideaSessionId,
      readerUserId,
      readAt: now.toISOString(),
    });
  }

  return now;
}
