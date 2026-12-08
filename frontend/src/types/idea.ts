export type IdeaStatus =
  | 'DRAFT'
  | 'IN_DISCOVERY'
  | 'BRIEF_READY'
  | 'READY_FOR_MATCHING'
  | 'APPROVED'
  | 'ARCHIVED';

export type IdeaResponseType = 'NEXT_QUESTION' | 'PROJECT_BRIEF';

export type IdeaMessageRole = 'USER' | 'ASSISTANT' | 'SYSTEM';

export interface IdeaMilestoneDraft {
  title: string;
  deliverables: string[];
  acceptanceCriteria: string[];
  estimatedDuration: string;
}

export interface LearningState {
  turnCount: number;
  intelligenceScore: number;
  communicationStyle: 'concise' | 'balanced' | 'detailed';
  inferredPriorities: string[];
  proactiveRecommendations: string[];
  pastSessionsLearned: number;
}

export interface ProjectMemory {
  domain: string;
  platforms: string[];
  confirmedFacts: Record<string, string>;
  additionalRequirements?: string[];
  excludedFeatures?: string[];
  answeredKeys: string[];
  missingKeys: string[];
  scopeAdditions: string[];
  lastQuestionKey: string | null;
  learningState?: LearningState | null;
}

export interface StructuredIdeaBrief {
  projectTitle: string;
  summary: string;
  problemStatement: string;
  platforms?: string[];
  targetUsers: string[];
  coreFeatures: string[];
  recommendedSkills: string[];
  suggestedMilestones: IdeaMilestoneDraft[];
  estimatedBudgetRange: string;
  clientTargetBudget?: string | null;
  estimatedTimeline: string;
  openQuestions: string[];
  clarityScore: number;
}

export interface IdeaMessage {
  id: string;
  sessionId: string;
  role: IdeaMessageRole;
  content: string;
  responseType?: IdeaResponseType | null;
  questionKey?: string | null;
  suggestedQuestions: string[];
  memorySnapshot?: ProjectMemory | null;
  briefSnapshot?: StructuredIdeaBrief | null;
  createdAt: string;
}

export interface IdeaSessionSummary {
  id: string;
  clientUserId: string;
  title: string;
  rawIdea: string;
  category: string | null;
  budgetHint: string | null;
  timelineHint: string | null;
  status: IdeaStatus;
  projectMemory?: ProjectMemory | null;
  structuredBrief: StructuredIdeaBrief | null;
  approvedBrief?: StructuredIdeaBrief | null;
  approvedAt?: string | null;
  lastQuestionKey?: string | null;
  aiProvider: string;
  createdAt: string;
  updatedAt: string;
  _count?: {
    messages: number;
  };
}

export interface IdeaSessionDetail extends IdeaSessionSummary {
  messages: IdeaMessage[];
}
