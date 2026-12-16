import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

async function runPhase6Verification() {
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
  const clientEmail = `p6-client-${suffix}@verifiedlog.test`;
  const freelancerEmail = `p6-freelancer-${suffix}@verifiedlog.test`;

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
    const client = await registerUser('Escrow Client', clientEmail, 'CLIENT');
    const freelancer = await registerUser('Escrow Freelancer', freelancerEmail, 'FREELANCER');
    clientId = client.userId;
    freelancerId = freelancer.userId;

    await prisma.clientProfile.upsert({
      where: { userId: clientId },
      create: {
        userId: clientId,
        clientType: 'STARTUP',
        companyName: 'Escrow QA Corp',
        isCompleted: true,
      },
      update: {
        companyName: 'Escrow QA Corp',
        isCompleted: true,
      },
    });

    const freelancerProfile = await prisma.freelancerProfile.upsert({
      where: { userId: freelancerId },
      create: {
        userId: freelancerId,
        headline: 'Principal Verification Engineer',
        skills: ['TypeScript', 'Node.js', 'PostgreSQL'],
        hourlyRateMin: 60,
        hourlyRateMax: 90,
        currency: 'USD',
        weeklyHours: 40,
        isCompleted: true,
      },
      update: {
        headline: 'Principal Verification Engineer',
        isCompleted: true,
      },
    });

    const ideaSession = await prisma.ideaSession.create({
      data: {
        clientUserId: clientId,
        title: 'Escrow & Reputation Suite',
        rawIdea: 'Build milestone escrow funding and verified completion ratings.',
        status: 'APPROVED',
      },
    });

    const match = await prisma.freelancerMatch.create({
      data: {
        ideaSessionId: ideaSession.id,
        freelancerProfileId: freelancerProfile.id,
        freelancerUserId: freelancerId,
        matchScore: 95,
        skillScore: 96,
        rateFitScore: 92,
        availabilityScore: 95,
        matchedSkills: ['TypeScript', 'Node.js', 'PostgreSQL'],
        explanation: 'Strong backend systems match.',
        rateFitSummary: 'Within range.',
        availabilitySummary: '40 hrs/wk.',
        status: 'ACCEPTED',
      },
    });

    const contract = await prisma.contract.create({
      data: {
        contractCode: `VLC-P6-${String(suffix).slice(-6)}`,
        ideaSessionId: ideaSession.id,
        freelancerMatchId: match.id,
        clientUserId: clientId,
        freelancerUserId: freelancerId,
        title: 'Escrow & Reviews Delivery Contract',
        summary: 'Two milestone escrow delivery.',
        scopeOfWork: 'Implement ledger transactions and project rating engine.',
        deliverables: ['Ledger API', 'Reviews UI'],
        totalAmount: 4000,
        currency: 'USD',
        paymentStructure: 'Milestone Escrow',
        estimatedTimeline: '3 weeks',
        revisionPolicy: '2 revisions',
        ipOwnershipClause: 'IP transfers upon payout.',
        confidentialityClause: 'Standard NDA.',
        terminationClause: '14 days notice.',
        status: 'DRAFT',
        milestones: {
          create: [
            {
              orderIndex: 1,
              title: 'Milestone 1: Escrow Deposit & Ledger API',
              description: 'Build escrow funding endpoints and ledger summary.',
              deliverables: ['Ledger routes'],
              acceptanceCriteria: ['Escrow funding validates contract state and creates held transaction'],
              amount: 1600,
              estimatedDuration: '1 week',
              status: 'PENDING',
            },
            {
              orderIndex: 2,
              title: 'Milestone 2: Review System & Reputation',
              description: 'Build verified reviews and rating aggregation.',
              deliverables: ['Reviews API'],
              acceptanceCriteria: ['Rating average updates cleanly after completed project review'],
              amount: 2400,
              estimatedDuration: '2 weeks',
              status: 'PENDING',
            },
          ],
        },
      },
      include: { milestones: { orderBy: { orderIndex: 'asc' } } },
    });

    const [m1, m2] = contract.milestones;

    // 1. Funding on DRAFT must return 400 and Freelancer ledger must hide DRAFT contracts
    const draftFund = await fetch(`${baseUrl}/financials/contracts/${contract.id}/fund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${client.token}` },
    });
    assert.equal(draftFund.status, 400);

    const draftLedger = await fetch(`${baseUrl}/financials/ledger`, {
      headers: { Authorization: `Bearer ${freelancer.token}` },
    });
    assert.equal(draftLedger.status, 200);
    const draftLedgerJson = await draftLedger.json();
    assert.equal(draftLedgerJson.contracts.length, 0);

    // Move to SIGNED_ACTIVE
    await prisma.contract.update({
      where: { id: contract.id },
      data: {
        status: 'SIGNED_ACTIVE',
        sentAt: new Date(),
        clientSignedAt: new Date(),
        freelancerSignedAt: new Date(),
        clientSignatureName: 'Escrow Client',
        freelancerSignatureName: 'Escrow Freelancer',
      },
    });

    // 2. Freelancer cannot fund escrow (403)
    const flFund = await fetch(`${baseUrl}/financials/contracts/${contract.id}/fund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${freelancer.token}` },
    });
    assert.equal(flFund.status, 403);

    // 3. Client funds escrow cleanly
    const fundRes = await fetch(`${baseUrl}/financials/contracts/${contract.id}/fund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${client.token}` },
    });
    assert.equal(fundRes.status, 201);
    const fundJson = await fundRes.json();
    assert.equal(fundJson.escrowFundedAmount, 4000);
    assert.equal(fundJson.transaction.type, 'CONTRACT_FUNDED');
    assert.equal(fundJson.transaction.status, 'HELD');

    // Duplicate fund -> 409
    const dupFund = await fetch(`${baseUrl}/financials/contracts/${contract.id}/fund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${client.token}` },
    });
    assert.equal(dupFund.status, 409);

    // 4. Ledger shows $4,000 held, $0 released
    const ledgerBefore = await fetch(`${baseUrl}/financials/ledger`, {
      headers: { Authorization: `Bearer ${client.token}` },
    });
    assert.equal(ledgerBefore.status, 200);
    const ledgerBeforeJson = await ledgerBefore.json();
    assert.equal(ledgerBeforeJson.summary.escrowFundedTotal, 4000);
    assert.equal(ledgerBeforeJson.summary.escrowHeldTotal, 4000);
    assert.equal(ledgerBeforeJson.summary.escrowReleasedTotal, 0);

    // 5. Reviews blocked before COMPLETED (400)
    const earlyReview = await fetch(`${baseUrl}/reviews`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({
        contractId: contract.id,
        rating: 5,
        communicationRating: 5,
        qualityRating: 5,
        timelinessRating: 5,
        comment: 'Premature review before project completion should fail.',
      }),
    });
    assert.equal(earlyReview.status, 400);

    // 6. Submit & Approve Milestone 1 -> $1,600 released automatically
    const subM1 = await fetch(`${baseUrl}/milestones/${m1.id}/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freelancer.token}`,
      },
      body: JSON.stringify({
        summary: 'Implemented escrow funding validation and held transaction ledger routes.',
        deliverableLinks: ['https://github.com/verifylog/demo/pull/201'],
        evidenceNotes: 'All escrow integration tests passed.',
      }),
    });
    assert.equal(subM1.status, 201);

    const appM1 = await fetch(`${baseUrl}/milestones/${m1.id}/review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({ action: 'APPROVE', note: 'Clean ledger deposit behavior.' }),
    });
    assert.equal(appM1.status, 200);

    const ledgerMid = await fetch(`${baseUrl}/financials/ledger`, {
      headers: { Authorization: `Bearer ${freelancer.token}` },
    });
    const ledgerMidJson = await ledgerMid.json();
    assert.equal(ledgerMidJson.summary.escrowReleasedTotal, 1600);
    assert.equal(ledgerMidJson.summary.escrowHeldTotal, 2400);

    // 7. Submit & Approve Milestone 2 -> Contract COMPLETED, all $4,000 released
    const subM2 = await fetch(`${baseUrl}/milestones/${m2.id}/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freelancer.token}`,
      },
      body: JSON.stringify({
        summary: 'Implemented completed project rating average updates cleanly.',
        deliverableLinks: ['https://github.com/verifylog/demo/pull/202'],
        evidenceNotes: 'Aggregate profile metrics tested.',
      }),
    });
    assert.equal(subM2.status, 201);

    const appM2 = await fetch(`${baseUrl}/milestones/${m2.id}/review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({ action: 'APPROVE', note: 'Final milestone verified!' }),
    });
    assert.equal(appM2.status, 200);
    const appM2Json = await appM2.json();
    assert.equal(appM2Json.contractCompleted, true);

    const ledgerFinal = await fetch(`${baseUrl}/financials/ledger`, {
      headers: { Authorization: `Bearer ${freelancer.token}` },
    });
    const ledgerFinalJson = await ledgerFinal.json();
    assert.equal(ledgerFinalJson.summary.escrowReleasedTotal, 4000);
    assert.equal(ledgerFinalJson.summary.escrowHeldTotal, 0);
    assert.equal(ledgerFinalJson.transactions.length, 3);

    // 8. Client and Freelancer publish verified reviews
    const clientRevRes = await fetch(`${baseUrl}/reviews`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({
        contractId: contract.id,
        rating: 5,
        communicationRating: 5,
        qualityRating: 5,
        timelinessRating: 4,
        comment: 'Exceptional delivery with clear milestone proof logs and clean code.',
      }),
    });
    assert.equal(clientRevRes.status, 201);

    // Duplicate review -> 409
    const dupReview = await fetch(`${baseUrl}/reviews`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({
        contractId: contract.id,
        rating: 4,
        communicationRating: 4,
        qualityRating: 4,
        timelinessRating: 4,
        comment: 'Duplicate review attempt must be rejected.',
      }),
    });
    assert.equal(dupReview.status, 409);

    const flRevRes = await fetch(`${baseUrl}/reviews`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freelancer.token}`,
      },
      body: JSON.stringify({
        contractId: contract.id,
        rating: 5,
        communicationRating: 5,
        qualityRating: 5,
        timelinessRating: 5,
        comment: 'Fast milestone reviews and clear escrow communication throughout.',
      }),
    });
    assert.equal(flRevRes.status, 201);

    // 9. Verify freelancer aggregate stats updated
    const flStatsRes = await fetch(`${baseUrl}/reviews/freelancer/${freelancerId}`, {
      headers: { Authorization: `Bearer ${client.token}` },
    });
    assert.equal(flStatsRes.status, 200);
    const flStatsJson = await flStatsRes.json();
    assert.equal(flStatsJson.stats.averageRating, 5);
    assert.equal(flStatsJson.stats.reviewCount, 1);
    assert.equal(flStatsJson.stats.completedProjectsCount, 1);
    assert.equal(flStatsJson.reviews.length, 1);

    const pendingRes = await fetch(`${baseUrl}/reviews/pending`, {
      headers: { Authorization: `Bearer ${client.token}` },
    });
    assert.equal(pendingRes.status, 200);
    const pendingJson = await pendingRes.json();
    assert.equal(pendingJson.items.length, 1);
    assert.ok(pendingJson.items[0].myReview);
    assert.ok(pendingJson.items[0].counterpartyReview);

    console.log('Escrow Ledger & Verified Completion Reviews tests passed cleanly!');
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

runPhase6Verification().catch((err) => {
  console.error(err);
  process.exit(1);
});
