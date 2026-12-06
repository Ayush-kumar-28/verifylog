import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

interface SessionPayload {
  id: string;
  title: string;
  status: string;
  lastQuestionKey: string | null;
  approvedAt: string | null;
  projectMemory: {
    domain: string;
    platforms: string[];
    confirmedFacts: Record<string, string>;
    answeredKeys: string[];
    missingKeys: string[];
    scopeAdditions: string[];
  };
  messages: Array<{
    role: string;
    content: string;
    responseType: string | null;
    questionKey: string | null;
    suggestedQuestions: string[];
  }>;
  structuredBrief: {
    clarityScore: number;
    platforms: string[];
    suggestedMilestones: unknown[];
    coreFeatures: string[];
    recommendedSkills: string[];
  };
}

async function runPhase2Verification() {
  await prisma.$connect();

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral verification port');
  }
  const baseUrl = `http://127.0.0.1:${address.port}/api`;

  const suffix = Date.now();
  const clientEmail1 = `p2-client1-${suffix}@verifiedlog.test`;
  const clientEmail2 = `p2-client2-${suffix}@verifiedlog.test`;
  const freelancerEmail = `p2-freelancer-${suffix}@verifiedlog.test`;

  async function registerAndSelectRole(
    fullName: string,
    email: string,
    role: 'CLIENT' | 'FREELANCER',
  ): Promise<string> {
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, email, password: 'StrongPassword123!' }),
    });
    assert.equal(regRes.status, 201);
    const { token } = (await regRes.json()) as { token: string };

    const roleRes = await fetch(`${baseUrl}/auth/role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ role }),
    });
    assert.equal(roleRes.status, 200);
    return token;
  }

  async function postMessage(token: string, sessionId: string, content: string) {
    const res = await fetch(`${baseUrl}/ideas/${sessionId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ content }),
    });
    assert.equal(res.status, 201);
    return (await res.json()) as { session: SessionPayload };
  }

  try {
    const client1Token = await registerAndSelectRole('Phase2 Client One', clientEmail1, 'CLIENT');
    const client2Token = await registerAndSelectRole('Phase2 Client Two', clientEmail2, 'CLIENT');
    const freelancerToken = await registerAndSelectRole(
      'Phase2 Freelancer',
      freelancerEmail,
      'FREELANCER',
    );

    // 1. RBAC: Freelancers cannot access client idea explainer routes
    const freelancerDenied = await fetch(`${baseUrl}/ideas`, {
      headers: { Authorization: `Bearer ${freelancerToken}` },
    });
    assert.equal(freelancerDenied.status, 403);

    // 2. Validation check on short rawIdea
    const badIdeaRes = await fetch(`${baseUrl}/ideas`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client1Token}`,
      },
      body: JSON.stringify({ rawIdea: 'too short' }),
    });
    assert.equal(badIdeaRes.status, 400);

    // 3. Exact Example Turn 1: Clothing Store website -> expects NEXT_QUESTION on purchaseFlow
    const createRes = await fetch(`${baseUrl}/ideas`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client1Token}`,
      },
      body: JSON.stringify({
        title: 'UrbanThread Clothing Store',
        category: 'E-Commerce',
        rawIdea: 'I want to build an online shopping website for my clothing store.',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { session: SessionPayload };
    const sessionId = created.session.id;

    assert.equal(created.session.projectMemory.domain, 'ecommerce');
    assert.deepEqual(created.session.projectMemory.platforms, ['website']);
    assert.equal(created.session.lastQuestionKey, 'purchaseFlow');
    assert.equal(created.session.messages[1].responseType, 'NEXT_QUESTION');
    assert.equal(created.session.messages[1].questionKey, 'purchaseFlow');

    // 4. Turn 2: "They should purchase directly." -> saves purchaseFlow & asks paymentMethods
    const turn2 = await postMessage(client1Token, sessionId, 'They should purchase directly.');
    assert.ok(turn2.session.projectMemory.confirmedFacts.purchaseFlow);
    assert.equal(turn2.session.lastQuestionKey, 'paymentMethods');
    assert.equal(turn2.session.messages.at(-1)?.responseType, 'NEXT_QUESTION');

    // 5. Turn 3: "UPI and cards." -> saves paymentMethods & moves to catalogScope
    const turn3 = await postMessage(client1Token, sessionId, 'UPI and cards.');
    assert.equal(turn3.session.projectMemory.confirmedFacts.paymentMethods, 'UPI, Cards');
    assert.ok(turn3.session.projectMemory.confirmedFacts.purchaseFlow);
    assert.equal(turn3.session.lastQuestionKey, 'catalogScope');

    // 6. Turn 4: Additive scope expansion! Client adds a mobile app.
    // Must retain website + purchaseFlow + paymentMethods AND ask ONLY about mobilePlatforms!
    const turn4 = await postMessage(client1Token, sessionId, 'Also add a mobile app.');
    assert.deepEqual(turn4.session.projectMemory.platforms, ['website', 'mobile_app']);
    assert.ok(turn4.session.projectMemory.confirmedFacts.purchaseFlow);
    assert.equal(turn4.session.projectMemory.confirmedFacts.paymentMethods, 'UPI, Cards');
    assert.equal(turn4.session.lastQuestionKey, 'mobilePlatforms');
    assert.ok(turn4.session.projectMemory.scopeAdditions.length >= 1);

    // 7. Complete remaining slots to reach PROJECT_BRIEF
    const turn5 = await postMessage(
      client1Token,
      sessionId,
      'Both iOS and Android sharing the same backend and catalog.',
    );
    assert.ok(turn5.session.projectMemory.confirmedFacts.mobilePlatforms);
    assert.equal(turn5.session.lastQuestionKey, 'mobileFeatures');

    await postMessage(client1Token, sessionId, 'Push notifications for order updates.');
    await postMessage(client1Token, sessionId, 'Sizes, colors, inventory tracking, and admin panel.');
    await postMessage(client1Token, sessionId, '6 to 8 weeks.');

    // 7b. Regression check: when lastQuestionKey is 'budget' and user adds an extra feature
    // ("Okay, one more thing I want to add after online payment customer receive digital receipt"),
    // it must go into additionalRequirements + coreFeatures, NOT into budget!
    const extraFeatureTurn = await postMessage(
      client1Token,
      sessionId,
      'Okay, one more thing I want to add after online payment customer receive digital receipt.',
    );
    assert.equal(extraFeatureTurn.session.projectMemory.confirmedFacts.budget, undefined);
    assert.equal(extraFeatureTurn.session.lastQuestionKey, 'budget');
    assert.ok(
      extraFeatureTurn.session.structuredBrief.coreFeatures.some((f) =>
        f.toLowerCase().includes('digital receipt'),
      ),
    );

    const finalTurn = await postMessage(client1Token, sessionId, '$6,000 - $9,000');

    assert.equal(finalTurn.session.status, 'BRIEF_READY');
    assert.equal(finalTurn.session.messages.at(-1)?.responseType, 'PROJECT_BRIEF');
    assert.equal(finalTurn.session.lastQuestionKey, null);
    assert.deepEqual(finalTurn.session.structuredBrief.platforms, ['website', 'mobile_app']);
    assert.ok(finalTurn.session.structuredBrief.suggestedMilestones.length >= 4);

    // 7c. Post-finalization late-stage informal English feature addition (after budget & brief are finalized!)
    const lateFeatureTurn = await postMessage(
      client1Token,
      sessionId,
      'need whatsapp alert for order',
    );
    assert.equal(lateFeatureTurn.session.projectMemory.confirmedFacts.budget, '$6,000 - $9,000');
    assert.equal(lateFeatureTurn.session.projectMemory.confirmedFacts.timeline, '6 to 8 weeks');
    assert.ok(
      lateFeatureTurn.session.structuredBrief.coreFeatures.some((f) =>
        f.toLowerCase().includes('whatsapp alert'),
      ),
    );
    assert.equal(lateFeatureTurn.session.messages.at(-1)?.responseType, 'PROJECT_BRIEF');

    // 7d. Post-finalization explicit budget update keeps all features & platforms intact
    const budgetRevisionTurn = await postMessage(
      client1Token,
      sessionId,
      'change budget to $7,500',
    );
    assert.equal(budgetRevisionTurn.session.projectMemory.confirmedFacts.budget, '$7,500');
    assert.ok(
      budgetRevisionTurn.session.structuredBrief.coreFeatures.some((f) =>
        f.toLowerCase().includes('whatsapp alert'),
      ),
    );
    assert.deepEqual(budgetRevisionTurn.session.structuredBrief.platforms, ['website', 'mobile_app']);

    // 8. Approve Brief endpoint
    const approveRes = await fetch(`${baseUrl}/ideas/${sessionId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${client1Token}` },
    });
    assert.equal(approveRes.status, 200);
    const approvedBody = (await approveRes.json()) as { session: SessionPayload };
    assert.equal(approvedBody.session.status, 'APPROVED');
    assert.ok(approvedBody.session.approvedAt);

    // 9. Ownership check: client 2 cannot read or access client 1's idea
    const crossClientRes = await fetch(`${baseUrl}/ideas/${sessionId}`, {
      headers: { Authorization: `Bearer ${client2Token}` },
    });
    assert.equal(crossClientRes.status, 403);

    // 10. Audit logs verify orchestration + brief approval events
    const dashRes = await fetch(`${baseUrl}/dashboard/client`, {
      headers: { Authorization: `Bearer ${client1Token}` },
    });
    assert.equal(dashRes.status, 200);
    const dashBody = (await dashRes.json()) as {
      recentActivity: Array<{ action: string }>;
    };
    const actions = dashBody.recentActivity.map((a) => a.action);
    assert.ok(actions.includes('IDEA_BRIEF_APPROVED'));
    assert.ok(actions.includes('IDEA_MESSAGE_EXCHANGED'));

    // 11. Delete session
    const deleteRes = await fetch(`${baseUrl}/ideas/${sessionId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${client1Token}` },
    });
    assert.equal(deleteRes.status, 200);

    console.log('ALL PHASE 2 AI ORCHESTRATION & MEMORY CHECKS PASSED');
  } finally {
    await prisma.user.deleteMany({
      where: { email: { in: [clientEmail1, clientEmail2, freelancerEmail] } },
    });
    server.close();
    await prisma.$disconnect();
  }
}

runPhase2Verification().catch((err) => {
  console.error('PHASE 2 VERIFICATION FAILED:', err);
  process.exit(1);
});
