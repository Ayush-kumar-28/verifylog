import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { UPLOADS_DIR } from '../routes/uploads.routes.js';

async function runPhase9Verification() {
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
  let freelancerId = null;
  let outsiderId = null;
  const createdStorageKeys = [];

  try {
    // 1. Auth completeness: config, register + verify email, forgot + reset password, google config check
    const cfgRes = await fetch(`${baseUrl}/auth/config`);
    assert.equal(cfgRes.status, 200);
    const cfg = await cfgRes.json();
    assert.equal(typeof cfg.googleEnabled, 'boolean');

    const clientEmail = `p9-client-${suffix}@verifiedlog.test`;
    const regClientRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Phase9 Client',
        email: clientEmail,
        password: 'InitialPassword123!',
      }),
    });
    assert.equal(regClientRes.status, 201);
    const regClient = await regClientRes.json();
    clientId = regClient.user.id;
    assert.equal(regClient.user.emailVerified, false);
    assert.ok(regClient.verificationPreviewUrl);

    const verifyToken = new URL(regClient.verificationPreviewUrl).searchParams.get('token');
    assert.ok(verifyToken);
    const verifyEmailRes = await fetch(`${baseUrl}/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: verifyToken }),
    });
    assert.equal(verifyEmailRes.status, 200);
    const verifiedBody = await verifyEmailRes.json();
    assert.equal(verifiedBody.verified, true);
    assert.equal(verifiedBody.user.emailVerified, true);

    const forgotRes = await fetch(`${baseUrl}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: clientEmail }),
    });
    assert.equal(forgotRes.status, 200);
    const forgotBody = await forgotRes.json();
    assert.ok(forgotBody.previewUrl);

    const resetToken = new URL(forgotBody.previewUrl).searchParams.get('token');
    assert.ok(resetToken);
    const resetRes = await fetch(`${baseUrl}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: resetToken, newPassword: 'UpdatedPassword123!' }),
    });
    assert.equal(resetRes.status, 200);

    const loginNewRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: clientEmail, password: 'UpdatedPassword123!' }),
    });
    assert.equal(loginNewRes.status, 200);
    const clientToken = (await loginNewRes.json()).token;

    await fetch(`${baseUrl}/auth/role`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clientToken}` },
      body: JSON.stringify({ role: 'CLIENT' }),
    });

    await fetch(`${baseUrl}/profiles/client`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clientToken}` },
      body: JSON.stringify({
        clientType: 'STARTUP',
        companyName: 'Phase9 Labs',
        country: 'India',
        bio: 'Testing end-to-end uploads, PDFs, auth, and proposals.',
      }),
    });

    // Register Freelancer & Outsider
    const regFreeRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Phase9 Freelancer',
        email: `p9-free-${suffix}@verifiedlog.test`,
        password: 'StrongPassword123!',
      }),
    });
    assert.equal(regFreeRes.status, 201);
    const freeAuth = await regFreeRes.json();
    freelancerId = freeAuth.user.id;
    const freelancerToken = freeAuth.token;

    await fetch(`${baseUrl}/auth/role`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${freelancerToken}` },
      body: JSON.stringify({ role: 'FREELANCER' }),
    });

    const slug = `phase9-dev-${suffix}`;
    const profRes = await fetch(`${baseUrl}/profiles/freelancer`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${freelancerToken}` },
      body: JSON.stringify({
        headline: 'Full-Stack React & Node.js Engineer',
        bio: 'Experienced in TypeScript, PostgreSQL, PDF automation, and secure APIs.',
        skills: ['React', 'TypeScript', 'Node.js', 'PostgreSQL'],
        experienceYears: 5,
        hourlyRateMin: 45,
        hourlyRateMax: 70,
        currency: 'USD',
        availabilityStatus: 'AVAILABLE',
        weeklyHours: 40,
        location: 'Bengaluru, India',
        publicSlug: slug,
      }),
    });
    assert.equal(profRes.status, 200);
    const freelancerProfile = (await profRes.json()).profile;

    const regOutRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Phase9 Outsider',
        email: `p9-out-${suffix}@verifiedlog.test`,
        password: 'StrongPassword123!',
      }),
    });
    const outAuth = await regOutRes.json();
    outsiderId = outAuth.user.id;
    const outsiderToken = outAuth.token;

    // 2. Public Verified Profile check (no auth)
    const pubRes = await fetch(`${baseUrl}/profiles/public/${slug}`);
    assert.equal(pubRes.status, 200);
    const pubJson = await pubRes.json();
    assert.equal(pubJson.profile.publicSlug, slug);
    assert.equal(pubJson.profile.fullName, 'Phase9 Freelancer');
    assert.equal(pubJson.profile.email, undefined);

    // 3. Idea Brief + PDF Export
    const idea = await prisma.ideaSession.create({
      data: {
        clientUserId: clientId,
        title: 'Phase9 Verified Commerce',
        rawIdea: 'Build a verified commerce storefront and PostgreSQL API.',
        budgetHint: '$5,000',
        timelineHint: '5 weeks',
        status: 'APPROVED',
        approvedAt: new Date(),
        approvedBrief: {
          projectTitle: 'Phase9 Verified Commerce',
          summary: 'Web storefront and PostgreSQL API.',
          platforms: ['website'],
          coreFeatures: ['Catalog', 'Checkout'],
          recommendedSkills: ['React', 'Node.js', 'PostgreSQL'],
          clientTargetBudget: '$5,000',
          estimatedTimeline: '5 weeks',
        },
      },
    });

    const briefPdfRes = await fetch(`${baseUrl}/ideas/${idea.id}/pdf`, {
      headers: { Authorization: `Bearer ${clientToken}` },
    });
    assert.equal(briefPdfRes.status, 200);
    assert.ok(briefPdfRes.headers.get('content-type')?.includes('application/pdf'));
    const briefPdfBytes = Buffer.from(await briefPdfRes.arrayBuffer());
    assert.equal(briefPdfBytes.subarray(0, 5).toString('ascii'), '%PDF-');

    // 4. Invite + Freelancer Rate Quote / Proposal on Accept
    const inviteRes = await fetch(`${baseUrl}/matching/sessions/${idea.id}/invite-freelancer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clientToken}` },
      body: JSON.stringify({ freelancerProfileId: freelancerProfile.id, status: 'INVITED' }),
    });
    assert.equal(inviteRes.status, 201);
    const matchId = (await inviteRes.json()).match.id;

    const acceptRes = await fetch(`${baseUrl}/matching/freelancer/invitations/${matchId}/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${freelancerToken}` },
      body: JSON.stringify({
        action: 'ACCEPT',
        proposedRate: 4800,
        proposalType: 'FIXED',
        proposedTimeline: '4 weeks',
        proposalNote: 'Includes Playwright tests and CI setup.',
      }),
    });
    assert.equal(acceptRes.status, 200);
    const acceptJson = await acceptRes.json();
    assert.equal(acceptJson.status, 'ACCEPTED');
    assert.equal(acceptJson.proposal.proposedRate, 4800);
    const conversationId = acceptJson.conversationId;

    const sessionDetailRes = await fetch(`${baseUrl}/matching/sessions/${idea.id}`, {
      headers: { Authorization: `Bearer ${clientToken}` },
    });
    const sessionDetail = await sessionDetailRes.json();
    assert.equal(sessionDetail.matches[0].proposal.proposedRate, 4800);

    // 5. File Upload in Direct Chat + Access Control
    const chatForm = new FormData();
    chatForm.append('contextType', 'CHAT_DIRECT');
    chatForm.append('contextId', conversationId);
    chatForm.append('files', new Blob(['hello attachment'], { type: 'text/plain' }), 'spec.txt');

    const chatUploadRes = await fetch(`${baseUrl}/uploads`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${freelancerToken}` },
      body: chatForm,
    });
    assert.equal(chatUploadRes.status, 201);
    const chatUploaded = (await chatUploadRes.json()).files;
    assert.equal(chatUploaded.length, 1);

    const dbFile = await prisma.uploadedFile.findUnique({ where: { id: chatUploaded[0].fileId } });
    if (dbFile) createdStorageKeys.push(dbFile.storageKey);

    const sendChatRes = await fetch(`${baseUrl}/chat/conversations/${conversationId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${freelancerToken}` },
      body: JSON.stringify({ content: 'Attached spec file', attachmentIds: [chatUploaded[0].fileId] }),
    });
    assert.equal(sendChatRes.status, 201);
    const chatMsg = (await sendChatRes.json()).message;
    assert.equal(chatMsg.attachments.length, 1);

    const downloadAllowed = await fetch(`http://127.0.0.1:${address.port}${chatUploaded[0].url}`, {
      headers: { Authorization: `Bearer ${clientToken}` },
    });
    assert.equal(downloadAllowed.status, 200);
    assert.equal(await downloadAllowed.text(), 'hello attachment');

    const downloadForbidden = await fetch(`http://127.0.0.1:${address.port}${chatUploaded[0].url}`, {
      headers: { Authorization: `Bearer ${outsiderToken}` },
    });
    assert.equal(downloadForbidden.status, 403);

    // 6. Contract PDF + Escrow Receipt PDF + Milestone & Dispute Uploads
    const genContractRes = await fetch(`${baseUrl}/contracts/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clientToken}` },
      body: JSON.stringify({ matchId }),
    });
    assert.equal(genContractRes.status, 201);
    const contract = (await genContractRes.json()).contract;

    await fetch(`${baseUrl}/contracts/${contract.id}/sign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clientToken}` },
      body: JSON.stringify({ signatureName: 'Phase9 Client' }),
    });
    await fetch(`${baseUrl}/contracts/${contract.id}/sign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${freelancerToken}` },
      body: JSON.stringify({ signatureName: 'Phase9 Freelancer' }),
    });

    const contractPdfRes = await fetch(`${baseUrl}/contracts/${contract.id}/pdf`, {
      headers: { Authorization: `Bearer ${clientToken}` },
    });
    assert.equal(contractPdfRes.status, 200);
    assert.equal(
      Buffer.from(await contractPdfRes.arrayBuffer()).subarray(0, 5).toString('ascii'),
      '%PDF-',
    );

    await fetch(`${baseUrl}/financials/contracts/${contract.id}/fund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${clientToken}` },
    });

    const receiptPdfRes = await fetch(`${baseUrl}/financials/contracts/${contract.id}/receipt.pdf`, {
      headers: { Authorization: `Bearer ${freelancerToken}` },
    });
    assert.equal(receiptPdfRes.status, 200);
    assert.equal(
      Buffer.from(await receiptPdfRes.arrayBuffer()).subarray(0, 5).toString('ascii'),
      '%PDF-',
    );

    const msId = contract.milestones[0].id;
    const msForm = new FormData();
    msForm.append('contextType', 'MILESTONE');
    msForm.append('contextId', msId);
    msForm.append('files', new Blob(['evidence report'], { type: 'text/plain' }), 'report.txt');
    const msUploadRes = await fetch(`${baseUrl}/uploads`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${freelancerToken}` },
      body: msForm,
    });
    assert.equal(msUploadRes.status, 201);
    const msUploaded = (await msUploadRes.json()).files;
    const msDbFile = await prisma.uploadedFile.findUnique({ where: { id: msUploaded[0].fileId } });
    if (msDbFile) createdStorageKeys.push(msDbFile.storageKey);

    const msLogRes = await fetch(`${baseUrl}/milestones/${msId}/logs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${freelancerToken}` },
      body: JSON.stringify({
        summary: 'Completed initial build with report attachment.',
        attachmentIds: [msUploaded[0].fileId],
      }),
    });
    assert.equal(msLogRes.status, 201);
    const msLogJson = await msLogRes.json();
    assert.equal(msLogJson.milestone.submissions[0].attachments.length, 1);

    const dispForm = new FormData();
    dispForm.append('contextType', 'DISPUTE');
    dispForm.append('contextId', contract.id);
    dispForm.append('files', new Blob(['dispute proof'], { type: 'text/plain' }), 'proof.txt');
    const dispUploadRes = await fetch(`${baseUrl}/uploads`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${clientToken}` },
      body: dispForm,
    });
    assert.equal(dispUploadRes.status, 201);
    const dispUploaded = (await dispUploadRes.json()).files;
    const dispDbFile = await prisma.uploadedFile.findUnique({ where: { id: dispUploaded[0].fileId } });
    if (dispDbFile) createdStorageKeys.push(dispDbFile.storageKey);

    const dispRes = await fetch(`${baseUrl}/disputes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clientToken}` },
      body: JSON.stringify({
        contractId: contract.id,
        reason: 'SCOPE_MISMATCH',
        title: 'Phase9 evidence test dispute',
        description: 'Testing dispute creation with attached evidence file.',
        attachmentIds: [dispUploaded[0].fileId],
      }),
    });
    assert.equal(dispRes.status, 201);
    const dispJson = await dispRes.json();
    assert.equal(dispJson.dispute.attachments.length, 1);

    console.log('Phase 9 verification (Uploads, Auth Completeness, PDFs, Proposals & Public Profiles) passed cleanly!');
  } finally {
    for (const key of createdStorageKeys) {
      fs.unlink(path.resolve(UPLOADS_DIR, path.basename(key)), () => {});
    }
    const ids = [clientId, freelancerId, outsiderId].filter(Boolean);
    if (ids.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    await prisma.$disconnect();
    server.close();
  }
}

runPhase9Verification().catch((err) => {
  console.error('PHASE 9 VERIFICATION FAILED:', err);
  process.exit(1);
});
