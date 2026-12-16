import { NotFoundError } from '../../core/errors.js';
import { parseRepoIdentifier } from './githubClient.js';
import { VERIFICATION_SYSTEM_PROMPT, buildVerificationPrompt } from './prompts.js';
import {
  MilestoneVerificationReportSchema,
  VerificationAnalysisPayloadSchema,
} from './schemas.js';
import { buildNoActivityAnalysis, groundVerificationReport } from './validators.js';

const AGENT_TYPE = 'github_verification';

export class GitHubVerificationAgent {
  constructor({ llmClient, githubClient, repository }) {
    this.llm = llmClient;
    this.github = githubClient;
    this.repo = repository;
  }

  async verifyMilestone(request) {
    const { repoFullName, commits, pullRequests, sourceMode } = await this._loadActivity(request);

    const mergedPrs = pullRequests.filter((pr) => pr.merged).length;
    const openPrs = pullRequests.filter((pr) => pr.state === 'open').length;

    const repoSummary = {
      repo_full_name: repoFullName,
      branch: request.branch ?? null,
      source_mode: sourceMode,
      commits_analyzed: commits.length,
      pull_requests_analyzed: pullRequests.length,
      merged_prs_count: mergedPrs,
      open_prs_count: openPrs,
    };

    const analysis =
      commits.length === 0 && pullRequests.length === 0
        ? buildNoActivityAnalysis(request.milestone)
        : await this.llm.generateStructured({
            systemPrompt: VERIFICATION_SYSTEM_PROMPT,
            userPrompt: buildVerificationPrompt({
              repoFullName,
              branch: request.branch,
              milestone: request.milestone,
              commits,
              pullRequests,
            }),
            responseSchema: VerificationAnalysisPayloadSchema,
          });

    const report = groundVerificationReport({
      analysis,
      milestone: request.milestone,
      repository: repoSummary,
      commits,
      pullRequests,
      projectId: request.project_id ?? null,
      contractId: request.contract_id ?? null,
    });

    this.repo.save(report.report_id, AGENT_TYPE, report);
    return report;
  }

  getReport(reportId) {
    const report = this.repo.get(reportId, MilestoneVerificationReportSchema);
    if (!report) {
      throw new NotFoundError(`Verification report '${reportId}' was not found.`);
    }
    return report;
  }

  async _loadActivity(request) {
    const hasCommitsSnapshot = request.commits !== null && request.commits !== undefined;
    const hasPrsSnapshot = request.pull_requests !== null && request.pull_requests !== undefined;

    if (hasCommitsSnapshot && hasPrsSnapshot) {
      return {
        repoFullName: this._resolveLabelOnly(request),
        commits: [...request.commits],
        pullRequests: [...request.pull_requests],
        sourceMode: 'snapshot',
      };
    }

    const { owner, repo } = parseRepoIdentifier({
      repoUrl: request.repo_url,
      repoOwner: request.repo_owner,
      repoName: request.repo_name,
    });
    const repoFullName = `${owner}/${repo}`;

    const commits = hasCommitsSnapshot
      ? [...request.commits]
      : await this.github.fetchCommits({
          owner,
          repo,
          branch: request.branch,
          since: request.since,
          until: request.until,
          maxCommits: request.max_commits,
          fetchFiles: request.fetch_commit_files,
          tokenOverride: request.github_token,
        });

    const pullRequests = hasPrsSnapshot
      ? [...request.pull_requests]
      : await this.github.fetchPullRequests({
          owner,
          repo,
          maxPullRequests: request.max_pull_requests,
          fetchFiles: request.fetch_commit_files,
          tokenOverride: request.github_token,
        });

    const sourceMode = hasCommitsSnapshot || hasPrsSnapshot ? 'hybrid' : 'github_api';
    return { repoFullName, commits, pullRequests, sourceMode };
  }

  _resolveLabelOnly(request) {
    if (request.repo_owner && request.repo_name) {
      return `${request.repo_owner.trim()}/${request.repo_name.trim()}`;
    }
    if (request.repo_url) {
      try {
        const { owner, repo } = parseRepoIdentifier({ repoUrl: request.repo_url });
        return `${owner}/${repo}`;
      } catch {
        return request.repo_url.trim();
      }
    }
    return 'snapshot/repository';
  }
}
