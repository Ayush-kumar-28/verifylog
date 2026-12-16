import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { ProjectUnderstandingAgent } from '../src/agents/projectUnderstanding/agent.js';
import {
  BriefDraftPayloadSchema,
  ContextAnalysisResultSchema,
  UnderstandingSessionSchema,
} from '../src/agents/projectUnderstanding/schemas.js';
import {
  enforceApprovalGate,
  enforceNoInventedBudgetOrTimeline,
  filterClarificationQuestions,
  sanitizeBudgetSuggestions,
} from '../src/agents/projectUnderstanding/validators.js';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/core/config.js';
import { zodToGeminiSchema } from '../src/llm/base.js';
import { MemorySessionRepository } from '../src/storage/memoryStore.js';
import { SQLiteSessionRepository } from '../src/storage/sqliteStore.js';

function makeFakeLlm({ onAnalysis, onBrief } = {}) {
  return {
    calls: [],
    async generateStructured({ systemPrompt, userPrompt, responseSchema }) {
      this.calls.push({ systemPrompt, userPrompt, responseSchema });
      if (responseSchema === ContextAnalysisResultSchema) {
        return responseSchema.parse(onAnalysis(userPrompt));
      }
      if (responseSchema === BriefDraftPayloadSchema) {
        return responseSchema.parse(onBrief(userPrompt));
      }
      throw new Error('Unexpected schema');
    },
  };
}

function defaultBriefPayload(overrides = {}) {
  return {
    title: 'Tutor Booking Platform',
    overview: 'Web platform for booking verified local tutors.',
    problem_statement: 'Parents struggle to find and schedule trustworthy local tutors.',
    platforms: ['website'],
    target_users: ['Parents', 'Tutors'],
    scope: {
      in_scope: ['Tutor search', 'Booking calendar', 'Payments'],
      out_of_scope: ['Native mobile apps in v1'],
    },
    features: [
      { name: 'Booking', description: 'Book available tutor slots', priority: 'must_have' },
    ],
    functional_requirements: ['Users can search tutors and book sessions.'],
    recommended_skills: ['React', 'Node.js', 'PostgreSQL'],
    deliverables: ['Responsive web app', 'Admin panel'],
    estimated_budget: {
      status: 'not_provided',
      currency: null,
      min_amount: null,
      max_amount: null,
      notes: 'Not specified by client.',
    },
    timeline: {
      status: 'not_provided',
      duration_weeks: null,
      target_launch_date: null,
      notes: 'Not specified by client.',
    },
    budget_suggestions: [],
    acceptance_criteria: ['Client can search and book a tutor end-to-end.'],
    ...overrides,
  };
}

async function startTestServer(app) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  return {
    baseUrl: `http://127.0.0.1:${addr.port}/api/v1`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('Gemini schema conversion for understanding schemas has no additionalProperties', () => {
  const ctxSchema = JSON.stringify(zodToGeminiSchema(ContextAnalysisResultSchema));
  const briefSchema = JSON.stringify(zodToGeminiSchema(BriefDraftPayloadSchema));
  assert.equal(ctxSchema.includes('additionalProperties'), false);
  assert.equal(briefSchema.includes('additionalProperties'), false);
});

test('validators strip hallucinated budget/timeline and preserve client-provided values', () => {
  const unprovidedContext = {
    dimension_statuses: {
      users: 'provided',
      features: 'provided',
      integrations: 'provided',
      budget: 'client_undecided',
      timeline: 'client_undecided',
      expected_outcomes: 'provided',
    },
    features_notes: ['Web app', 'Mobile app'],
    integrations_notes: ['Stripe'],
    budget: {
      provided_by_client: false,
      status: 'not_provided',
      currency: null,
      min_amount: null,
      max_amount: null,
      notes: 'Not specified by client yet.',
    },
    timeline: {
      provided_by_client: false,
      status: 'not_provided',
      duration_weeks: null,
      target_launch_date: null,
      notes: 'Not specified by client yet.',
    },
  };

  const hallucinatedBrief = defaultBriefPayload({
    platforms: ['website', 'mobile_app'],
    estimated_budget: {
      status: 'provided',
      currency: 'USD',
      min_amount: 5000,
      max_amount: 10000,
      notes: 'Invented estimate',
    },
    timeline: {
      status: 'provided',
      duration_weeks: 10,
      target_launch_date: '2026-12-01',
      notes: 'Invented timeline',
    },
  });

  let validated = enforceNoInventedBudgetOrTimeline(hallucinatedBrief, unprovidedContext);
  validated = sanitizeBudgetSuggestions(validated, unprovidedContext);

  assert.equal(validated.estimated_budget.status, 'not_provided');
  assert.equal(validated.estimated_budget.min_amount, null);
  assert.equal(validated.estimated_budget.max_amount, null);
  assert.equal(validated.timeline.duration_weeks, null);
  assert.equal(validated.budget_suggestions.length, 3);
  assert.equal(
    validated.budget_suggestions.some((t) => t.recommended),
    true,
  );
});

test('filterClarificationQuestions skips provided dimensions and deduplicates', () => {
  const context = {
    dimension_statuses: {
      users: 'provided',
      features: 'partial',
      integrations: 'missing',
      budget: 'client_undecided',
      timeline: 'missing',
      expected_outcomes: 'missing',
    },
  };
  const questions = [
    { dimension: 'users', question: 'Users?', why_it_matters: 'Skip', suggested_options: [] },
    { dimension: 'budget', question: 'Budget?', why_it_matters: 'Skip', suggested_options: [] },
    { dimension: 'features', question: 'Features 1?', why_it_matters: 'Keep', suggested_options: [] },
    { dimension: 'features', question: 'Features 2?', why_it_matters: 'Dup', suggested_options: [] },
    { dimension: 'integrations', question: 'Integrations?', why_it_matters: 'Keep', suggested_options: [] },
  ];

  const filtered = filterClarificationQuestions(questions, context, 4);
  assert.deepEqual(
    filtered.map((q) => q.dimension),
    ['features', 'integrations'],
  );
});

test('approval gate requires approved status and timestamp', () => {
  const gated = enforceApprovalGate({
    ...defaultBriefPayload(),
    status: 'approved',
    approved_at: null,
    ready_for_matching: true,
  });
  assert.equal(gated.status, 'awaiting_approval');
  assert.equal(gated.ready_for_matching, false);
});

test('SQLite repository persists understanding session and revisions reset approval', async () => {
  let step = 0;
  const llm = makeFakeLlm({
    onAnalysis: () => {
      step += 1;
      if (step === 1) {
        return {
          updated_context: {
            project_summary: 'Tutor app',
            dimension_statuses: {
              users: 'missing',
              features: 'partial',
              integrations: 'missing',
              budget: 'missing',
              timeline: 'missing',
              expected_outcomes: 'missing',
            },
          },
          ready_to_generate_brief: false,
          assistant_reply: 'Who are your target users?',
          clarification_questions: [
            {
              dimension: 'users',
              question: 'Who are your target users?',
              why_it_matters: 'Defines roles',
              suggested_options: ['Parents and tutors'],
            },
          ],
        };
      }
      return {
        updated_context: {
          project_summary: 'Tutor app for parents and tutors',
          dimension_statuses: {
            users: 'provided',
            features: 'provided',
            integrations: 'provided',
            budget: 'client_undecided',
            timeline: 'client_undecided',
            expected_outcomes: 'provided',
          },
        },
        ready_to_generate_brief: true,
        assistant_reply: 'Generating your brief.',
        clarification_questions: [],
      };
    },
    onBrief: () => defaultBriefPayload(),
  });

  const repo = new SQLiteSessionRepository(':memory:');
  const agent = new ProjectUnderstandingAgent({ llmClient: llm, repository: repo });

  const turn1 = await agent.startSession({ project_idea: 'Build a tutor booking platform.' });
  assert.equal(turn1.state, 'gathering');
  assert.equal(turn1.ready_for_matching, false);

  const turn2 = await agent.handleMessage(turn1.session_id, {
    message: 'Parents and tutors. Budget and timeline TBD.',
  });
  assert.equal(turn2.state, 'awaiting_approval');
  assert.equal(turn2.brief.version, 1);
  assert.equal(turn2.ready_for_matching, false);

  const approved = agent.approveBrief(turn1.session_id, { approved: true });
  assert.equal(approved.state, 'approved');
  assert.equal(approved.ready_for_matching, true);

  const reloaded = repo.get(turn1.session_id, UnderstandingSessionSchema);
  assert.equal(reloaded.state, 'approved');

  const revised = await agent.handleMessage(turn1.session_id, {
    message: 'Add in-app messaging.',
  });
  assert.equal(revised.state, 'awaiting_approval');
  assert.equal(revised.brief.version, 2);
  assert.equal(revised.ready_for_matching, false);
});

test('understanding API endpoints handle full workflow, 404, 409, and 503', async () => {
  let step = 0;
  const llm = makeFakeLlm({
    onAnalysis: () => {
      step += 1;
      return {
        updated_context: {
          project_summary: 'Tutor app',
          dimension_statuses: {
            users: step === 1 ? 'missing' : 'provided',
            features: 'provided',
            integrations: 'provided',
            budget: 'provided',
            timeline: 'provided',
            expected_outcomes: 'provided',
          },
          budget: {
            provided_by_client: step > 1,
            status: step > 1 ? 'provided' : 'not_provided',
            currency: step > 1 ? 'USD' : null,
            min_amount: step > 1 ? 3000 : null,
            max_amount: step > 1 ? 5000 : null,
            notes: step > 1 ? 'Client stated $3k-$5k' : 'Not specified',
          },
          timeline: {
            provided_by_client: step > 1,
            status: step > 1 ? 'provided' : 'not_provided',
            duration_weeks: step > 1 ? 8 : null,
            target_launch_date: null,
            notes: step > 1 ? '8 weeks' : 'Not specified',
          },
        },
        ready_to_generate_brief: step > 1,
        assistant_reply: step === 1 ? 'Who are your users?' : 'Ready.',
        clarification_questions:
          step === 1
            ? [
                {
                  dimension: 'users',
                  question: 'Who are your target users?',
                  why_it_matters: 'Defines roles',
                  suggested_options: ['Parents and tutors'],
                },
              ]
            : [],
      };
    },
    onBrief: () => defaultBriefPayload(),
  });

  const app = createApp({
    config: loadConfig({ storageBackend: 'memory', geminiApiKey: 'test-key' }),
    llmClient: llm,
    repository: new MemorySessionRepository(),
  });
  const srv = await startTestServer(app);

  try {
    const health = await fetch(`${srv.baseUrl}/health`);
    assert.equal(health.status, 200);

    const startRes = await fetch(`${srv.baseUrl}/understanding/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project_idea: 'Build a verified local tutor booking platform.' }),
    });
    assert.equal(startRes.status, 201);
    const startBody = await startRes.json();
    assert.equal(startBody.state, 'gathering');

    const prematureApprove = await fetch(
      `${srv.baseUrl}/understanding/sessions/${startBody.session_id}/approve`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approved: true }),
      },
    );
    assert.equal(prematureApprove.status, 409);

    const msgRes = await fetch(
      `${srv.baseUrl}/understanding/sessions/${startBody.session_id}/message`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Parents & tutors, $3000-$5000, 8 weeks.' }),
      },
    );
    assert.equal(msgRes.status, 200);
    const msgBody = await msgRes.json();
    assert.equal(msgBody.state, 'awaiting_approval');
    assert.equal(msgBody.brief.estimated_budget.min_amount, 3000);
    assert.equal(msgBody.brief.timeline.duration_weeks, 8);

    const blockedRes = await fetch(
      `${srv.baseUrl}/understanding/sessions/${startBody.session_id}/approved-brief`,
    );
    assert.equal(blockedRes.status, 409);

    const approveRes = await fetch(
      `${srv.baseUrl}/understanding/sessions/${startBody.session_id}/approve`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approved: true }),
      },
    );
    assert.equal(approveRes.status, 200);
    assert.equal((await approveRes.json()).ready_for_matching, true);

    const readyRes = await fetch(
      `${srv.baseUrl}/understanding/sessions/${startBody.session_id}/approved-brief`,
    );
    assert.equal(readyRes.status, 200);

    const notFoundRes = await fetch(`${srv.baseUrl}/understanding/sessions/sess_missing`);
    assert.equal(notFoundRes.status, 404);
  } finally {
    await srv.close();
  }

  // Verify missing API key returns 503 cleanly
  const unconfiguredApp = createApp({
    config: loadConfig({
      llmProvider: 'gemini',
      geminiApiKey: '',
      storageBackend: 'memory',
    }),
  });
  const unconfiguredSrv = await startTestServer(unconfiguredApp);
  try {
    const res = await fetch(`${unconfiguredSrv.baseUrl}/understanding/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project_idea: 'Build a milestone tracker app.' }),
    });
    assert.equal(res.status, 503);
  } finally {
    await unconfiguredSrv.close();
  }
});
