import type { RoleType } from './auth';

export interface ChatProjectContext {
  id: string;
  title: string;
  summary: string;
  platforms: string[];
  clientTargetBudget: string | null;
  estimatedTimeline: string | null;
}

export interface ChatCounterparty {
  id: string;
  fullName: string;
  role: RoleType;
  headline: string;
  companyName: string | null;
  avatarUrl: string | null;
}

export interface ChatMessageItem {
  id: string;
  conversationId: string;
  senderUserId: string;
  senderName?: string | null;
  content: string;
  readAt: string | null;
  createdAt: string;
}

export interface ChatConversation {
  id: string;
  ideaSessionId: string;
  freelancerMatchId: string;
  matchStatus: string;
  contractId?: string | null;
  contractStatus?: string | null;
  lastMessageAt: string | null;
  updatedAt: string;
  unreadCount: number;
  project: ChatProjectContext;
  counterparty: ChatCounterparty;
  lastMessage: ChatMessageItem | null;
}
