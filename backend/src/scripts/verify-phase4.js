import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

async function runPhase4Verification() {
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
  const clientEmail = `p4-client-${suffix}@verifiedlog.test`;
  const freelancerEmail = `p4-freelancer-${suffix}@verifiedlog.test`;

  let clientId = null;
  let freelancerId = null;

  async function registerUser(fullName, email, role) {
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, email, password: 'StrongPassword123!' }),
    });
    assert.equal(regRes.status, 201);
    const { token, user } = await regRes.json();

    const roleRes = await fetch(`${baseUrl}/auth/role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ role }),
    });
    assert.equal(roleRes.status, 200);
    return { token, userId: user.id };
  }

  try {
    const client = await registerUser('Phase4 Client', clientEmail, 'CLIENT');
    const freelancer = await registerUser('Phase4 Freelancer', freelancerEmail, 'FREELANCER');
    clientId = client.userId;
    freelancerId = freelancer.userId;

    await prisma.clientProfile.upsert({
      where: { userId: clientId },
      create: {
        userId: clientId,
        clientType: 'STARTUP',
        companyName: 'Phase4 Labs',
        country: 'USA',
        preferredBudgetRange: '$4,000 - $6,000',
        isCompleted: true,
      },
      update: {
        clientType: 'STARTUP',
        companyName: 'Phase4 Labs',
        country: 'USA',
        preferredBudgetRange: '$4,000 - $6,000',
        isCompleted: true,
      },
    });

    const freelancerProfile = await prisma.freelancerProfile.upsert({
      where: { userId: freelancerId },
      create: {
        userId: freelancerId,
        headline: 'Full-Stack TypeScript Engineer',
        skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL'],
        hourlyRateMin: 55,
        hourlyRateMax: 80,
        currency: 'USD',
        weeklyHours: 35,
        isCompleted: true,
      },
      update: {
        headline: 'Full-Stack TypeScript Engineer',
        skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL'],
        hourlyRateMin: 55,
        hourlyRateMax: 80,
        currency: 'USD',
        weeklyHours: 35,
        isCompleted: true,
      },
    });

    const ideaSession = await prisma.ideaSession.create({
      data: {
        clientUserId: clientId,
        title: 'AI Contract Verification Portal',
        rawIdea: 'Build a milestone-based freelance collaboration portal with automated contract checks.',
        budgetHint: '$4,800',
        timelineHint: '5 weeks',
        status: 'APPROVED',
        approvedAt: new Date(),
        approvedBrief: {
          projectTitle: 'AI Contract Verification Portal',
          summary: 'A web portal for managing scoped freelance milestones and contracts.',
          platforms: ['website'],
          coreFeatures: ['Auth & roles', 'Milestone tracker', 'Contract e-sign'],
          clientTargetBudget: '$4,800',
          estimatedBudgetRange: '$4,500 - $6,500',
          estimatedTimeline: '5 weeks',
          suggestedMilestones: [
            {
              title: 'Milestone 1: Architecture & Auth',
              deliverables: ['DB schema', 'Auth flows'],
              acceptanceCriteria: ['Auth tests pass'],
              estimatedDuration: '1 - 2 weeks',
            },
            {
              title: 'Milestone 2: Contracts Engine',
              deliverables: ['Drafting API', 'Signing UI'],
              acceptanceCriteria: ['E-sign flow works'],
              estimatedDuration: '2 - 3 weeks',
            },
            {
              title: 'Milestone 3: QA & Launch',
              deliverables: ['E2E suite', 'Production deploy'],
              acceptanceCriteria: ['Zero critical bugs'],
              estimatedDuration: '1 week',
            },
          ],
        },
      },
    });

    const match = await prisma.freelancerMatch.create({
      data: {
        ideaSessionId: ideaSession.id,
        freelancerProfileId: freelancerProfile.id,
        freelancerUserId: freelancerId,
        matchScore: 92,
        skillScore: 95,
        rateFitScore: 90,
        availabilityScore: 90,
        matchedSkills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL'],
        missingSkills: [],
        explanation: 'Strong full-stack match.',
        fitHighlights: ['Direct TypeScript & React match'],
        rateFitSummary: 'Within target budget',
        availabilitySummary: '35 hrs/wk available',
        status: 'ACCEPTED',
      },
    });

    const conversation = await prisma.conversation.create({
      data: {
        ideaSessionId: ideaSession.id,
        freelancerMatchId: match.id,
        clientUserId: clientId,
        freelancerUserId: freelancerId,
      },
    });

    // 1. Eligible matches
    const eligibleRes = await fetch(`${baseUrl}/contracts/eligible-matches`, {
      headers: { Authorization: `Bearer ${client.token}` },
    });
    assert.equal(eligibleRes.status, 200);
    const eligibleJson = await eligibleRes.json();
    assert.ok(eligibleJson.matches.some((m) => m.matchId === match.id));

    // 2. Generate AI Contract
    const genRes = await fetch(`${baseUrl}/contracts/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({
        matchId: match.id,
        customInstructions: 'Target $4,800 across 3 milestones with 2 revision rounds',
      }),
    });
    assert.equal(genRes.status, 201);
    const genJson = await genRes.json();
    const contract = genJson.contract;
    assert.equal(contract.status, 'DRAFT');
    assert.equal(contract.conversationId, conversation.id);
    assert.ok(contract.milestones.length >= 2);
    const sumInit = contract.milestones.reduce((s, m) => s + m.amount, 0);
    assert.equal(sumInit, contract.totalAmount);

    // 3. Freelancer cannot view DRAFT before sent
    const draftBlockedRes = await fetch(`${baseUrl}/contracts/${contract.id}`, {
      headers: { Authorization: `Bearer ${freelancer.token}` },
    });
    assert.equal(draftBlockedRes.status, 403);

    // 4. Client AI message revises budget & keeps milestones balanced
    const aiReviseRes = await fetch(`${baseUrl}/contracts/${contract.id}/ai-message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({ message: 'Change total budget to $5,200 and add 3 revision rounds' }),
    });
    assert.equal(aiReviseRes.status, 200);
    const aiReviseJson = await aiReviseRes.json();
    assert.equal(aiReviseJson.updatedContractFields, true);
    assert.equal(aiReviseJson.contract.totalAmount, 5200);
    const sumRevised = aiReviseJson.contract.milestones.reduce((s, m) => s + m.amount, 0);
    assert.equal(sumRevised, 5200);

    // 5. Client sends contract to freelancer
    const sendRes = await fetch(`${baseUrl}/contracts/${contract.id}/send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${client.token}` },
    });
    assert.equal(sendRes.status, 200);
    const sendJson = await sendRes.json();
    assert.equal(sendJson.contract.status, 'SENT_FOR_REVIEW');

    // 6. Freelancer AI review (read-only) + request changes
    const flAiRes = await fetch(`${baseUrl}/contracts/${contract.id}/ai-message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freelancer.token}`,
      },
      body: JSON.stringify({ message: 'Check revision and termination fairness' }),
    });
    assert.equal(flAiRes.status, 200);
    const flAiJson = await flAiRes.json();
    assert.equal(flAiJson.updatedContractFields, false);

    const reqChangesRes = await fetch(`${baseUrl}/contracts/${contract.id}/request-changes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freelancer.token}`,
      },
      body: JSON.stringify({ note: 'Please include a 14-day post-launch warranty clause.' }),
    });
    assert.equal(reqChangesRes.status, 200);
    const reqChangesJson = await reqChangesRes.json();
    assert.equal(reqChangesJson.contract.status, 'CHANGES_REQUESTED');

    // 7. Client signs & sends, then Freelancer signs -> SIGNED_ACTIVE
    const clientSignRes = await fetch(`${baseUrl}/contracts/${contract.id}/sign`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({ signatureName: 'Phase4 Client' }),
    });
    assert.equal(clientSignRes.status, 200);
    const clientSignJson = await clientSignRes.json();
    assert.equal(clientSignJson.contract.status, 'SENT_FOR_REVIEW');
    assert.ok(clientSignJson.contract.clientSignedAt);

    const flSignRes = await fetch(`${baseUrl}/contracts/${contract.id}/sign`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freelancer.token}`,
      },
      body: JSON.stringify({ signatureName: 'Phase4 Freelancer' }),
    });
    assert.equal(flSignRes.status, 200);
    const flSignJson = await flSignRes.json();
    assert.equal(flSignJson.contract.status, 'SIGNED_ACTIVE');
    assert.ok(flSignJson.contract.freelancerSignedAt);

    console.log('Phase 4 AI Contracts verification passed cleanly!');
  } finally {
    if (clientId || freelancerId) {
      await prisma.user.deleteMany({
        where: {
          id: { in: [clientId, freelancerId].filter(Boolean) },
        },
      });
    }
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
  }
}

runPhase4Verification().catch((err) => {
  console.error(err);
  process.exit(1);
});
