import { MilestoneVerificationReportSchema } from './schemas.js';

const UNMET_STATUSES = new Set(['missing', 'partial']);

function resolveValidShas(citedShas, commits) {
  const valid = [];
  const seen = new Set();
  for (const raw of citedShas ?? []) {
    const token = String(raw).trim().toLowerCase();
    if (token.length < 4) continue;
    const matched = commits.find((c) => c.sha.toLowerCase().startsWith(token));
    if (matched && !seen.has(matched.sha)) {
      seen.add(matched.sha);
      valid.push(matched.sha.slice(0, 7));
    }
  }
  return valid;
}

function resolveValidPrs(citedPrs, pullRequests) {
  const validSet = new Set(pullRequests.map((pr) => pr.number));
  const seen = new Set();
  const result = [];
  for (const num of citedPrs ?? []) {
    if (validSet.has(num) && !seen.has(num)) {
      seen.add(num);
      result.push(num);
    }
  }
  return result;
}

function resolveValidFiles(matchedFiles, knownFiles) {
  if (knownFiles.size === 0) return [];
  const seen = new Set();
  const result = [];
  for (const p of matchedFiles ?? []) {
    const cleaned = String(p).trim();
    if (knownFiles.has(cleaned) && !seen.has(cleaned)) {
      seen.add(cleaned);
      result.push(cleaned);
    }
  }
  return result;
}

export function buildNoActivityAnalysis(milestone) {
  return {
    overall_status: 'not_started',
    completion_percentage: 0,
    confidence: 'high',
    executive_summary: `No GitHub commits or pull requests were found for '${milestone.title}'. All milestone deliverables remain missing.`,
    deliverable_checks: milestone.deliverables.map((d) => ({
      deliverable: d,
      status: 'missing',
      reasoning: 'No commits or pull requests were found in the repository for this milestone.',
      cited_commit_shas: [],
      cited_pr_numbers: [],
      matched_files: [],
    })),
    acceptance_criteria_checks: (milestone.acceptance_criteria ?? []).map((c) => ({
      criterion: c,
      status: 'missing',
      reasoning: 'No commits or pull requests were found to evaluate this criterion.',
      cited_commit_shas: [],
      cited_pr_numbers: [],
    })),
    missing_deliverables: [...milestone.deliverables],
    unmet_acceptance_criteria: [...(milestone.acceptance_criteria ?? [])],
    blockers_or_risks: ['No commits or pull requests detected on the target repository/branch.'],
    recommended_next_steps: [
      'Confirm the freelancer pushed commits to the expected repository and branch.',
      'Open a pull request linked to the milestone deliverables before requesting review.',
    ],
  };
}

export function formatMarkdownReport({ milestone, repository, analysis }) {
  const lines = [
    `# Milestone Verification Report: ${milestone.title}`,
    '',
    `- **Repository:** \`${repository.repo_full_name}\` (branch: \`${repository.branch || 'default'}\`)`,
    `- **Overall Status:** \`${analysis.overall_status}\` (${analysis.completion_percentage}% complete)`,
    `- **Confidence:** \`${analysis.confidence}\``,
    `- **GitHub Activity Analyzed:** ${repository.commits_analyzed} commit(s), ${repository.pull_requests_analyzed} PR(s) (${repository.merged_prs_count} merged, ${repository.open_prs_count} open)`,
    '',
    '## Executive Summary',
    analysis.executive_summary,
    '',
    '## Deliverable Verification',
  ];

  for (const item of analysis.deliverable_checks) {
    const refs = [
      ...item.cited_commit_shas.map((sha) => `\`${sha}\``),
      ...item.cited_pr_numbers.map((num) => `PR #${num}`),
    ];
    const evidenceStr = refs.length > 0 ? ` | Evidence: ${refs.join(', ')}` : ' | Evidence: none';
    lines.push(`- **[${item.status.toUpperCase()}]** ${item.deliverable}${evidenceStr}`);
    lines.push(`  - ${item.reasoning}`);
  }

  if (analysis.acceptance_criteria_checks.length > 0) {
    lines.push('', '## Acceptance Criteria');
    for (const crit of analysis.acceptance_criteria_checks) {
      const refs = [
        ...crit.cited_commit_shas.map((sha) => `\`${sha}\``),
        ...crit.cited_pr_numbers.map((num) => `PR #${num}`),
      ];
      const evidenceStr = refs.length > 0 ? ` | Evidence: ${refs.join(', ')}` : '';
      lines.push(`- **[${crit.status.toUpperCase()}]** ${crit.criterion}${evidenceStr}`);
      lines.push(`  - ${crit.reasoning}`);
    }
  }

  if (analysis.missing_deliverables.length > 0) {
    lines.push('', '## Missing Deliverables', ...analysis.missing_deliverables.map((d) => `- ${d}`));
  }
  if (analysis.unmet_acceptance_criteria.length > 0) {
    lines.push(
      '',
      '## Unmet Acceptance Criteria',
      ...analysis.unmet_acceptance_criteria.map((c) => `- ${c}`),
    );
  }
  if (analysis.blockers_or_risks.length > 0) {
    lines.push('', '## Blockers & Risks', ...analysis.blockers_or_risks.map((b) => `- ${b}`));
  }
  if (analysis.recommended_next_steps.length > 0) {
    lines.push(
      '',
      '## Recommended Next Steps',
      ...analysis.recommended_next_steps.map((step) => `- ${step}`),
    );
  }

  return lines.join('\n');
}

export function groundVerificationReport({
  analysis,
  milestone,
  repository,
  commits,
  pullRequests,
  projectId = null,
  contractId = null,
}) {
  const knownFiles = new Set([
    ...commits.flatMap((c) => c.files_changed ?? []).filter((f) => f.trim()),
    ...pullRequests.flatMap((pr) => pr.files_changed ?? []).filter((f) => f.trim()),
  ]);

  const deliverableMap = new Map(
    (analysis.deliverable_checks ?? []).map((d) => [d.deliverable.trim().toLowerCase(), d]),
  );

  const groundedDeliverables = milestone.deliverables.map((expected) => {
    const item = deliverableMap.get(expected.trim().toLowerCase());
    if (!item) {
      return {
        deliverable: expected,
        status: 'missing',
        reasoning: 'Not evidenced in the analyzed commits or pull requests.',
        cited_commit_shas: [],
        cited_pr_numbers: [],
        matched_files: [],
      };
    }

    const shas = resolveValidShas(item.cited_commit_shas, commits);
    const prs = resolveValidPrs(item.cited_pr_numbers, pullRequests);
    const files = resolveValidFiles(item.matched_files, knownFiles);

    let status = item.status;
    let reasoning = item.reasoning;
    if (status === 'verified' && shas.length === 0 && prs.length === 0) {
      status = 'needs_manual_review';
      reasoning = `${reasoning} (Downgraded to needs_manual_review: no valid commit SHA or PR number cited.)`;
    }

    return {
      deliverable: expected,
      status,
      reasoning,
      cited_commit_shas: shas,
      cited_pr_numbers: prs,
      matched_files: files,
    };
  });

  const criteriaMap = new Map(
    (analysis.acceptance_criteria_checks ?? []).map((c) => [c.criterion.trim().toLowerCase(), c]),
  );

  const groundedCriteria = (milestone.acceptance_criteria ?? []).map((expected) => {
    const item = criteriaMap.get(expected.trim().toLowerCase());
    if (!item) {
      return {
        criterion: expected,
        status: 'missing',
        reasoning: 'No commit or PR evidence mapped to this criterion.',
        cited_commit_shas: [],
        cited_pr_numbers: [],
      };
    }

    const shas = resolveValidShas(item.cited_commit_shas, commits);
    const prs = resolveValidPrs(item.cited_pr_numbers, pullRequests);
    let status = item.status;
    let reasoning = item.reasoning;
    if (status === 'verified' && shas.length === 0 && prs.length === 0) {
      status = 'needs_manual_review';
      reasoning = `${reasoning} (Downgraded to needs_manual_review: no valid commit SHA or PR number cited.)`;
    }

    return {
      criterion: expected,
      status,
      reasoning,
      cited_commit_shas: shas,
      cited_pr_numbers: prs,
    };
  });

  const missingDeliverables = groundedDeliverables
    .filter((d) => d.status === 'missing')
    .map((d) => d.deliverable);

  const unmetCriteria = groundedCriteria
    .filter((c) => UNMET_STATUSES.has(c.status))
    .map((c) => c.criterion);

  const allDeliverablesVerified = groundedDeliverables.every((d) => d.status === 'verified');
  const allCriteriaVerified = groundedCriteria.every((c) => c.status === 'verified');
  const hasUnmetItems =
    missingDeliverables.length > 0 ||
    unmetCriteria.length > 0 ||
    groundedDeliverables.some((d) => d.status === 'partial');

  let completionPct = Math.max(0, Math.min(100, Math.trunc(analysis.completion_percentage)));
  let overallStatus = analysis.overall_status;

  if (commits.length === 0 && pullRequests.length === 0) {
    overallStatus = 'not_started';
    completionPct = 0;
  } else if (allDeliverablesVerified && allCriteriaVerified) {
    overallStatus = 'verified';
    completionPct = 100;
  } else if (overallStatus === 'verified') {
    overallStatus = hasUnmetItems ? 'in_progress' : 'ready_for_review';
    completionPct = Math.min(completionPct, 95);
  }

  const groundedAnalysis = {
    overall_status: overallStatus,
    completion_percentage: completionPct,
    confidence: analysis.confidence,
    executive_summary: analysis.executive_summary,
    deliverable_checks: groundedDeliverables,
    acceptance_criteria_checks: groundedCriteria,
    missing_deliverables: missingDeliverables,
    unmet_acceptance_criteria: unmetCriteria,
    blockers_or_risks: analysis.blockers_or_risks ?? [],
    recommended_next_steps: analysis.recommended_next_steps ?? [],
  };

  const markdownReport = formatMarkdownReport({
    milestone,
    repository,
    analysis: groundedAnalysis,
  });

  return MilestoneVerificationReportSchema.parse({
    ...groundedAnalysis,
    project_id: projectId,
    contract_id: contractId,
    milestone,
    repository,
    markdown_report: markdownReport,
  });
}
