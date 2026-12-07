import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

async function runPhase2Verification() {
  await prisma.$connect();

  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral verification port');
  }
  const baseUrl = `http://127.0.0.1:${address.port}/api`;

  const suffix = Date.now();
  const clientEmail1 = `p2-client1-${suffix}@verifiedlog.test`;
  const clientEmail2 = `p2-client2-${suffix}@verifiedlog.test`;
  const freelancerEmail = `p2-freelancer-${suffix}@verifiedlog.test`;

  async function registerAndSelectRole(fullName, email, role) {
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, email, password: 'StrongPassword123!' }),
    });
    assert.equal(regRes.status, 201);
    const { token } = await regRes.json();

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

  async function postMessage(token, sessionId, content) {
    const res = await fetch(`${baseUrl}/ideas/${sessionId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ content }),
    });
    assert.equal(res.status, 201);
    return res.json();
  }

  try {
    const client1Token = await registerAndSelectRole('Phase2 Client One', clientEmail1, 'CLIENT');
    const client2Token = await registerAndSelectRole('Phase2 Client Two', clientEmail2, 'CLIENT');
    const freelancerToken = await registerAndSelectRole(
      'Phase2 Freelancer',
      freelancerEmail,
      'FREELANCER',
    );

    const freelancerDenied = await fetch(`${baseUrl}/ideas`, {
      headers: { Authorization: `Bearer ${freelancerToken}` },
    });
    assert.equal(freelancerDenied.status, 403);

    const badIdeaRes = await fetch(`${baseUrl}/ideas`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client1Token}`,
      },
      body: JSON.stringify({ rawIdea: 'too short' }),
    });
    assert.equal(badIdeaRes.status, 400);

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
    const created = await createRes.json();
    const sessionId = created.session.id;

    assert.equal(created.session.projectMemory.domain, 'ecommerce');
    assert.deepEqual(created.session.projectMemory.platforms, ['website']);
    assert.equal(created.session.lastQuestionKey, 'purchaseFlow');
    assert.equal(created.session.messages[1].responseType, 'NEXT_QUESTION');
    assert.equal(created.session.messages[1].questionKey, 'purchaseFlow');

    const turn2 = await postMessage(client1Token, sessionId, 'They should purchase directly.');
    assert.ok(turn2.session.projectMemory.confirmedFacts.purchaseFlow);
    assert.equal(turn2.session.lastQuestionKey, 'paymentMethods');
    assert.equal(turn2.session.messages.at(-1)?.responseType, 'NEXT_QUESTION');

    const turn3 = await postMessage(client1Token, sessionId, 'UPI and cards.');
    assert.equal(turn3.session.projectMemory.confirmedFacts.paymentMethods, 'UPI, Cards');
    assert.ok(turn3.session.projectMemory.confirmedFacts.purchaseFlow);
    assert.equal(turn3.session.lastQuestionKey, 'catalogScope');

    const turn4 = await postMessage(client1Token, sessionId, 'Also add a mobile app.');
    assert.deepEqual(turn4.session.projectMemory.platforms, ['website', 'mobile_app']);
    assert.ok(turn4.session.projectMemory.confirmedFacts.purchaseFlow);
    assert.equal(turn4.session.projectMemory.confirmedFacts.paymentMethods, 'UPI, Cards');
    assert.equal(turn4.session.lastQuestionKey, 'mobilePlatforms');
    assert.ok(turn4.session.projectMemory.scopeAdditions.length >= 1);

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

    // Suggestion-only turn must NOT add the prompt text or unapproved suggested features
    const featuresBeforeSuggest = [...budgetRevisionTurn.session.structuredBrief.coreFeatures];
    const reqsBeforeSuggest = [
      ...(budgetRevisionTurn.session.projectMemory.additionalRequirements ?? []),
    ];
    const suggestTurn = await postMessage(client1Token, sessionId, 'suggest some features');
    assert.deepEqual(suggestTurn.session.structuredBrief.coreFeatures, featuresBeforeSuggest);
    assert.deepEqual(
      suggestTurn.session.projectMemory.additionalRequirements ?? [],
      reqsBeforeSuggest,
    );
    assert.ok(
      !suggestTurn.session.structuredBrief.coreFeatures.some((f) =>
        f.toLowerCase().includes('suggest some features'),
      ),
    );

    // Arbitrary conversational text must NOT be inserted into Core Features
    const conversationalTurn = await postMessage(
      client1Token,
      sessionId,
      'hello, looks nice so far',
    );
    assert.deepEqual(conversationalTurn.session.structuredBrief.coreFeatures, featuresBeforeSuggest);

    // Questions or remarks containing feature keywords must NOT be added into Core Features
    const questionWithKeywordTurn = await postMessage(
      client1Token,
      sessionId,
      'How do notifications and OTP receipts work?',
    );
    assert.deepEqual(
      questionWithKeywordTurn.session.structuredBrief.coreFeatures,
      featuresBeforeSuggest,
    );

    const remarkWithNeedTurn = await postMessage(
      client1Token,
      sessionId,
      'I need to check with my team before finalizing.',
    );
    assert.deepEqual(
      remarkWithNeedTurn.session.structuredBrief.coreFeatures,
      featuresBeforeSuggest,
    );

    const otherPlatformsSuggestTurn = await postMessage(
      client1Token,
      sessionId,
      'i want other features as well which are provided on other platforms.',
    );
    assert.deepEqual(
      otherPlatformsSuggestTurn.session.structuredBrief.coreFeatures,
      featuresBeforeSuggest,
    );

    const addSomeFeaturesTurn = await postMessage(
      client1Token,
      sessionId,
      'add some features',
    );
    assert.deepEqual(
      addSomeFeaturesTurn.session.structuredBrief.coreFeatures,
      featuresBeforeSuggest,
    );

    const adjustEstimateTurn = await postMessage(
      client1Token,
      sessionId,
      'Adjust the timeline or budget estimate.',
    );
    assert.deepEqual(
      adjustEstimateTurn.session.structuredBrief.coreFeatures,
      featuresBeforeSuggest,
    );

    // Explicit permission to add a feature DOES add it
    const approvedAddTurn = await postMessage(
      client1Token,
      sessionId,
      'Add: Discount coupons & promo code engine',
    );
    assert.ok(
      approvedAddTurn.session.structuredBrief.coreFeatures.some((f) =>
        f.toLowerCase().includes('discount coupons'),
      ),
    );

    // Off-scope brief export request must NOT be added as a feature or offered back as a quick reply
    const featuresBeforeOffScope = [...approvedAddTurn.session.structuredBrief.coreFeatures];
    const offScopeTurn = await postMessage(client1Token, sessionId, 'Export brief PDF');
    assert.deepEqual(offScopeTurn.session.structuredBrief.coreFeatures, featuresBeforeOffScope);
    const lastSuggested = offScopeTurn.session.messages.at(-1)?.suggestedQuestions ?? [];
    assert.ok(
      !lastSuggested.some((q) => /\b(export|download)\b.*\b(brief|pdf)\b/i.test(q)),
    );

    // Explicit idea refinement must NOT add the request text or unapproved features
    const refineTurn = await postMessage(client1Token, sessionId, 'refine my idea');
    assert.deepEqual(refineTurn.session.structuredBrief.coreFeatures, featuresBeforeOffScope);
    assert.ok(
      !refineTurn.session.structuredBrief.coreFeatures.some((f) =>
        f.toLowerCase().includes('refine my idea'),
      ),
    );
    assert.ok(
      !/confirmed scope:|they should purchase|i want to build/i.test(
        refineTurn.session.structuredBrief.summary,
      ),
    );
    assert.ok(
      !/confirmed scope:|they should purchase|i want to build/i.test(
        refineTurn.session.structuredBrief.problemStatement,
      ),
    );

    const approveRes = await fetch(`${baseUrl}/ideas/${sessionId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${client1Token}` },
    });
    assert.equal(approveRes.status, 200);
    const approvedBody = await approveRes.json();
    assert.equal(approvedBody.session.status, 'APPROVED');
    assert.ok(approvedBody.session.approvedAt);

    // Continuous learning assertions: intelligenceScore & turnCount grew across interactions
    const initialIq = created.session.projectMemory.learningState?.intelligenceScore ?? 0;
    const finalIq = budgetRevisionTurn.session.projectMemory.learningState?.intelligenceScore ?? 0;
    assert.ok(initialIq > 0);
    assert.ok(finalIq > initialIq);
    assert.ok((budgetRevisionTurn.session.projectMemory.learningState?.turnCount ?? 0) >= 10);

    // Cross-session learning: client's second project session automatically learns from past session
    const secondCreateRes = await fetch(`${baseUrl}/ideas`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client1Token}`,
      },
      body: JSON.stringify({
        title: 'Second Storefront',
        category: 'E-Commerce',
        rawIdea: 'I want to build another online shoe shopping website for my brand.',
      }),
    });
    assert.equal(secondCreateRes.status, 201);
    const secondCreated = await secondCreateRes.json();
    assert.ok((secondCreated.session.projectMemory.learningState?.pastSessionsLearned ?? 0) >= 1);
    await fetch(`${baseUrl}/ideas/${secondCreated.session.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${client1Token}` },
    });

    const crossClientRes = await fetch(`${baseUrl}/ideas/${sessionId}`, {
      headers: { Authorization: `Bearer ${client2Token}` },
    });
    assert.equal(crossClientRes.status, 403);

    const dashRes = await fetch(`${baseUrl}/dashboard/client`, {
      headers: { Authorization: `Bearer ${client1Token}` },
    });
    assert.equal(dashRes.status, 200);
    const dashBody = await dashRes.json();
    const actions = dashBody.recentActivity.map((a) => a.action);
    assert.ok(actions.includes('IDEA_BRIEF_APPROVED'));
    assert.ok(actions.includes('IDEA_MESSAGE_EXCHANGED'));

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
