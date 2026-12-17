import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

async function runPhase8Verification() {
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
  let clientId = null;
  let feId = null;
  let beId = null;
  let outsiderId = null;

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
    const client = await registerUser('Squad Client', `p8-client-${suffix}@verifiedlog.test`, 'CLIENT');
    const fe = await registerUser('Frontend Alice', `p8-fe-${suffix}@verifiedlog.test`, 'FREELANCER');
    const be = await registerUser('Backend Bob', `p8-be-${suffix}@verifiedlog.test`, 'FREELANCER');
    const outsider = await registerUser('Outsider Eve', `p8-out-${suffix}@verifiedlog.test`, 'FREELANCER');

    clientId = client.userId;
    feId = fe.userId;
    beId = be.userId;
    outsiderId = outsider.userId;

    await prisma.clientProfile.upsert({
      where: { userId: clientId },
      create: {
        userId: clientId,
        clientType: 'STARTUP',
        companyName: 'Squad Labs',
        isCompleted: true,
      },
      update: { companyName: 'Squad Labs', isCompleted: true },
    });

    const feProfile = await prisma.freelancerProfile.upsert({
      where: { userId: feId },
      create: {
        userId: feId,
        headline: 'Senior React & TypeScript Engineer',
        skills: ['React', 'TypeScript', 'Tailwind CSS'],
        hourlyRateMin: 50,
        hourlyRateMax: 80,
        currency: 'USD',
        weeklyHours: 40,
        isCompleted: true,
      },
      update: { isCompleted: true },
    });

    const beProfile = await prisma.freelancerProfile.upsert({
      where: { userId: beId },
      create: {
        userId: beId,
        headline: 'Node.js & PostgreSQL Architect',
        skills: ['Node.js', 'PostgreSQL', 'REST APIs'],
        hourlyRateMin: 55,
        hourlyRateMax: 85,
        currency: 'USD',
        weeklyHours: 40,
        isCompleted: true,
      },
      update: { isCompleted: true },
    });

    await prisma.freelancerProfile.upsert({
      where: { userId: outsiderId },
      create: {
        userId: outsiderId,
        headline: 'Unrelated Freelancer',
        skills: ['Python'],
        hourlyRateMin: 40,
        hourlyRateMax: 60,
        currency: 'USD',
        weeklyHours: 20,
        isCompleted: true,
      },
      update: { isCompleted: true },
    });

    const idea = await prisma.ideaSession.create({
      data: {
        clientUserId: clientId,
        title: 'Multi-Role Commerce Platform',
        rawIdea: 'Build a commerce web portal and API backend with escrow milestones.',
        budgetHint: '$6,000',
        timelineHint: '6 weeks',
        status: 'APPROVED',
        approvedAt: new Date(),
        approvedBrief: {
          projectTitle: 'Multi-Role Commerce Platform',
          summary: 'Web storefront and PostgreSQL API backend.',
          platforms: ['website'],
          coreFeatures: ['Catalog', 'Checkout', 'Admin Analytics'],
          recommendedSkills: ['React', 'TypeScript', 'Node.js', 'PostgreSQL'],
          clientTargetBudget: '$6,000',
          estimatedTimeline: '6 weeks',
        },
      },
    });

    // 1. Plan team in TEAM mode
    const planRes = await fetch(`${baseUrl}/matching/sessions/${idea.id}/team/plan`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({ mode: 'TEAM' }),
    });
    assert.equal(planRes.status, 200);
    const planJson = await planRes.json();
    assert.equal(planJson.hiringMode, 'TEAM');
    assert.ok(planJson.session.teamRoles.length >= 2);

    // 2. Customize exact 2 roles (50/50 split of $6,000)
    const saveTeamRes = await fetch(`${baseUrl}/matching/sessions/${idea.id}/team`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({
        hiringMode: 'TEAM',
        roles: [
          {
            title: 'Frontend Developer',
            responsibilities: 'Build React storefront UI.',
            requiredSkills: ['React', 'TypeScript', 'Tailwind CSS'],
            budgetSharePct: 50,
            headcount: 1,
          },
          {
            title: 'Backend Developer',
            responsibilities: 'Build Node.js API & Postgres schema.',
            requiredSkills: ['Node.js', 'PostgreSQL', 'REST APIs'],
            budgetSharePct: 50,
            headcount: 1,
          },
        ],
      }),
    });
    assert.equal(saveTeamRes.status, 200);
    const saveTeamJson = await saveTeamRes.json();
    assert.equal(saveTeamJson.session.teamRoles.length, 2);
    const feRole = saveTeamJson.session.teamRoles.find((r) => r.title === 'Frontend Developer');
    const beRole = saveTeamJson.session.teamRoles.find((r) => r.title === 'Backend Developer');
    assert.ok(feRole && beRole);
    assert.equal(feRole.allocatedBudget, 3000);
    assert.equal(beRole.allocatedBudget, 3000);

    // 3. Run-all matching across all roles
    const runAllRes = await fetch(`${baseUrl}/matching/sessions/${idea.id}/run-all`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${client.token}` },
    });
    assert.equal(runAllRes.status, 200);
    const runAllJson = await runAllRes.json();
    assert.ok(runAllJson.matches.length >= 2);

    // 4. Directly invite FE & BE to their specific roles (and test PATCH /matches/:id/role)
    const inviteFeRes = await fetch(`${baseUrl}/matching/sessions/${idea.id}/invite-freelancer`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({
        freelancerProfileId: feProfile.id,
        teamRoleId: beRole.id, // intentionally wrong first so we test role reassignment
        status: 'INVITED',
      }),
    });
    assert.equal(inviteFeRes.status, 201);
    const feMatchId = (await inviteFeRes.json()).match.id;

    const reassignRes = await fetch(`${baseUrl}/matching/matches/${feMatchId}/role`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({ teamRoleId: feRole.id }),
    });
    assert.equal(reassignRes.status, 200);
    assert.equal((await reassignRes.json()).match.roleTitle, 'Frontend Developer');

    const inviteBeRes = await fetch(`${baseUrl}/matching/sessions/${idea.id}/invite-freelancer`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({
        freelancerProfileId: beProfile.id,
        teamRoleId: beRole.id,
        status: 'INVITED',
      }),
    });
    assert.equal(inviteBeRes.status, 201);
    const beMatchId = (await inviteBeRes.json()).match.id;

    // 5. Both freelancers accept invitations
    const accFe = await fetch(`${baseUrl}/matching/freelancer/invitations/${feMatchId}/respond`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${fe.token}`,
      },
      body: JSON.stringify({ action: 'ACCEPT' }),
    });
    assert.equal(accFe.status, 200);

    const accBe = await fetch(`${baseUrl}/matching/freelancer/invitations/${beMatchId}/respond`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${be.token}`,
      },
      body: JSON.stringify({ action: 'ACCEPT' }),
    });
    assert.equal(accBe.status, 200);

    // 6. Verify team roster visibility for client, accepted freelancer, and 403 for outsider
    const clientTeamRes = await fetch(`${baseUrl}/matching/sessions/${idea.id}/team`, {
      headers: { Authorization: `Bearer ${client.token}` },
    });
    assert.equal(clientTeamRes.status, 200);
    const clientTeamJson = await clientTeamRes.json();
    assert.equal(clientTeamJson.teamSummary.totalSeats, 2);
    assert.equal(clientTeamJson.teamSummary.filledSeats, 2);

    const outsiderTeamRes = await fetch(`${baseUrl}/matching/sessions/${idea.id}/team`, {
      headers: { Authorization: `Bearer ${outsider.token}` },
    });
    assert.equal(outsiderTeamRes.status, 403);

    const feJobsRes = await fetch(`${baseUrl}/matching/freelancer/jobs`, {
      headers: { Authorization: `Bearer ${fe.token}` },
    });
    assert.equal(feJobsRes.status, 200);
    const feJobsJson = await feJobsRes.json();
    const teamJob = feJobsJson.jobs.find((j) => j.project.id === idea.id);
    assert.ok(teamJob);
    assert.equal(teamJob.hiringMode, 'TEAM');
    assert.equal(teamJob.teamRoster.length, 2);

    // 7. Verify shared Project Team Group Chat
    const clientSendRes = await fetch(`${baseUrl}/chat/team-channels/${idea.id}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({ content: 'Welcome Alice and Bob to the Commerce Squad!' }),
    });
    assert.equal(clientSendRes.status, 201);

    const outsiderChatRes = await fetch(`${baseUrl}/chat/team-channels/${idea.id}/messages`, {
      headers: { Authorization: `Bearer ${outsider.token}` },
    });
    assert.equal(outsiderChatRes.status, 403);

    const feChannelsRes = await fetch(`${baseUrl}/chat/team-channels`, {
      headers: { Authorization: `Bearer ${fe.token}` },
    });
    assert.equal(feChannelsRes.status, 200);
    const feChannelsJson = await feChannelsRes.json();
    const feChannel = feChannelsJson.channels.find((c) => c.ideaSessionId === idea.id);
    assert.ok(feChannel);
    assert.equal(feChannel.members.length, 3);
    assert.equal(feChannel.unreadCount, 1);

    const feMsgSendRes = await fetch(`${baseUrl}/chat/team-channels/${idea.id}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${fe.token}`,
      },
      body: JSON.stringify({ content: 'Frontend repo initialized, ready to sync API contracts with Bob.' }),
    });
    assert.equal(feMsgSendRes.status, 201);
    const feMsgJson = await feMsgSendRes.json();
    assert.equal(feMsgJson.message.senderRoleTitle, 'Frontend Developer');

    const beMsgsRes = await fetch(`${baseUrl}/chat/team-channels/${idea.id}/messages`, {
      headers: { Authorization: `Bearer ${be.token}` },
    });
    assert.equal(beMsgsRes.status, 200);
    const beMsgsJson = await beMsgsRes.json();
    assert.equal(beMsgsJson.messages.length, 2);

    // 8. Batch-draft contracts for all accepted team members
    const batchContractsRes = await fetch(`${baseUrl}/contracts/generate-team`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${client.token}`,
      },
      body: JSON.stringify({ ideaSessionId: idea.id }),
    });
    assert.equal(batchContractsRes.status, 201);
    const batchContractsJson = await batchContractsRes.json();
    assert.equal(batchContractsJson.createdCount, 2);
    assert.ok(batchContractsJson.contracts.every((c) => c.project.hiringMode === 'TEAM'));

    console.log('Phase 8 Project Team Builder, Squad Chat & Batch Contracts tests passed cleanly!');
  } finally {
    const ids = [clientId, feId, beId, outsiderId].filter(Boolean);
    if (ids.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
  }
}

runPhase8Verification().catch((err) => {
  console.error(err);
  process.exit(1);
});
