import type { RoleType } from './auth';
import type { UploadedAttachment } from '../lib/api';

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
  attachments?: UploadedAttachment[];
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

export interface TeamChannelMember {
  userId: string;
  fullName: string;
  role: RoleType;
  teamRoleTitle: string;
  headline: string;
  avatarUrl: string | null;
}

export interface TeamMessageItem {
  id: string;
  ideaSessionId: string;
  senderUserId: string;
  senderName: string | null;
  senderRole: RoleType | null;
  senderRoleTitle: string | null;
  senderAvatarUrl: string | null;
  content: string;
  attachments?: UploadedAttachment[];
  createdAt: string;
}

export interface TeamChannel {
  ideaSessionId: string;
  projectTitle: string;
  summary: string;
  hiringMode: 'SINGLE' | 'TEAM';
  platforms: string[];
  clientTargetBudget: string | null;
  estimatedTimeline: string | null;
  rolesCount: number;
  members: TeamChannelMember[];
  unreadCount: number;
  lastMessageAt: string;
  lastMessage: TeamMessageItem | null;
}
