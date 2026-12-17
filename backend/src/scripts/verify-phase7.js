import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

async function runPhase7Verification() {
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
  const clientEmail = `p7-client-${suffix}@verifiedlog.test`;
  const freelancerEmail = `p7-freelancer-${suffix}@verifiedlog.test`;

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
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.phase, '7-disputes-cancellations-and-refunds');

    const client = await registerUser('Dispute Client', clientEmail, 'CLIENT');
    const freelancer = await registerUser('Dispute Freelancer', freelancerEmail, 'FREELANCER');
    clientId = client.userId;
    freelancerId = freelancer.userId;

    await prisma.clientProfile.upsert({
      where: { userId: clientId },
      create: {
        userId: clientId,
        clientType: 'STARTUP',
        companyName: 'Mediation Labs',
        isCompleted: true,
      },
      update: { companyName: 'Mediation Labs', isCompleted: true },
    });

    const freelancerProfile = await prisma.freelancerProfile.upsert({
      where: { userId: freelancerId },
      create: {
        userId: freelancerId,
        headline: 'Full-Stack Escrow Specialist',
        skills: ['TypeScript', 'Node.js', 'PostgreSQL'],
        hourlyRateMin: 55,
        hourlyRateMax: 85,
        currency: 'USD',
        weeklyHours: 40,
        isCompleted: true,
      },
      update: { headline: 'Full-Stack Escrow Specialist', isCompleted: true },
    });

    const idea1 = await prisma.ideaSession.create({
      data: {
        clientUserId: clientId,
        title: 'Pre-Payout Cancel Project',
        rawIdea: 'Project used to verify clean pre-payout contract cancellation.',
        status: 'APPROVED',
      },
    });
    const match1 = await prisma.freelancerMatch.create({
      data: {
        ideaSessionId: idea1.id,
        freelancerProfileId: freelancerProfile.id,
        freelancerUserId: freelancerId,
        matchScore: 91,
        skillScore: 90,
        rateFitScore: 92,
        availabilityScore: 90,
        matchedSkills: ['TypeScript'],
        explanation: 'Strong fit.',
        rateFitSummary: 'Aligned.',
        availabilitySummary: 'Available.',
        status: 'ACCEPTED',
      },
    });

    const cancelContract = await prisma.contract.create({
      data: {
        contractCode: `VLC-P7A-${String(suffix).slice(-5)}`,
        ideaSessionId: idea1.id,
        freelancerMatchId: match1.id,
        clientUserId: clientId,
        freelancerUserId: freelancerId,
        title: 'Cancelable Active Contract',
        summary: 'Single milestone pre-payout cancel check.',
        scopeOfWork: 'Initial setup.',
        deliverables: ['Architecture doc'],
        totalAmount: 1500,
        currency: 'USD',
        paymentStructure: 'Escrow',
        estimatedTimeline: '2 weeks',
        revisionPolicy: '2 revisions',
        ipOwnershipClause: 'Client IP on release',
        confidentialityClause: 'NDA',
        terminationClause: '7 days notice',
        status: 'SIGNED_ACTIVE',
        clientSignedAt: new Date(),
        freelancerSignedAt: new Date(),
        milestones: {
          create: [
            {
              orderIndex: 1,
              title: 'Architecture Spec',
              description: 'System blueprint.',
              deliverables: ['Spec PDF'],
              acceptanceCriteria: ['Covers DB schema and endpoints'],
              amount: 1500,
              estimatedDuration: '1 week',
              status: 'PENDING',
            },
          ],
        },
      },
    });

    // Fund escrow, then cleanly cancel pre-payout -> automatic refund
    const fund1Res = await fetch(`${baseUrl}/financials/contracts/${cancelContract.id}/fund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${client.token}` },
    });
    assert.equal(fund1Res.status, 201);

    const cancelRes = await fetch(`${baseUrl}/contracts/${cancelContract.id}/cancel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({ reason: 'Project roadmap shifted before kickoff.' }),
    });
    assert.equal(cancelRes.status, 200);
    const cancelJson = await cancelRes.json();
    assert.equal(cancelJson.contract.status, 'CANCELLED');
    assert.equal(cancelJson.refundAmount, 1500);
    assert.equal(cancelJson.contract.escrowRefundedAmount, 1500);

    // Contract 2: Dispute + Partial Split Settlement
    const idea2 = await prisma.ideaSession.create({
      data: {
        clientUserId: clientId,
        title: 'Disputed Split Project',
        rawIdea: 'Project used to verify dispute opening, milestone pause, and partial split.',
        status: 'APPROVED',
      },
    });
    const match2 = await prisma.freelancerMatch.create({
      data: {
        ideaSessionId: idea2.id,
        freelancerProfileId: freelancerProfile.id,
        freelancerUserId: freelancerId,
        matchScore: 94,
        skillScore: 95,
        rateFitScore: 92,
        availabilityScore: 94,
        matchedSkills: ['Node.js', 'PostgreSQL'],
        explanation: 'High fit.',
        rateFitSummary: 'Within target.',
        availabilitySummary: '40 hrs/wk.',
        status: 'ACCEPTED',
      },
    });

    const disputeContract = await prisma.contract.create({
      data: {
        contractCode: `VLC-P7B-${String(suffix).slice(-5)}`,
        ideaSessionId: idea2.id,
        freelancerMatchId: match2.id,
        clientUserId: clientId,
        freelancerUserId: freelancerId,
        title: 'Dispute Mediation Contract',
        summary: 'Test dispute pause and split.',
        scopeOfWork: 'Backend & frontend integration.',
        deliverables: ['API', 'Dashboard'],
        totalAmount: 2000,
        currency: 'USD',
        paymentStructure: 'Escrow',
        estimatedTimeline: '3 weeks',
        revisionPolicy: '2 revisions',
        ipOwnershipClause: 'IP on payment',
        confidentialityClause: 'NDA',
        terminationClause: 'Mediation first',
        status: 'SIGNED_ACTIVE',
        clientSignedAt: new Date(),
        freelancerSignedAt: new Date(),
        milestones: {
          create: [
            {
              orderIndex: 1,
              title: 'Core API Implementation',
              description: 'Deliver API routes.',
              deliverables: ['REST endpoints'],
              acceptanceCriteria: ['All routes covered'],
              amount: 2000,
              estimatedDuration: '2 weeks',
              status: 'PENDING',
            },
          ],
        },
      },
      include: { milestones: true },
    });

    const milestone1 = disputeContract.milestones[0];

    const fund2Res = await fetch(`${baseUrl}/financials/contracts/${disputeContract.id}/fund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${client.token}` },
    });
    assert.equal(fund2Res.status, 201);

    // Open dispute
    const openDisputeRes = await fetch(`${baseUrl}/disputes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({
        contractId: disputeContract.id,
        milestoneId: milestone1.id,
        reason: 'SCOPE_MISMATCH',
        title: 'Disagreement on deliverable API schema',
        description: 'Client and freelancer disagree on whether webhook endpoints are in scope.',
        evidenceNotes: 'Brief section 2.',
      }),
    });
    assert.equal(openDisputeRes.status, 201);
    const openedJson = await openDisputeRes.json();
    const disputeId = openedJson.dispute.id;
    assert.equal(openedJson.dispute.status, 'OPEN');
    assert.ok(openedJson.dispute.aiMediationSummary);

    // Milestone start must be blocked with 409 while dispute is open
    const blockedStartRes = await fetch(`${baseUrl}/milestones/${milestone1.id}/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${freelancer.token}` },
    });
    assert.equal(blockedStartRes.status, 409);

    // Propose PARTIAL_SPLIT by client ($1200 refund, $800 release)
    const proposeRes = await fetch(`${baseUrl}/disputes/${disputeId}/propose`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({
        outcome: 'PARTIAL_SPLIT',
        refundAmount: 1200,
        note: 'Split 60/40 for initial architecture work.',
      }),
    });
    assert.equal(proposeRes.status, 200);
    const proposedJson = await proposeRes.json();
    assert.equal(proposedJson.dispute.status, 'PROPOSAL_PENDING');
    assert.equal(proposedJson.dispute.proposedRefundAmount, 1200);
    assert.equal(proposedJson.dispute.proposedReleaseAmount, 800);

    // Proposer cannot accept own proposal -> 403
    const selfRespondRes = await fetch(`${baseUrl}/disputes/${disputeId}/respond`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({ decision: 'ACCEPT' }),
    });
    assert.equal(selfRespondRes.status, 403);

    // Freelancer accepts settlement -> contract cancelled, escrow refunded & split released
    const acceptRes = await fetch(`${baseUrl}/disputes/${disputeId}/respond`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freelancer.token}`,
      },
      body: JSON.stringify({ decision: 'ACCEPT', note: 'Agreed to 60/40 closeout.' }),
    });
    assert.equal(acceptRes.status, 200);
    const acceptedJson = await acceptRes.json();
    assert.equal(acceptedJson.dispute.status, 'RESOLVED_SPLIT');
    assert.equal(acceptedJson.dispute.remainingHeldEscrow, 0);

    // Verify financials ledger totals
    const ledgerRes = await fetch(`${baseUrl}/financials/ledger`, {
      headers: { Authorization: `Bearer ${client.token}` },
    });
    assert.equal(ledgerRes.status, 200);
    const ledgerJson = await ledgerRes.json();
    assert.equal(ledgerJson.summary.escrowFundedTotal, 3500);
    assert.equal(ledgerJson.summary.escrowRefundedTotal, 2700);
    assert.equal(ledgerJson.summary.escrowReleasedTotal, 800);
    assert.equal(ledgerJson.summary.escrowHeldTotal, 0);

    console.log('Disputes, Contract Cancellations & Escrow Refunds tests passed cleanly!');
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

runPhase7Verification().catch((err) => {
  console.error(err);
  process.exit(1);
});
