import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

async function runVerification() {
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
  const clientEmail = `verify-client-${suffix}@verifiedlog.test`;
  const freelancerEmail = `verify-freelancer-${suffix}@verifiedlog.test`;

  try {
    // 1. Health check
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');

    // 2. Client signup & validation
    const badReg = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'A', email: 'bad', password: '123' }),
    });
    assert.equal(badReg.status, 400);

    const clientReg = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Verify Client',
        email: clientEmail,
        password: 'StrongPassword123!',
      }),
    });
    assert.equal(clientReg.status, 201);
    const clientData = await clientReg.json();
    assert.ok(clientData.token);
    assert.equal(clientData.user.primaryRole, null);

    // 3. Single-role selection & v1 immutability
    const roleRes = await fetch(`${baseUrl}/auth/role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${clientData.token}`,
      },
      body: JSON.stringify({ role: 'CLIENT' }),
    });
    assert.equal(roleRes.status, 200);
    const roleBody = await roleRes.json();
    assert.equal(roleBody.user.primaryRole, 'CLIENT');

    const secondRoleRes = await fetch(`${baseUrl}/auth/role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${clientData.token}`,
      },
      body: JSON.stringify({ role: 'FREELANCER' }),
    });
    assert.equal(secondRoleRes.status, 409);

    // 4. RBAC check: client cannot call freelancer endpoints
    const forbiddenDash = await fetch(`${baseUrl}/dashboard/freelancer`, {
      headers: { Authorization: `Bearer ${clientData.token}` },
    });
    assert.equal(forbiddenDash.status, 403);

    // 5. Client profile completion & dashboard
    const clientProfRes = await fetch(`${baseUrl}/profiles/client`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${clientData.token}`,
      },
      body: JSON.stringify({
        clientType: 'STARTUP',
        companyName: 'VerifyLog Labs',
        industry: 'SaaS',
        website: 'https://verifiedlog.test',
        country: 'India',
        bio: 'Building a verified AI-assisted product delivery platform.',
        preferredBudgetRange: '$5,000 - $15,000',
      }),
    });
    assert.equal(clientProfRes.status, 200);

    const clientDashRes = await fetch(`${baseUrl}/dashboard/client`, {
      headers: { Authorization: `Bearer ${clientData.token}` },
    });
    assert.equal(clientDashRes.status, 200);
    const clientDash = await clientDashRes.json();
    assert.equal(clientDash.profileCompleted, true);
    assert.ok(clientDash.recentActivity.length >= 3);

    // 6. Freelancer signup, login, role, profile, RBAC, and dashboard
    const freeReg = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Verify Freelancer',
        email: freelancerEmail,
        password: 'StrongPassword123!',
      }),
    });
    assert.equal(freeReg.status, 201);

    const freeLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: freelancerEmail,
        password: 'StrongPassword123!',
      }),
    });
    assert.equal(freeLogin.status, 200);
    const freeData = await freeLogin.json();

    const freeRole = await fetch(`${baseUrl}/auth/role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freeData.token}`,
      },
      body: JSON.stringify({ role: 'FREELANCER' }),
    });
    assert.equal(freeRole.status, 200);

    const freeForbidden = await fetch(`${baseUrl}/dashboard/client`, {
      headers: { Authorization: `Bearer ${freeData.token}` },
    });
    assert.equal(freeForbidden.status, 403);

    const freeProfRes = await fetch(`${baseUrl}/profiles/freelancer`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freeData.token}`,
      },
      body: JSON.stringify({
        headline: 'Full-Stack TypeScript Engineer',
        bio: 'Experienced in Node.js, React, PostgreSQL, and Prisma architectures.',
        skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL'],
        experienceYears: 4,
        hourlyRateMin: 40,
        hourlyRateMax: 70,
        currency: 'USD',
        availabilityStatus: 'AVAILABLE',
        weeklyHours: 35,
        portfolioUrl: 'https://portfolio.verifiedlog.test',
        githubUsername: 'verifydev',
        githubUrl: 'https://github.com/verifydev',
        location: 'Bengaluru, India',
      }),
    });
    assert.equal(freeProfRes.status, 200);

    const freeDashRes = await fetch(`${baseUrl}/dashboard/freelancer`, {
      headers: { Authorization: `Bearer ${freeData.token}` },
    });
    assert.equal(freeDashRes.status, 200);
    const freeDash = await freeDashRes.json();
    assert.equal(freeDash.profileCompleted, true);

    console.log('ALL PHASE 1 END-TO-END CHECKS PASSED');
  } finally {
    await prisma.user.deleteMany({
      where: { email: { in: [clientEmail, freelancerEmail] } },
    });
    server.close();
    await prisma.$disconnect();
  }
}

runVerification().catch((err) => {
  console.error('PHASE 1 VERIFICATION FAILED:', err);
  process.exit(1);
});
