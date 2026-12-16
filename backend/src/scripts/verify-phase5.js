import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

async function runPhase5Verification() {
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
  const clientEmail = `p5-client-${suffix}@verifiedlog.test`;
  const freelancerEmail = `p5-freelancer-${suffix}@verifiedlog.test`;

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
    const client = await registerUser('Milestone Client', clientEmail, 'CLIENT');
    const freelancer = await registerUser('Milestone Freelancer', freelancerEmail, 'FREELANCER');
    clientId = client.userId;
    freelancerId = freelancer.userId;

    await prisma.clientProfile.upsert({
      where: { userId: clientId },
      create: {
        userId: clientId,
        clientType: 'STARTUP',
        companyName: 'VerifyLog QA Labs',
        country: 'USA',
        preferredBudgetRange: '$3,000 - $5,000',
        isCompleted: true,
      },
      update: {
        clientType: 'STARTUP',
        companyName: 'VerifyLog QA Labs',
        country: 'USA',
        preferredBudgetRange: '$3,000 - $5,000',
        isCompleted: true,
      },
    });

    const freelancerProfile = await prisma.freelancerProfile.upsert({
      where: { userId: freelancerId },
      create: {
        userId: freelancerId,
        headline: 'Full-Stack React & Node Engineer',
        skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL'],
        hourlyRateMin: 50,
        hourlyRateMax: 80,
        currency: 'USD',
        weeklyHours: 35,
        isCompleted: true,
      },
      update: {
        headline: 'Full-Stack React & Node Engineer',
        skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL'],
        hourlyRateMin: 50,
        hourlyRateMax: 80,
        currency: 'USD',
        weeklyHours: 35,
        isCompleted: true,
      },
    });

    const ideaSession = await prisma.ideaSession.create({
      data: {
        clientUserId: clientId,
        title: 'Milestone Execution Tracker',
        rawIdea: 'Build an interactive dashboard with API authentication and automated PDF exports.',
        status: 'APPROVED',
      },
    });

    const match = await prisma.freelancerMatch.create({
      data: {
        ideaSessionId: ideaSession.id,
        freelancerProfileId: freelancerProfile.id,
        freelancerUserId: freelancerId,
        matchScore: 91,
        skillScore: 94,
        rateFitScore: 88,
        availabilityScore: 90,
        matchedSkills: ['TypeScript', 'React', 'Node.js'],
        explanation: 'Strong full-stack verification alignment.',
        rateFitSummary: 'Fits target milestone budget.',
        availabilitySummary: '35 hrs/wk available.',
        status: 'ACCEPTED',
      },
    });

    const contract = await prisma.contract.create({
      data: {
        contractCode: `VLC-P5-${String(suffix).slice(-6)}`,
        ideaSessionId: ideaSession.id,
        freelancerMatchId: match.id,
        clientUserId: clientId,
        freelancerUserId: freelancerId,
        title: 'Milestone Verification Agreement',
        summary: 'Two-milestone delivery with automated verification.',
        scopeOfWork: 'Implement core backend API and responsive frontend workspace.',
        deliverables: ['Backend REST API', 'Frontend UI'],
        totalAmount: 3000,
        currency: 'USD',
        paymentStructure: 'Milestone Escrow',
        estimatedTimeline: '4 weeks',
        revisionPolicy: '2 revisions per milestone',
        ipOwnershipClause: 'IP transfers on milestone approval.',
        confidentialityClause: 'Standard NDA applies.',
        terminationClause: '14-day written notice.',
        status: 'DRAFT',
        milestones: {
          create: [
            {
              orderIndex: 1,
              title: 'Milestone 1: Core API & Auth Endpoints',
              description: 'Deliver authenticated REST API endpoints and schema migrations.',
              deliverables: ['REST API routes', 'PostgreSQL migration'],
              acceptanceCriteria: [
                'All authenticated API routes enforce JWT verification',
                'Database schema migration passes cleanly',
              ],
              amount: 1500,
              estimatedDuration: '2 weeks',
              status: 'PENDING',
            },
            {
              orderIndex: 2,
              title: 'Milestone 2: Frontend Dashboard & E2E Tests',
              description: 'Deliver React UI dashboard and end-to-end verification tests.',
              deliverables: ['React Dashboard UI', 'E2E test suite'],
              acceptanceCriteria: [
                'Responsive React dashboard renders live API metrics',
                'End-to-end test script passes cleanly',
              ],
              amount: 1500,
              estimatedDuration: '2 weeks',
              status: 'PENDING',
            },
          ],
        },
      },
      include: {
        milestones: { orderBy: { orderIndex: 'asc' } },
      },
    });

    const [m1, m2] = contract.milestones;
    assert.ok(m1 && m2);

    // Freelancer must be blocked with 403 while contract is still DRAFT
    const earlyStart = await fetch(`${baseUrl}/milestones/${m1.id}/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${freelancer.token}` },
    });
    assert.equal(earlyStart.status, 403);

    // Move to SENT_FOR_REVIEW (still not dual-signed) -> start blocked with 400
    await prisma.contract.update({
      where: { id: contract.id },
      data: { status: 'SENT_FOR_REVIEW', sentAt: new Date() },
    });
    const reviewStart = await fetch(`${baseUrl}/milestones/${m1.id}/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${freelancer.token}` },
    });
    assert.equal(reviewStart.status, 400);

    // Move contract to SIGNED_ACTIVE cleanly
    await prisma.contract.update({
      where: { id: contract.id },
      data: {
        status: 'SIGNED_ACTIVE',
        sentAt: new Date(),
        clientSignedAt: new Date(),
        freelancerSignedAt: new Date(),
        clientSignatureName: 'Milestone Client',
        freelancerSignatureName: 'Milestone Freelancer',
      },
    });

    // Client cannot start a milestone (role check)
    const clientStartAttempt = await fetch(`${baseUrl}/milestones/${m1.id}/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${client.token}` },
    });
    assert.equal(clientStartAttempt.status, 403);

    // Freelancer lists milestones
    const listRes = await fetch(`${baseUrl}/milestones?contractId=${contract.id}`, {
      headers: { Authorization: `Bearer ${freelancer.token}` },
    });
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.equal(listJson.milestones.length, 2);
    assert.equal(listJson.summary.pendingCount, 2);

    // Freelancer starts M1
    const startRes = await fetch(`${baseUrl}/milestones/${m1.id}/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${freelancer.token}` },
    });
    assert.equal(startRes.status, 200);
    const startJson = await startRes.json();
    assert.equal(startJson.milestone.status, 'IN_PROGRESS');

    // Freelancer logs incremental progress
    const logRes = await fetch(`${baseUrl}/milestones/${m1.id}/logs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freelancer.token}`,
      },
      body: JSON.stringify({
        summary: 'Implemented PostgreSQL schema migration and JWT auth middleware routes.',
        deliverableLinks: ['https://github.com/verifylog/demo/pull/101'],
        evidenceNotes: 'Schema validated via prisma validate and migrate deploy.',
      }),
    });
    assert.equal(logRes.status, 201);

    // AI Pre-Check returns structured checklist report
    const previewRes = await fetch(`${baseUrl}/milestones/${m1.id}/verify-preview`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freelancer.token}`,
      },
      body: JSON.stringify({
        summary:
          'Completed all authenticated API routes with JWT verification and PostgreSQL database schema migration passes cleanly.',
        deliverableLinks: ['https://github.com/verifylog/demo/pull/101'],
        evidenceNotes: 'All integration checks passed with 200/401 assertions.',
      }),
    });
    assert.equal(previewRes.status, 200);
    const previewJson = await previewRes.json();
    assert.equal(typeof previewJson.verification.score, 'number');
    assert.ok(['PASS', 'NEEDS_REVISION', 'INCOMPLETE'].includes(previewJson.verification.verdict));
    assert.ok(previewJson.verification.checklist.length >= 2);

    // Submit M1 for client verification
    const submitRes = await fetch(`${baseUrl}/milestones/${m1.id}/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freelancer.token}`,
      },
      body: JSON.stringify({
        summary:
          'Completed authenticated REST API routes enforcing JWT verification and PostgreSQL schema migration.',
        deliverableLinks: ['https://github.com/verifylog/demo/pull/101'],
        evidenceNotes: 'Verified JWT enforcement and database schema migration.',
      }),
    });
    assert.equal(submitRes.status, 201);
    const submitJson = await submitRes.json();
    assert.equal(submitJson.milestone.status, 'SUBMITTED');
    assert.equal(typeof submitJson.milestone.latestAiScore, 'number');

    // Duplicate submit while SUBMITTED must fail 409
    const dupSubmitRes = await fetch(`${baseUrl}/milestones/${m1.id}/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freelancer.token}`,
      },
      body: JSON.stringify({
        summary: 'Duplicate submit should be rejected cleanly.',
      }),
    });
    assert.equal(dupSubmitRes.status, 409);

    // Client requests revision on M1
    const revRes = await fetch(`${baseUrl}/milestones/${m1.id}/review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({
        action: 'REQUEST_REVISION',
        note: 'Please attach staging endpoint link and migration log summary.',
      }),
    });
    assert.equal(revRes.status, 200);
    const revJson = await revRes.json();
    assert.equal(revJson.milestone.status, 'IN_PROGRESS');
    assert.ok(revJson.milestone.revisionNote.includes('staging endpoint'));

    // Freelancer resubmits M1
    const resubmitRes = await fetch(`${baseUrl}/milestones/${m1.id}/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freelancer.token}`,
      },
      body: JSON.stringify({
        summary:
          'Updated authenticated API routes with JWT verification, PostgreSQL schema migration, and live staging verification.',
        deliverableLinks: [
          'https://github.com/verifylog/demo/pull/101',
          'https://staging.verifylog.dev/health',
        ],
        evidenceNotes: 'Prisma migrate deploy + JWT 401/200 verification suite passed.',
      }),
    });
    assert.equal(resubmitRes.status, 201);

    // Client approves M1
    const approveM1 = await fetch(`${baseUrl}/milestones/${m1.id}/review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({
        action: 'APPROVE',
        note: 'Verified JWT protection and clean migration logs.',
      }),
    });
    assert.equal(approveM1.status, 200);
    const approveM1Json = await approveM1.json();
    assert.equal(approveM1Json.milestone.status, 'APPROVED');
    assert.equal(approveM1Json.contractCompleted, false);

    // Freelancer submits M2 and Client approves -> Contract becomes COMPLETED
    const submitM2 = await fetch(`${baseUrl}/milestones/${m2.id}/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freelancer.token}`,
      },
      body: JSON.stringify({
        summary:
          'Delivered responsive React dashboard UI rendering live API metrics and passing end-to-end test suite.',
        deliverableLinks: ['https://github.com/verifylog/demo/pull/102'],
        evidenceNotes: 'npm run build and E2E test script exited with 0.',
      }),
    });
    assert.equal(submitM2.status, 201);

    const approveM2 = await fetch(`${baseUrl}/milestones/${m2.id}/review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({
        action: 'APPROVE',
        note: 'All deliverables verified cleanly.',
      }),
    });
    assert.equal(approveM2.status, 200);
    const approveM2Json = await approveM2.json();
    assert.equal(approveM2Json.milestone.status, 'APPROVED');
    assert.equal(approveM2Json.contractCompleted, true);
    assert.equal(approveM2Json.milestone.contract.status, 'COMPLETED');

    console.log('Milestone Execution & AI Verification tests passed cleanly!');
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

runPhase5Verification().catch((err) => {
  console.error(err);
  process.exit(1);
});
