import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { GitHubVerificationAgent } from '../src/agents/githubVerification/agent.js';
import { GitHubClient, parseRepoIdentifier } from '../src/agents/githubVerification/githubClient.js';
import { VerificationAnalysisPayloadSchema } from '../src/agents/githubVerification/schemas.js';
import { groundVerificationReport } from '../src/agents/githubVerification/validators.js';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/core/config.js';
import { zodToGeminiSchema } from '../src/llm/base.js';
import { MemorySessionRepository } from '../src/storage/memoryStore.js';

async function startTestServer(app) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  return {
    baseUrl: `http://127.0.0.1:${addr.port}/api/v1`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('Gemini schema conversion for VerificationAnalysisPayload has no additionalProperties', () => {
  const schemaText = JSON.stringify(zodToGeminiSchema(VerificationAnalysisPayloadSchema));
  assert.equal(schemaText.includes('additionalProperties'), false);
});

test('parseRepoIdentifier supports GitHub URLs, owner/repo, and rejects invalid inputs', () => {
  assert.deepEqual(parseRepoIdentifier({ repoUrl: 'https://github.com/octocat/hello-world.git/' }), {
    owner: 'octocat',
    repo: 'hello-world',
  });
  assert.deepEqual(parseRepoIdentifier({ repoUrl: 'octocat/hello-world' }), {
    owner: 'octocat',
    repo: 'hello-world',
  });
  assert.throws(() => parseRepoIdentifier({ repoUrl: 'not-valid' }), /Valid GitHub repository/i);
});

test('GitHubClient parses commits, PRs, changed files, and handles 404 errors', async () => {
  const mockFetch = async (urlStr) => {
    const pathname = new URL(urlStr).pathname;
    if (pathname === '/repos/acme/app/commits') {
      return new Response(
        JSON.stringify([
          {
            sha: 'abc1234567890',
            html_url: 'https://github.com/acme/app/commit/abc1234',
            author: { login: 'alice' },
            commit: {
              message: 'Implement JWT auth routes',
              author: { name: 'Alice', date: '2026-12-10T10:00:00Z' },
            },
          },
        ]),
        { status: 200 },
      );
    }
    if (pathname === '/repos/acme/app/commits/abc1234567890') {
      return new Response(
        JSON.stringify({
          files: [{ filename: 'src/routes/auth.js' }],
          stats: { additions: 42, deletions: 3 },
        }),
        { status: 200 },
      );
    }
    if (pathname === '/repos/acme/app/pulls') {
      return new Response(
        JSON.stringify([
          {
            number: 12,
            title: 'Add auth middleware & tests',
            body: 'Implements login and signup endpoints.',
            state: 'closed',
            merged_at: '2026-12-10T12:00:00Z',
            created_at: '2026-12-10T11:00:00Z',
            html_url: 'https://github.com/acme/app/pull/12',
            user: { login: 'alice' },
            labels: [{ name: 'backend' }],
          },
        ]),
        { status: 200 },
      );
    }
    if (pathname === '/repos/acme/app/pulls/12/files') {
      return new Response(JSON.stringify([{ filename: 'src/middleware/auth.js' }]), { status: 200 });
    }
    if (pathname === '/repos/acme/missing/commits') {
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    }
    return new Response('Not handled', { status: 500 });
  };

  const gh = new GitHubClient({ fetchImpl: mockFetch });
  const commits = await gh.fetchCommits({ owner: 'acme', repo: 'app', fetchFiles: true });
  const prs = await gh.fetchPullRequests({ owner: 'acme', repo: 'app', fetchFiles: true });

  assert.equal(commits.length, 1);
  assert.equal(commits[0].sha, 'abc1234567890');
  assert.deepEqual(commits[0].files_changed, ['src/routes/auth.js']);
  assert.equal(commits[0].additions, 42);

  assert.equal(prs.length, 1);
  assert.equal(prs[0].number, 12);
  assert.equal(prs[0].merged, true);
  assert.deepEqual(prs[0].files_changed, ['src/middleware/auth.js']);

  await assert.rejects(() => gh.fetchCommits({ owner: 'acme', repo: 'missing' }), /not found/i);
});

test('groundVerificationReport strips fake SHAs, PR numbers, files, and downgrades unsupported claims', () => {
  const commits = [
    {
      sha: '111aaaa222bbbb',
      message: 'Add login endpoint',
      author: 'dev1',
      files_changed: ['src/auth.js'],
    },
  ];
  const pullRequests = [
    {
      number: 7,
      title: 'Auth PR',
      state: 'closed',
      merged: true,
      files_changed: ['tests/auth.test.js'],
    },
  ];
  const milestone = {
    title: 'Milestone 1: Authentication',
    deliverables: ['Login API', 'Password Reset UI'],
    acceptance_criteria: ['Auth endpoints covered by automated tests'],
  };
  const repository = {
    repo_full_name: 'acme/app',
    branch: 'main',
    source_mode: 'snapshot',
    commits_analyzed: 1,
    pull_requests_analyzed: 1,
    merged_prs_count: 1,
    open_prs_count: 0,
  };

  const hallucinated = {
    overall_status: 'verified',
    completion_percentage: 100,
    confidence: 'high',
    executive_summary: 'Looks done.',
    deliverable_checks: [
      {
        deliverable: 'Login API',
        status: 'verified',
        reasoning: 'Implemented in commit & PR.',
        cited_commit_shas: ['111aaaa', 'deadbeef999'],
        cited_pr_numbers: [7, 999],
        matched_files: ['src/auth.js', 'src/fake.js'],
      },
      {
        deliverable: 'Password Reset UI',
        status: 'verified',
        reasoning: 'Hallucinated evidence.',
        cited_commit_shas: ['bad0000'],
        cited_pr_numbers: [404],
        matched_files: ['src/nonexistent.tsx'],
      },
    ],
    acceptance_criteria_checks: [
      {
        criterion: 'Auth endpoints covered by automated tests',
        status: 'verified',
        reasoning: 'Tests added in PR #7.',
        cited_commit_shas: [],
        cited_pr_numbers: [7],
      },
    ],
  };

  const report = groundVerificationReport({
    analysis: hallucinated,
    milestone,
    repository,
    commits,
    pullRequests,
  });

  assert.deepEqual(report.deliverable_checks[0].cited_commit_shas, ['111aaaa']);
  assert.deepEqual(report.deliverable_checks[0].cited_pr_numbers, [7]);
  assert.deepEqual(report.deliverable_checks[0].matched_files, ['src/auth.js']);

  assert.equal(report.deliverable_checks[1].status, 'needs_manual_review');
  assert.deepEqual(report.deliverable_checks[1].cited_commit_shas, []);
  assert.equal(report.overall_status, 'ready_for_review');
  assert.ok(report.completion_percentage <= 95);
});

test('zero activity short-circuits cleanly without calling LLM', async () => {
  let llmCalls = 0;
  const agent = new GitHubVerificationAgent({
    llmClient: {
      async generateStructured() {
        llmCalls += 1;
        throw new Error('Should not be called');
      },
    },
    githubClient: {
      fetchCommits: async () => [],
      fetchPullRequests: async () => [],
    },
    repository: new MemorySessionRepository(),
  });

  const report = await agent.verifyMilestone({
    repo_url: 'https://github.com/acme/empty-repo',
    milestone: {
      title: 'Milestone 1',
      deliverables: ['Database schema', 'Auth API'],
      acceptance_criteria: ['Migrations run cleanly'],
    },
  });

  assert.equal(llmCalls, 0);
  assert.equal(report.overall_status, 'not_started');
  assert.equal(report.completion_percentage, 0);
  assert.deepEqual(report.missing_deliverables, ['Database schema', 'Auth API']);
});

test('verification API endpoints work end-to-end and handle 400/404', async () => {
  const llm = {
    async generateStructured({ responseSchema }) {
      return responseSchema.parse({
        overall_status: 'in_progress',
        completion_percentage: 55,
        confidence: 'high',
        executive_summary: 'Backend API merged; Admin dashboard UI missing.',
        deliverable_checks: [
          {
            deliverable: 'REST API endpoints',
            status: 'verified',
            reasoning: 'Merged in PR #3.',
            cited_commit_shas: ['a1b2c3d'],
            cited_pr_numbers: [3],
            matched_files: ['src/routes.js'],
          },
          {
            deliverable: 'Admin dashboard UI',
            status: 'missing',
            reasoning: 'No frontend files touch dashboard UI.',
          },
        ],
        acceptance_criteria_checks: [
          {
            criterion: 'API passes automated tests',
            status: 'verified',
            reasoning: 'Tests merged in PR #3.',
            cited_pr_numbers: [3],
          },
        ],
        recommended_next_steps: ['Implement Admin dashboard UI and open a PR.'],
      });
    },
  };

  const app = createApp({
    config: loadConfig({ storageBackend: 'memory', geminiApiKey: 'test-key' }),
    llmClient: llm,
    githubClient: { fetchCommits: async () => [], fetchPullRequests: async () => [] },
    repository: new MemorySessionRepository(),
  });
  const srv = await startTestServer(app);

  try {
    const res = await fetch(`${srv.baseUrl}/verification/milestones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        repo_url: 'https://github.com/acme/verifiedlog',
        branch: 'main',
        commits: [
          {
            sha: 'a1b2c3d4e5f6',
            message: 'Implement REST API routes',
            author: 'dev1',
            files_changed: ['src/routes.js'],
          },
        ],
        pull_requests: [
          {
            number: 3,
            title: 'Add REST API + tests',
            state: 'closed',
            merged: true,
            files_changed: ['src/routes.js', 'tests/routes.test.js'],
          },
        ],
        milestone: {
          title: 'Milestone 2: Core Backend & Admin UI',
          deliverables: ['REST API endpoints', 'Admin dashboard UI'],
          acceptance_criteria: ['API passes automated tests'],
        },
      }),
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.overall_status, 'in_progress');
    assert.deepEqual(body.missing_deliverables, ['Admin dashboard UI']);
    assert.ok(body.markdown_report.includes('Milestone Verification Report'));

    const getRes = await fetch(`${srv.baseUrl}/verification/reports/${body.report_id}`);
    assert.equal(getRes.status, 200);

    const notFoundRes = await fetch(`${srv.baseUrl}/verification/reports/ver_missing`);
    assert.equal(notFoundRes.status, 404);

    const badRepoRes = await fetch(`${srv.baseUrl}/verification/milestones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        repo_url: 'invalid-repo',
        milestone: { title: 'M1', deliverables: ['API'] },
      }),
    });
    assert.equal(badRepoRes.status, 400);
  } finally {
    await srv.close();
  }
});
