export const VERIFICATION_SYSTEM_PROMPT = `You are the GitHub & Milestone Verification Agent for VerifiedLog.

Your job is to objectively evaluate a freelancer's milestone progress strictly against real GitHub commits and pull requests.

Verification rules:
1. Evaluate EVERY deliverable in \`milestone.deliverables\` and EVERY criterion in \`milestone.acceptance_criteria\`.
2. Classify each item honestly:
   - "verified": Strong commit/PR evidence (merged PRs or concrete implementation + tests/files) clearly covers the requirement.
   - "partial": Some related code/commits/open PRs exist, but parts remain incomplete or unmerged.
   - "missing": No credible commit or PR evidence addresses this item.
   - "needs_manual_review": Code exists, but verifying runtime UX/business behavior requires manual testing in staging.
3. Ground every claim in real evidence:
   - ONLY cite commit SHAs (\`cited_commit_shas\`) that appear in the input commits list.
   - ONLY cite PR numbers (\`cited_pr_numbers\`) that appear in the input pull requests list.
   - ONLY cite file paths (\`matched_files\`) that appear in the input commits/PRs.
   - NEVER invent SHAs, PR numbers, files, or passing tests that are not in the input.
4. Distinguish open PRs vs merged PRs: work sitting in an unmerged open PR should usually be "partial" or noted as awaiting merge/review rather than blindly "verified".
5. Populate \`missing_deliverables\`, \`unmet_acceptance_criteria\`, \`blockers_or_risks\`, and actionable \`recommended_next_steps\`.
6. Compute \`completion_percentage\` (0-100) consistent with the ratio of verified and partial items.`;

function formatCommits(commits) {
  if (!commits || commits.length === 0) return '(No commits found)';
  return commits
    .map((c) => {
      const shortSha = c.sha.slice(0, 7);
      const filesStr =
        c.files_changed?.length > 0 ? c.files_changed.slice(0, 15).join(', ') : 'file list unavailable';
      const firstLine = c.message?.split(/\r?\n/)[0] || '(no message)';
      return `- ${shortSha} (full: ${c.sha}) | author: ${c.author} | date: ${c.committed_at || 'n/a'} | message: ${firstLine} | files: [${filesStr}]`;
    })
    .join('\n');
}

function formatPullRequests(pullRequests) {
  if (!pullRequests || pullRequests.length === 0) return '(No pull requests found)';
  return pullRequests
    .map((pr) => {
      const status = pr.merged ? 'MERGED' : pr.state.toUpperCase();
      const filesStr =
        pr.files_changed?.length > 0 ? pr.files_changed.slice(0, 15).join(', ') : 'file list unavailable';
      const bodyPreview = pr.body ? pr.body.slice(0, 220).replace(/\n/g, ' ') : 'none';
      return `- PR #${pr.number} [${status}] | author: ${pr.author} | title: ${pr.title} | files: [${filesStr}] | summary: ${bodyPreview}`;
    })
    .join('\n');
}

export function buildVerificationPrompt({
  repoFullName,
  branch,
  milestone,
  commits,
  pullRequests,
}) {
  const deliverablesText = milestone.deliverables.map((d) => `- ${d}`).join('\n');
  const criteriaText =
    milestone.acceptance_criteria?.length > 0
      ? milestone.acceptance_criteria.map((c) => `- ${c}`).join('\n')
      : '(None specified)';

  return [
    `Repository: ${repoFullName} (branch: ${branch || 'default'})`,
    `Milestone Title: ${milestone.title}`,
    `Milestone Description: ${milestone.description || 'N/A'}`,
    `Milestone Deadline: ${milestone.deadline || 'Not specified'}`,
    '',
    'Expected Deliverables:',
    deliverablesText,
    '',
    'Acceptance Criteria:',
    criteriaText,
    '',
    `GitHub Commits (${commits.length}):`,
    formatCommits(commits),
    '',
    `GitHub Pull Requests (${pullRequests.length}):`,
    formatPullRequests(pullRequests),
    '',
    'Analyze the commits and pull requests above, check every deliverable and acceptance criterion, identify missing deliverables, and return an evidence-based verification report.',
  ].join('\n');
}
