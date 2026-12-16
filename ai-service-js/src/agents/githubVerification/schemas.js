import { z } from 'zod';
import { makeId, utcNowIso } from '../projectUnderstanding/schemas.js';

export const DeliverableStatusEnum = z.enum([
  'verified',
  'partial',
  'missing',
  'needs_manual_review',
]);

export const OverallProgressStatusEnum = z.enum([
  'not_started',
  'in_progress',
  'ready_for_review',
  'verified',
]);

export const ConfidenceLevelEnum = z.enum(['high', 'medium', 'low']);

export const GitHubCommitSchema = z.object({
  sha: z.string().min(4),
  message: z.string(),
  author: z.string().default(''),
  committed_at: z.string().nullable().optional().default(null),
  url: z.string().nullable().optional().default(null),
  files_changed: z.array(z.string()).default([]),
  additions: z.number().int().nullable().optional().default(null),
  deletions: z.number().int().nullable().optional().default(null),
});

export const GitHubPullRequestSchema = z.object({
  number: z.number().int().min(1),
  title: z.string(),
  body: z.string().default(''),
  state: z.enum(['open', 'closed']).default('open'),
  merged: z.boolean().default(false),
  author: z.string().default(''),
  created_at: z.string().nullable().optional().default(null),
  merged_at: z.string().nullable().optional().default(null),
  url: z.string().nullable().optional().default(null),
  labels: z.array(z.string()).default([]),
  files_changed: z.array(z.string()).default([]),
});

export const MilestoneSpecSchema = z.object({
  milestone_id: z.string().nullable().optional().default(null),
  title: z.string().trim().min(2).max(200),
  description: z.string().default(''),
  deliverables: z.array(z.string().min(1)).min(1),
  acceptance_criteria: z.array(z.string()).default([]),
  deadline: z.string().nullable().optional().default(null),
});

export const VerifyMilestoneRequestSchema = z.object({
  repo_url: z.string().nullable().optional().default(null),
  repo_owner: z.string().nullable().optional().default(null),
  repo_name: z.string().nullable().optional().default(null),
  branch: z.string().nullable().optional().default(null),
  since: z.string().nullable().optional().default(null),
  until: z.string().nullable().optional().default(null),
  max_commits: z.number().int().min(1).max(100).default(30),
  max_pull_requests: z.number().int().min(1).max(50).default(20),
  fetch_commit_files: z.boolean().default(true),
  github_token: z.string().nullable().optional().default(null),
  commits: z.array(GitHubCommitSchema).nullable().optional().default(null),
  pull_requests: z.array(GitHubPullRequestSchema).nullable().optional().default(null),
  milestone: MilestoneSpecSchema,
  project_id: z.string().nullable().optional().default(null),
  contract_id: z.string().nullable().optional().default(null),
});

export const DeliverableCheckSchema = z.object({
  deliverable: z.string(),
  status: DeliverableStatusEnum,
  reasoning: z.string(),
  cited_commit_shas: z.array(z.string()).default([]),
  cited_pr_numbers: z.array(z.number().int()).default([]),
  matched_files: z.array(z.string()).default([]),
});

export const AcceptanceCriterionCheckSchema = z.object({
  criterion: z.string(),
  status: DeliverableStatusEnum,
  reasoning: z.string(),
  cited_commit_shas: z.array(z.string()).default([]),
  cited_pr_numbers: z.array(z.number().int()).default([]),
});

export const VerificationAnalysisPayloadSchema = z.object({
  overall_status: OverallProgressStatusEnum,
  completion_percentage: z.number().int().min(0).max(100),
  confidence: ConfidenceLevelEnum,
  executive_summary: z.string(),
  deliverable_checks: z.array(DeliverableCheckSchema).default([]),
  acceptance_criteria_checks: z.array(AcceptanceCriterionCheckSchema).default([]),
  missing_deliverables: z.array(z.string()).default([]),
  unmet_acceptance_criteria: z.array(z.string()).default([]),
  blockers_or_risks: z.array(z.string()).default([]),
  recommended_next_steps: z.array(z.string()).default([]),
});

export const RepositoryActivitySummarySchema = z.object({
  repo_full_name: z.string(),
  branch: z.string().nullable().default(null),
  source_mode: z.enum(['github_api', 'snapshot', 'hybrid']),
  commits_analyzed: z.number().int().default(0),
  pull_requests_analyzed: z.number().int().default(0),
  merged_prs_count: z.number().int().default(0),
  open_prs_count: z.number().int().default(0),
});

export const MilestoneVerificationReportSchema = VerificationAnalysisPayloadSchema.extend({
  report_id: z.string().default(() => makeId('ver')),
  project_id: z.string().nullable().default(null),
  contract_id: z.string().nullable().default(null),
  milestone: MilestoneSpecSchema,
  repository: RepositoryActivitySummarySchema,
  markdown_report: z.string().default(''),
  created_at: z.string().default(utcNowIso),
});
