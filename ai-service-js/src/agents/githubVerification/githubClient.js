import { BadRequestError, UpstreamError } from '../../core/errors.js';

const GITHUB_URL_RE =
  /^(?:https?:\/\/github\.com\/)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/;

export function parseRepoIdentifier({ repoUrl = null, repoOwner = null, repoName = null }) {
  if (repoOwner && repoName) {
    return {
      owner: repoOwner.trim(),
      repo: repoName.trim().replace(/\.git$/i, ''),
    };
  }
  if (repoUrl) {
    const match = GITHUB_URL_RE.exec(repoUrl.trim());
    if (match) {
      return { owner: match[1], repo: match[2] };
    }
  }
  throw new BadRequestError(
    "Provide a valid GitHub repository via 'repo_url' (e.g. https://github.com/owner/repo) or both 'repo_owner' and 'repo_name'.",
  );
}

async function runWithConcurrency(items, limit, fn) {
  const results = [];
  let index = 0;

  async function worker() {
    while (index < items.length) {
      const current = index++;
      results[current] = await fn(items[current]);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

/**
 * Lightweight GitHub REST API v3 client using Node's built-in fetch.
 */
export class GitHubClient {
  constructor({ defaultToken = '', baseUrl = 'https://api.github.com', fetchImpl = fetch } = {}) {
    this.defaultToken = defaultToken.trim();
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.fetchImpl = fetchImpl;
  }

  _buildHeaders(tokenOverride = null) {
    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'VerifiedLog-AI-Service-JS',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const token = (tokenOverride || this.defaultToken).trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }

  async _getJson(path, params = {}, tokenOverride = null) {
    const url = new URL(`${this.baseUrl}${path}`);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }

    let res;
    try {
      res = await this.fetchImpl(url.toString(), {
        headers: this._buildHeaders(tokenOverride),
        signal: AbortSignal.timeout(20000),
      });
    } catch (err) {
      throw new UpstreamError(`Network error contacting GitHub API: ${err.message}`);
    }

    if (res.status === 404) {
      throw new UpstreamError(
        'GitHub repository or branch was not found (for private repositories, supply a GITHUB_TOKEN).',
      );
    }

    const bodyText = await res.text().catch(() => '');
    let parsed = null;
    try {
      parsed = bodyText ? JSON.parse(bodyText) : null;
    } catch {
      parsed = null;
    }

    if (res.status === 401 || res.status === 403 || res.status === 429) {
      const msg = parsed?.message || bodyText;
      throw new UpstreamError(`GitHub API access denied or rate-limited (${res.status}): ${msg}`);
    }
    if (!res.ok) {
      throw new UpstreamError(`GitHub API returned ${res.status}: ${bodyText.slice(0, 300)}`);
    }
    return parsed;
  }

  async fetchCommits({
    owner,
    repo,
    branch = null,
    since = null,
    until = null,
    maxCommits = 30,
    fetchFiles = true,
    tokenOverride = null,
  }) {
    const rawCommits = await this._getJson(
      `/repos/${owner}/${repo}/commits`,
      {
        per_page: Math.min(maxCommits, 100),
        sha: branch,
        since,
        until,
      },
      tokenOverride,
    );

    if (!Array.isArray(rawCommits)) return [];

    const commits = rawCommits.slice(0, maxCommits).map((item) => {
      const commitObj = item.commit ?? {};
      const authorObj = commitObj.author ?? {};
      return {
        sha: item.sha ?? '',
        message: (commitObj.message ?? '').trim(),
        author: item.author?.login || authorObj.name || 'unknown',
        committed_at: authorObj.date ?? null,
        url: item.html_url ?? null,
        files_changed: [],
        additions: null,
        deletions: null,
      };
    });

    if (fetchFiles && commits.length > 0) {
      await runWithConcurrency(commits.slice(0, 15), 5, async (commit) => {
        try {
          const detail = await this._getJson(
            `/repos/${owner}/${repo}/commits/${commit.sha}`,
            {},
            tokenOverride,
          );
          if (!detail || typeof detail !== 'object') return;
          commit.files_changed = (detail.files ?? [])
            .filter((f) => f && f.filename)
            .map((f) => f.filename);
          commit.additions = detail.stats?.additions ?? null;
          commit.deletions = detail.stats?.deletions ?? null;
        } catch (err) {
          console.warn(`[GitHubClient] Skipping file enrichment for ${commit.sha.slice(0, 7)}: ${err.message}`);
        }
      });
    }

    return commits;
  }

  async fetchPullRequests({
    owner,
    repo,
    maxPullRequests = 20,
    fetchFiles = true,
    tokenOverride = null,
  }) {
    const rawPrs = await this._getJson(
      `/repos/${owner}/${repo}/pulls`,
      {
        state: 'all',
        sort: 'updated',
        direction: 'desc',
        per_page: Math.min(maxPullRequests, 50),
      },
      tokenOverride,
    );

    if (!Array.isArray(rawPrs)) return [];

    const prs = rawPrs.slice(0, maxPullRequests).map((item) => ({
      number: Number(item.number),
      title: (item.title ?? '').trim(),
      body: (item.body ?? '').trim().slice(0, 1200),
      state: item.state === 'closed' ? 'closed' : 'open',
      merged: Boolean(item.merged_at),
      author: item.user?.login || 'unknown',
      created_at: item.created_at ?? null,
      merged_at: item.merged_at ?? null,
      url: item.html_url ?? null,
      labels: (item.labels ?? []).filter((l) => l && l.name).map((l) => l.name),
      files_changed: [],
    }));

    if (fetchFiles && prs.length > 0) {
      await runWithConcurrency(prs.slice(0, 10), 5, async (pr) => {
        try {
          const rawFiles = await this._getJson(
            `/repos/${owner}/${repo}/pulls/${pr.number}/files`,
            { per_page: 50 },
            tokenOverride,
          );
          if (!Array.isArray(rawFiles)) return;
          pr.files_changed = rawFiles.filter((f) => f && f.filename).map((f) => f.filename);
        } catch (err) {
          console.warn(`[GitHubClient] Skipping file enrichment for PR #${pr.number}: ${err.message}`);
        }
      });
    }

    return prs;
  }
}
