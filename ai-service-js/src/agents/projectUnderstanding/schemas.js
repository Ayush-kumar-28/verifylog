import { randomUUID } from 'node:crypto';
import { z } from 'zod';

export function utcNowIso() {
  return new Date().toISOString();
}

export function makeId(prefix) {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

export const SessionStateEnum = z.enum(['gathering', 'awaiting_approval', 'approved']);

export const DimensionNameEnum = z.enum([
  'users',
  'features',
  'integrations',
  'budget',
  'timeline',
  'expected_outcomes',
]);

export const DIMENSION_NAMES = DimensionNameEnum.options;

export const DimensionStatusEnum = z.enum([
  'missing',
  'partial',
  'provided',
  'client_undecided',
]);

export const BudgetOrTimelineStatusEnum = z.enum(['provided', 'not_provided', 'flexible']);

export const BriefStatusEnum = z.enum(['awaiting_approval', 'approved']);

export const ChatMessageSchema = z.object({
  role: z.enum(['client', 'assistant']),
  content: z.string(),
  timestamp: z.string().default(utcNowIso),
});

export const BudgetContextSchema = z.object({
  provided_by_client: z.boolean().default(false),
  status: BudgetOrTimelineStatusEnum.default('not_provided'),
  currency: z.string().nullable().default(null),
  min_amount: z.number().nullable().default(null),
  max_amount: z.number().nullable().default(null),
  notes: z.string().default('Not specified by client yet.'),
});

export const TimelineContextSchema = z.object({
  provided_by_client: z.boolean().default(false),
  status: BudgetOrTimelineStatusEnum.default('not_provided'),
  duration_weeks: z.number().int().nullable().default(null),
  target_launch_date: z.string().nullable().default(null),
  notes: z.string().default('Not specified by client yet.'),
});

export const DimensionStatusesSchema = z.object({
  users: DimensionStatusEnum.default('missing'),
  features: DimensionStatusEnum.default('missing'),
  integrations: DimensionStatusEnum.default('missing'),
  budget: DimensionStatusEnum.default('missing'),
  timeline: DimensionStatusEnum.default('missing'),
  expected_outcomes: DimensionStatusEnum.default('missing'),
});

export const CollectedContextSchema = z.object({
  project_summary: z.string().default(''),
  dimension_statuses: DimensionStatusesSchema.default(() => DimensionStatusesSchema.parse({})),
  users_notes: z.array(z.string()).default([]),
  features_notes: z.array(z.string()).default([]),
  integrations_notes: z.array(z.string()).default([]),
  expected_outcomes_notes: z.array(z.string()).default([]),
  constraints_and_preferences: z.array(z.string()).default([]),
  budget: BudgetContextSchema.default(() => BudgetContextSchema.parse({})),
  timeline: TimelineContextSchema.default(() => TimelineContextSchema.parse({})),
});

export const ClarificationQuestionSchema = z.object({
  dimension: DimensionNameEnum,
  question: z.string(),
  why_it_matters: z.string(),
  suggested_options: z.array(z.string()).default([]),
});

export const ContextAnalysisResultSchema = z.object({
  updated_context: CollectedContextSchema,
  ready_to_generate_brief: z.boolean(),
  client_requested_brief_now: z.boolean().default(false),
  assistant_reply: z.string(),
  clarification_questions: z.array(ClarificationQuestionSchema).default([]),
});

export const ProjectScopeSchema = z.object({
  in_scope: z.array(z.string()).default([]),
  out_of_scope: z.array(z.string()).default([]),
});

export const ProjectFeatureSchema = z.object({
  name: z.string(),
  description: z.string(),
  priority: z.enum(['must_have', 'should_have', 'nice_to_have']).default('must_have'),
});

export const BudgetInfoSchema = z.object({
  status: BudgetOrTimelineStatusEnum.default('not_provided'),
  currency: z.string().nullable().default(null),
  min_amount: z.number().nullable().default(null),
  max_amount: z.number().nullable().default(null),
  notes: z.string().default('Not specified by client.'),
});

export const TimelineInfoSchema = z.object({
  status: BudgetOrTimelineStatusEnum.default('not_provided'),
  duration_weeks: z.number().int().nullable().default(null),
  target_launch_date: z.string().nullable().default(null),
  notes: z.string().default('Not specified by client.'),
});

export const BudgetSuggestionTierSchema = z.object({
  tier_name: z.string(),
  currency: z.string().default('USD'),
  min_amount: z.number(),
  max_amount: z.number(),
  estimated_timeline_weeks: z.string(),
  scope_summary: z.string(),
  recommended: z.boolean().default(false),
});

export const BriefDraftPayloadSchema = z.object({
  title: z.string().default(''),
  overview: z.string(),
  problem_statement: z.string(),
  platforms: z.array(z.string()).default(['website']),
  target_users: z.array(z.string()),
  scope: ProjectScopeSchema,
  features: z.array(ProjectFeatureSchema),
  functional_requirements: z.array(z.string()),
  recommended_skills: z.array(z.string()).default([]),
  deliverables: z.array(z.string()),
  estimated_budget: BudgetInfoSchema,
  timeline: TimelineInfoSchema,
  budget_suggestions: z.array(BudgetSuggestionTierSchema).default([]),
  acceptance_criteria: z.array(z.string()),
});

export const ProjectBriefSchema = BriefDraftPayloadSchema.extend({
  brief_id: z.string().default(() => makeId('brief')),
  version: z.number().int().default(1),
  status: BriefStatusEnum.default('awaiting_approval'),
  ready_for_matching: z.boolean().default(false),
  approved_at: z.string().nullable().default(null),
});

export const UnderstandingSessionSchema = z.object({
  session_id: z.string().default(() => makeId('sess')),
  client_id: z.string().nullable().default(null),
  project_id: z.string().nullable().default(null),
  state: SessionStateEnum.default('gathering'),
  clarification_rounds: z.number().int().default(0),
  messages: z.array(ChatMessageSchema).default([]),
  collected_context: CollectedContextSchema.default(() => CollectedContextSchema.parse({})),
  pending_questions: z.array(ClarificationQuestionSchema).default([]),
  brief: ProjectBriefSchema.nullable().default(null),
  created_at: z.string().default(utcNowIso),
  updated_at: z.string().default(utcNowIso),
});

// --- API Request Schemas ---

export const StartSessionRequestSchema = z.object({
  project_idea: z.string().trim().min(5).max(5000),
  session_id: z.string().nullable().optional(),
  client_id: z.string().nullable().optional(),
  project_id: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  budget_hint: z.string().nullable().optional(),
  timeline_hint: z.string().nullable().optional(),
});

export const SendMessageRequestSchema = z.object({
  message: z.string().trim().min(1).max(5000),
});

export const GenerateBriefRequestSchema = z
  .object({
    additional_notes: z.string().max(2000).nullable().optional(),
  })
  .optional()
  .default({});

export const ApproveBriefRequestSchema = z.object({
  approved: z.boolean().default(true),
  approval_notes: z.string().max(1000).nullable().optional(),
});
