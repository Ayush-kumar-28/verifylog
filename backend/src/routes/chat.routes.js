import { Router } from 'express';
import { z } from 'zod';
import { MatchStatus, RoleType } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { buildDefaultFreelancerAvatarUrl } from '../lib/avatar.js';
import {
  buildTeamChannelMembers,
  createAndBroadcastMessage,
  createAndBroadcastTeamMessage,
  formatChatMessage,
  formatTeamMessage,
  getProjectTeamChannelContext,
  getTotalTeamUnreadCount,
  isTeamChannelSessionEligible,
  markConversationMessagesRead,
  markTeamMessagesRead,
} from '../lib/chatService.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const sendMessageSchema = z
  .object({
    content: z.string().trim().max(4000, 'Message cannot exceed 4000 characters').optional().default(''),
    attachmentIds: z.array(z.string().min(1)).max(5).optional().default([]),
  })
  .refine((d) => d.content.length > 0 || d.attachmentIds.length > 0, {
    message: 'Message or attachment is required',
  });

export function formatConversationSummary(conv, currentUserId, unreadCount = 0) {
  const brief = conv.ideaSession.approvedBrief ?? conv.ideaSession.structuredBrief ?? {};
  const memory = conv.ideaSession.projectMemory ?? {};
  const isClientViewer = conv.clientUserId === currentUserId;

  const counterparty = isClientViewer
    ? {
        id: conv.freelancer.id,
        fullName: conv.freelancer.fullName,
        role: RoleType.FREELANCER,
        headline: conv.freelancer.freelancerProfile?.headline ?? 'VerifiedLog Freelancer',
        companyName: null,
        avatarUrl:
          conv.freelancer.freelancerProfile?.avatarUrl ||
          buildDefaultFreelancerAvatarUrl(conv.freelancer.id),
      }
    : {
        id: conv.client.id,
        fullName: conv.client.fullName,
        role: RoleType.CLIENT,
        headline: conv.client.clientProfile?.industry ?? 'VerifiedLog Client',
        companyName: conv.client.clientProfile?.companyName ?? null,
        avatarUrl: null,
      };

  const lastMsg = Array.isArray(conv.messages) && conv.messages.length > 0 ? conv.messages[0] : null;

  return {
    id: conv.id,
    ideaSessionId: conv.ideaSessionId,
    freelancerMatchId: conv.freelancerMatchId,
    matchStatus: conv.freelancerMatch?.status ?? MatchStatus.ACCEPTED,
    contractId: conv.contract?.id ?? null,
    contractStatus: conv.contract?.status ?? null,
    lastMessageAt: conv.lastMessageAt,
    updatedAt: conv.updatedAt,
    unreadCount,
    project: {
      id: conv.ideaSession.id,
      title: brief.projectTitle ?? conv.ideaSession.title,
      summary: brief.summary ?? conv.ideaSession.rawIdea,
      platforms: Array.isArray(brief.platforms)
        ? brief.platforms
        : Array.isArray(memory.platforms)
          ? memory.platforms
          : ['website'],
      clientTargetBudget:
        brief.clientTargetBudget ??
        memory?.confirmedFacts?.budget ??
        conv.ideaSession.budgetHint ??
        null,
      estimatedTimeline: brief.estimatedTimeline ?? conv.ideaSession.timelineHint ?? null,
    },
    counterparty,
    lastMessage: lastMsg
      ? {
          id: lastMsg.id,
          conversationId: lastMsg.conversationId,
          senderUserId: lastMsg.senderUserId,
          content: lastMsg.content,
          attachments: Array.isArray(lastMsg.attachments) ? lastMsg.attachments : [],
          readAt: lastMsg.readAt,
          createdAt: lastMsg.createdAt,
        }
      : null,
  };
}

/**
 * Lists all unlocked project conversations for the authenticated client or freelancer.
 */
router.get('/conversations', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const conversations = await prisma.conversation.findMany({
      where: {
        OR: [{ clientUserId: userId }, { freelancerUserId: userId }],
        freelancerMatch: { status: MatchStatus.ACCEPTED },
      },
      orderBy: [{ lastMessageAt: 'desc' }, { updatedAt: 'desc' }],
      include: {
        ideaSession: true,
        freelancerMatch: { select: { id: true, status: true } },
        contract: { select: { id: true, status: true } },
        client: {
          select: {
            id: true,
            fullName: true,
            clientProfile: { select: { companyName: true, industry: true } },
          },
        },
        freelancer: {
          select: {
            id: true,
            fullName: true,
            freelancerProfile: { select: { headline: true, avatarUrl: true } },
          },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    const convIds = conversations.map((c) => c.id);
    const unreadGrouped =
      convIds.length > 0
        ? await prisma.chatMessage.groupBy({
            by: ['conversationId'],
            where: {
              conversationId: { in: convIds },
              senderUserId: { not: userId },
              readAt: null,
            },
            _count: { id: true },
          })
        : [];

    const unreadMap = new Map(unreadGrouped.map((row) => [row.conversationId, row._count.id]));
    const formatted = conversations
      .map((conv) => formatConversationSummary(conv, userId, unreadMap.get(conv.id) ?? 0))
      .sort((a, b) => {
        const aTime = new Date(a.lastMessageAt ?? a.updatedAt).getTime();
        const bTime = new Date(b.lastMessageAt ?? b.updatedAt).getTime();
        return bTime - aTime;
      });
    const totalDirectUnread = formatted.reduce((sum, c) => sum + c.unreadCount, 0);

    // Also compute unread count across any project team channels so sidebar badges stay accurate
    const totalTeamUnread = await getTotalTeamUnreadCount(userId);

    res.json({
      conversations: formatted,
      totalUnreadCount: totalDirectUnread + totalTeamUnread,
      totalDirectUnread,
      totalTeamUnread,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Returns message history for a conversation and marks incoming messages as read.
 */
router.get('/conversations/:conversationId/messages', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const conversation = await prisma.conversation.findUnique({
      where: { id: req.params.conversationId },
      include: {
        ideaSession: true,
        freelancerMatch: { select: { id: true, status: true } },
        contract: { select: { id: true, status: true } },
        client: {
          select: {
            id: true,
            fullName: true,
            clientProfile: { select: { companyName: true, industry: true } },
          },
        },
        freelancer: {
          select: {
            id: true,
            fullName: true,
            freelancerProfile: { select: { headline: true, avatarUrl: true } },
          },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!conversation) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }
    if (conversation.clientUserId !== userId && conversation.freelancerUserId !== userId) {
      res.status(403).json({ error: 'You do not have access to this conversation' });
      return;
    }
    if (conversation.freelancerMatch?.status !== MatchStatus.ACCEPTED) {
      res.status(403).json({ error: 'Chat unlocks after the freelancer accepts the invitation' });
      return;
    }

    await markConversationMessagesRead({
      conversationId: conversation.id,
      readerUserId: userId,
    });

    const messages = await prisma.chatMessage.findMany({
      where: { conversationId: conversation.id },
      orderBy: { createdAt: 'asc' },
      include: {
        sender: { select: { id: true, fullName: true } },
      },
    });

    res.json({
      conversation: formatConversationSummary(conversation, userId, 0),
      messages: messages.map(formatChatMessage),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * HTTP fallback for sending a message (also broadcasts live over WebSocket).
 */
router.post('/conversations/:conversationId/messages', requireAuth, async (req, res, next) => {
  try {
    const parsed = sendMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid message content',
      });
      return;
    }

    const message = await createAndBroadcastMessage({
      conversationId: req.params.conversationId,
      senderUserId: req.user.id,
      content: parsed.data.content,
      attachmentIds: parsed.data.attachmentIds,
    });

    res.status(201).json({ message });
  } catch (err) {
    if (err?.statusCode) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    next(err);
  }
});

/**
 * Marks unread messages in a conversation as read and notifies the sender over WebSocket.
 */
router.post('/conversations/:conversationId/read', requireAuth, async (req, res, next) => {
  try {
    const updatedCount = await markConversationMessagesRead({
      conversationId: req.params.conversationId,
      readerUserId: req.user.id,
    });

    res.json({ updatedCount });
  } catch (err) {
    if (err?.statusCode) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    next(err);
  }
});

function formatTeamChannelSummary(session, members, lastMessage, unreadCount = 0) {
  const brief = session.approvedBrief ?? session.structuredBrief ?? {};
  const memory = session.projectMemory ?? {};
  const memberByUserId = new Map(members.map((m) => [m.userId, m]));

  return {
    ideaSessionId: session.id,
    projectTitle: brief.projectTitle ?? session.title,
    summary: brief.summary ?? session.rawIdea,
    hiringMode: session.hiringMode ?? HiringMode.TEAM,
    platforms: Array.isArray(brief.platforms)
      ? brief.platforms
      : Array.isArray(memory.platforms)
        ? memory.platforms
        : ['website'],
    clientTargetBudget:
      brief.clientTargetBudget ??
      memory?.confirmedFacts?.budget ??
      session.budgetHint ??
      null,
    estimatedTimeline: brief.estimatedTimeline ?? session.timelineHint ?? null,
    rolesCount: (session.teamRoles ?? []).length,
    members,
    unreadCount,
    lastMessageAt: lastMessage?.createdAt ?? session.updatedAt,
    lastMessage: lastMessage ? formatTeamMessage(lastMessage, memberByUserId) : null,
  };
}

/**
 * Lists all Project Team group chat channels accessible to the authenticated client or accepted freelancer.
 */
router.get('/team-channels', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const candidateSessions = await prisma.ideaSession.findMany({
      where: {
        OR: [
          { clientUserId: userId },
          {
            freelancerMatches: {
              some: { freelancerUserId: userId, status: MatchStatus.ACCEPTED },
            },
          },
        ],
      },
      orderBy: { updatedAt: 'desc' },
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
        teamMessages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: {
            sender: { select: { id: true, fullName: true } },
          },
        },
        teamReadStates: {
          where: { userId },
          select: { lastReadAt: true },
        },
      },
    });

    const sessions = candidateSessions.filter((s) =>
      isTeamChannelSessionEligible(s, s.freelancerMatches.length),
    );

    const unreadCounts = await Promise.all(
      sessions.map((session) =>
        prisma.teamMessage.count({
          where: {
            ideaSessionId: session.id,
            senderUserId: { not: userId },
            ...(session.teamReadStates[0]?.lastReadAt
              ? { createdAt: { gt: session.teamReadStates[0].lastReadAt } }
              : {}),
          },
        }),
      ),
    );

    const channels = sessions.map((session, idx) => {
      const members = buildTeamChannelMembers(session);
      const lastMsg = session.teamMessages[0] ?? null;
      return formatTeamChannelSummary(session, members, lastMsg, unreadCounts[idx] ?? 0);
    });

    channels.sort(
      (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime(),
    );

    res.json({
      channels,
      totalUnreadCount: channels.reduce((sum, c) => sum + c.unreadCount, 0),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Returns message history for a Project Team channel and marks incoming messages as read.
 */
router.get('/team-channels/:sessionId/messages', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { session, members, memberByUserId } = await getProjectTeamChannelContext(
      req.params.sessionId,
      userId,
    );

    await markTeamMessagesRead({
      ideaSessionId: session.id,
      readerUserId: userId,
    });

    const messages = await prisma.teamMessage.findMany({
      where: { ideaSessionId: session.id },
      orderBy: { createdAt: 'asc' },
      include: {
        sender: { select: { id: true, fullName: true } },
      },
    });

    const lastMsg = messages.length > 0 ? messages[messages.length - 1] : null;
    res.json({
      channel: formatTeamChannelSummary(session, members, lastMsg, 0),
      messages: messages.map((msg) => formatTeamMessage(msg, memberByUserId)),
    });
  } catch (err) {
    if (err?.statusCode) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    next(err);
  }
});

/**
 * Sends a message in a Project Team group channel (also broadcasts live via WebSocket).
 */
router.post('/team-channels/:sessionId/messages', requireAuth, async (req, res, next) => {
  try {
    const parsed = sendMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid message content',
      });
      return;
    }

    const message = await createAndBroadcastTeamMessage({
      ideaSessionId: req.params.sessionId,
      senderUserId: req.user.id,
      content: parsed.data.content,
      attachmentIds: parsed.data.attachmentIds,
    });

    res.status(201).json({ message });
  } catch (err) {
    if (err?.statusCode) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    next(err);
  }
});

/**
 * Marks team channel messages read up to now.
 */
router.post('/team-channels/:sessionId/read', requireAuth, async (req, res, next) => {
  try {
    const readAt = await markTeamMessagesRead({
      ideaSessionId: req.params.sessionId,
      readerUserId: req.user.id,
    });
    res.json({ readAt });
  } catch (err) {
    if (err?.statusCode) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    next(err);
  }
});

export default router;
