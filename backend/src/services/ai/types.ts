export type IdeaResponseMode = 'NEXT_QUESTION' | 'PROJECT_BRIEF';

export type ProjectDomain =
  | 'ecommerce'
  | 'saas'
  | 'marketplace'
  | 'ai'
  | 'internal_tool'
  | 'general';

export interface IdeaMilestoneDraft {
  title: string;
  deliverables: string[];
  acceptanceCriteria: string[];
  estimatedDuration: string;
}

export interface StructuredIdeaBrief {
  projectTitle: string;
  summary: string;
  problemStatement: string;
  platforms: string[];
  targetUsers: string[];
  coreFeatures: string[];
  recommendedSkills: string[];
  suggestedMilestones: IdeaMilestoneDraft[];
  estimatedBudgetRange: string;
  estimatedTimeline: string;
  openQuestions: string[];
  clarityScore: number;
}

export interface ProjectMemory {
  domain: ProjectDomain;
  platforms: string[];
  confirmedFacts: Record<string, string>;
  additionalRequirements: string[];
  answeredKeys: string[];
  missingKeys: string[];
  scopeAdditions: string[];
  lastQuestionKey: string | null;
}

export interface RequirementSlot {
  key: string;
  label: string;
  priority: number;
  question: string;
  quickReplies: string[];
}

export interface IdeaChatTurn {
  role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  content: string;
  questionKey?: string | null;
}

export interface ClientContext {
  fullName: string;
  companyName?: string | null;
  industry?: string | null;
  preferredBudgetRange?: string | null;
}

export interface KnowledgeTemplate {
  id: string;
  domain: ProjectDomain;
  title: string;
  recommendedFeatures: string[];
  recommendedSkills: string[];
}

export interface OrchestrationContext {
  title: string;
  rawIdea: string;
  category: string | null;
  budgetHint: string | null;
  timelineHint: string | null;
  client: ClientContext;
  history: IdeaChatTurn[];
  latestUserMessage: string;
  previousMemory: ProjectMemory | null;
  previousBrief: StructuredIdeaBrief | null;
  lastQuestionKey: string | null;
  templates: KnowledgeTemplate[];
}

export interface OrchestrationTurnResult {
  responseType: IdeaResponseMode;
  assistantReply: string;
  activeQuestionKey: string | null;
  suggestedQuestions: string[];
  projectMemory: ProjectMemory;
  structuredBrief: StructuredIdeaBrief;
  provider: string;
}
