import PDFDocument from 'pdfkit';

function renderPdfToBuffer(buildFn) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 48,
      info: { Producer: 'VerifyLog Platform' },
    });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    try {
      buildFn(doc);
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

function addHeader(doc, title, subtitle) {
  doc
    .fontSize(10)
    .fillColor('#4F46E5')
    .text('VERIFYLOG · VERIFIED PROJECT PLATFORM', { align: 'left' })
    .moveDown(0.25);

  doc
    .fontSize(20)
    .fillColor('#0F172A')
    .text(title, { align: 'left' });

  if (subtitle) {
    doc
      .moveDown(0.2)
      .fontSize(10)
      .fillColor('#475569')
      .text(subtitle);
  }

  doc
    .moveDown(0.6)
    .strokeColor('#CBD5E1')
    .lineWidth(1)
    .moveTo(doc.page.margins.left, doc.y)
    .lineTo(doc.page.width - doc.page.margins.right, doc.y)
    .stroke()
    .moveDown(0.8);
}

function addSectionTitle(doc, label) {
  if (doc.y > doc.page.height - 120) {
    doc.addPage();
  }
  doc
    .moveDown(0.5)
    .fontSize(12)
    .fillColor('#1E293B')
    .text(label)
    .moveDown(0.25);
}

function addKeyValueRow(doc, label, value) {
  doc
    .fontSize(10)
    .fillColor('#475569')
    .text(`${label}: `, { continued: true })
    .fillColor('#0F172A')
    .text(String(value ?? 'N/A'));
}

function formatDateStr(dateVal) {
  if (!dateVal) return 'N/A';
  try {
    const parsed = new Date(dateVal);
    if (Number.isNaN(parsed.getTime())) return String(dateVal);
    return parsed.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(dateVal);
  }
}

export function buildIdeaBriefPdfBuffer(session) {
  const brief = session.approvedBrief ?? session.structuredBrief ?? {};
  const projectTitle = brief.projectTitle ?? session.title ?? 'Project Brief';
  const platforms = Array.isArray(brief.platforms) ? brief.platforms : [];
  const targetUsers = Array.isArray(brief.targetUsers) ? brief.targetUsers : [];
  const coreFeatures = Array.isArray(brief.coreFeatures) ? brief.coreFeatures : [];
  const skills = Array.isArray(brief.recommendedSkills) ? brief.recommendedSkills : [];
  const milestones = Array.isArray(brief.suggestedMilestones) ? brief.suggestedMilestones : [];

  return renderPdfToBuffer((doc) => {
    addHeader(
      doc,
      projectTitle,
      `Project Brief · Status: ${session.status}${session.approvedAt ? ` · Approved ${formatDateStr(session.approvedAt)}` : ''}`,
    );

    addKeyValueRow(doc, 'Client', session.client?.fullName ?? 'Client');
    addKeyValueRow(doc, 'Platforms', platforms.length ? platforms.join(', ') : 'Web');
    addKeyValueRow(
      doc,
      'Target Budget',
      brief.clientTargetBudget || brief.estimatedBudgetRange || session.budgetHint || 'Flexible',
    );
    addKeyValueRow(
      doc,
      'Estimated Timeline',
      brief.estimatedTimeline || session.timelineHint || 'Flexible',
    );

    if (brief.summary) {
      addSectionTitle(doc, 'Executive Summary');
      doc.fontSize(10).fillColor('#334155').text(String(brief.summary), { lineGap: 3 });
    }

    if (brief.problemStatement) {
      addSectionTitle(doc, 'Problem Statement');
      doc.fontSize(10).fillColor('#334155').text(String(brief.problemStatement), { lineGap: 3 });
    }

    if (targetUsers.length > 0) {
      addSectionTitle(doc, 'Target Users');
      for (const user of targetUsers) {
        doc.fontSize(10).fillColor('#334155').text(`• ${user}`);
      }
    }

    if (coreFeatures.length > 0) {
      addSectionTitle(doc, 'Core Features & Scope');
      coreFeatures.forEach((feat, idx) => {
        doc.fontSize(10).fillColor('#334155').text(`${idx + 1}. ${feat}`);
      });
    }

    if (skills.length > 0) {
      addSectionTitle(doc, 'Recommended Skills');
      doc.fontSize(10).fillColor('#334155').text(skills.join(' · '));
    }

    if (milestones.length > 0) {
      addSectionTitle(doc, 'Suggested Milestones');
      milestones.forEach((m, idx) => {
        if (!m || typeof m !== 'object') return;
        const mTitle = String(m.title || `Milestone ${idx + 1}`);
        const mDuration = m.estimatedDuration ? String(m.estimatedDuration) : 'TBD';
        doc
          .fontSize(10.5)
          .fillColor('#0F172A')
          .text(`${idx + 1}. ${mTitle} (${mDuration})`);
        if (Array.isArray(m.deliverables) && m.deliverables.length > 0) {
          doc
            .fontSize(9.5)
            .fillColor('#475569')
            .text(`   Deliverables: ${m.deliverables.map((d) => String(d)).join('; ')}`);
        }
        doc.moveDown(0.2);
      });
    }
  });
}

export function buildContractPdfBuffer(contract) {
  return renderPdfToBuffer((doc) => {
    addHeader(
      doc,
      contract.title,
      `Contract ${contract.contractCode} · Version v${contract.version} · Status: ${contract.status}`,
    );

    addKeyValueRow(
      doc,
      'Client',
      `${contract.client?.fullName ?? 'Client'}${contract.client?.clientProfile?.companyName ? ` (${contract.client.clientProfile.companyName})` : ''}`,
    );
    addKeyValueRow(doc, 'Freelancer', contract.freelancer?.fullName ?? 'Freelancer');
    addKeyValueRow(
      doc,
      'Total Contract Value',
      `${contract.currency} ${Number(contract.totalAmount || 0).toLocaleString('en-US')}`,
    );
    addKeyValueRow(doc, 'Payment Structure', contract.paymentStructure);
    addKeyValueRow(doc, 'Estimated Timeline', contract.estimatedTimeline);

    addSectionTitle(doc, 'Summary & Scope of Work');
    doc.fontSize(10).fillColor('#334155').text(contract.summary || '', { lineGap: 3 }).moveDown(0.4);
    doc.fontSize(10).fillColor('#334155').text(contract.scopeOfWork || '', { lineGap: 3 });

    if (Array.isArray(contract.deliverables) && contract.deliverables.length > 0) {
      addSectionTitle(doc, 'Key Deliverables');
      contract.deliverables.forEach((d, idx) => {
        doc.fontSize(10).fillColor('#334155').text(`${idx + 1}. ${d}`);
      });
    }

    if (Array.isArray(contract.milestones) && contract.milestones.length > 0) {
      addSectionTitle(doc, 'Milestone Schedule & Payouts');
      for (const m of contract.milestones) {
        doc
          .fontSize(10.5)
          .fillColor('#0F172A')
          .text(
            `M${m.orderIndex}: ${m.title} — ${contract.currency} ${Number(m.amount || 0).toLocaleString('en-US')} (${m.estimatedDuration}, ${m.status})`,
          );
        if (m.description) {
          doc.fontSize(9.5).fillColor('#475569').text(`   ${m.description}`);
        }
        doc.moveDown(0.25);
      }
    }

    addSectionTitle(doc, 'Legal & Governance Clauses');
    addKeyValueRow(doc, 'Revision Policy', contract.revisionPolicy);
    addKeyValueRow(doc, 'IP Ownership', contract.ipOwnershipClause);
    addKeyValueRow(doc, 'Confidentiality', contract.confidentialityClause);
    addKeyValueRow(doc, 'Termination', contract.terminationClause);
    if (Array.isArray(contract.customClauses) && contract.customClauses.length > 0) {
      doc.moveDown(0.2);
      doc.fontSize(10).fillColor('#0F172A').text('Custom Clauses:');
      contract.customClauses.forEach((clause, idx) => {
        const text =
          typeof clause === 'string'
            ? clause
            : clause && typeof clause === 'object'
              ? `${clause.title ? `${clause.title}: ` : ''}${clause.text ?? clause.description ?? ''}`
              : String(clause ?? '');
        if (text.trim()) {
          doc.fontSize(9.5).fillColor('#334155').text(`  ${idx + 1}. ${text.trim()}`);
        }
      });
    }

    addSectionTitle(doc, 'Digital Signatures');
    addKeyValueRow(
      doc,
      'Client Signature',
      contract.clientSignedAt
        ? `${contract.clientSignatureName} (Signed ${formatDateStr(contract.clientSignedAt)})`
        : 'Pending',
    );
    addKeyValueRow(
      doc,
      'Freelancer Signature',
      contract.freelancerSignedAt
        ? `${contract.freelancerSignatureName} (Signed ${formatDateStr(contract.freelancerSignedAt)})`
        : 'Pending',
    );
  });
}

export function buildEscrowReceiptPdfBuffer({ contract, transactions }) {
  const held = Math.max(
    0,
    (contract.escrowFundedAmount || 0) -
      (contract.escrowReleasedAmount || 0) -
      (contract.escrowRefundedAmount || 0),
  );

  return renderPdfToBuffer((doc) => {
    addHeader(
      doc,
      `Escrow Receipt · ${contract.contractCode}`,
      `${contract.title} · Generated ${formatDateStr(new Date())}`,
    );

    addKeyValueRow(doc, 'Client', contract.client?.fullName ?? 'Client');
    addKeyValueRow(doc, 'Freelancer', contract.freelancer?.fullName ?? 'Freelancer');
    addKeyValueRow(doc, 'Contract Status', contract.status);
    addKeyValueRow(
      doc,
      'Contract Total',
      `${contract.currency} ${Number(contract.totalAmount || 0).toLocaleString('en-US')}`,
    );
    addKeyValueRow(
      doc,
      'Total Funded',
      `${contract.currency} ${Number(contract.escrowFundedAmount || 0).toLocaleString('en-US')}`,
    );
    addKeyValueRow(
      doc,
      'Released to Freelancer',
      `${contract.currency} ${Number(contract.escrowReleasedAmount || 0).toLocaleString('en-US')}`,
    );
    addKeyValueRow(
      doc,
      'Refunded to Client',
      `${contract.currency} ${Number(contract.escrowRefundedAmount || 0).toLocaleString('en-US')}`,
    );
    addKeyValueRow(
      doc,
      'Remaining Held in Escrow',
      `${contract.currency} ${held.toLocaleString('en-US')}`,
    );

    addSectionTitle(doc, 'Escrow Transaction Ledger');
    if (!transactions || transactions.length === 0) {
      doc.fontSize(10).fillColor('#64748B').text('No escrow transactions recorded yet.');
      return;
    }

    for (const tx of transactions) {
      doc
        .fontSize(10)
        .fillColor('#0F172A')
        .text(
          `${tx.referenceCode} · ${tx.type} (${tx.status}) · ${tx.currency} ${Number(tx.amount || 0).toLocaleString('en-US')}`,
        );
      doc
        .fontSize(9)
        .fillColor('#475569')
        .text(`   Date: ${formatDateStr(tx.createdAt)}${tx.note ? ` · ${tx.note}` : ''}`);
      doc.moveDown(0.25);
    }
  });
}
