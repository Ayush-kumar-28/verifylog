import { ConflictError, NotFoundError } from '../../core/errors.js';
import {
  BRIEF_GENERATION_SYSTEM_PROMPT,
  CONTEXT_ANALYSIS_SYSTEM_PROMPT,
  buildBriefGenerationPrompt,
  buildContextAnalysisPrompt,
} from './prompts.js';
import {
  BriefDraftPayloadSchema,
  ContextAnalysisResultSchema,
  ProjectBriefSchema,
  UnderstandingSessionSchema,
  utcNowIso,
} from './schemas.js';
import {
  computeMissingDimensions,
  enforceApprovalGate,
  enforceNoInventedBudgetOrTimeline,
  filterClarificationQuestions,
  sanitizeBudgetSuggestions,
  sanitizeCollectedContext,
} from './validators.js';

const AGENT_TYPE = 'project_understanding';

export class ProjectUnderstandingAgent {
  constructor({ llmClient, repository, maxClarificationRounds = 4 }) {
    this.llm = llmClient;
    this.repo = repository;
    this.maxClarificationRounds = maxClarificationRounds;
  }

  async startSession(request) {
    const initialParts = [request.project_idea.trim()];
    if (request.category) initialParts.push(`Category: ${request.category.trim()}`);
    if (request.budget_hint) initialParts.push(`Client budget hint: ${request.budget_hint.trim()}`);
    if (request.timeline_hint) {
      initialParts.push(`Client timeline hint: ${request.timeline_hint.trim()}`);
    }

    const session = UnderstandingSessionSchema.parse({
      ...(request.session_id ? { session_id: request.session_id } : {}),
      client_id: request.client_id ?? null,
      project_id: request.project_id ?? null,
      messages: [{ role: 'client', content: initialParts.join('\n') }],
    });

    return this._processGatheringTurn(session);
  }

  async handleMessage(sessionId, request) {
    const session = this.getSession(sessionId);
    session.messages.push({
      role: 'client',
      content: request.message,
      timestamp: utcNowIso(),
    });

    if (session.brief) {
      const analysis = await this._analyzeContext(session);
      session.collected_context = sanitizeCollectedContext(analysis.updated_context);
      return this._generateAndSaveBrief({
        session,
        revisionNotes: request.message,
        assistantIntro:
          'I have updated the project brief based on your feedback. Please review the revised brief and approve it when you are ready for freelancer matching.',
      });
    }

    return this._processGatheringTurn(session);
  }

  async generateBrief(sessionId, request = {}) {
    const session = this.getSession(sessionId);
    let revisionNotes = null;

    if (request?.additional_notes) {
      revisionNotes = request.additional_notes;
      session.messages.push({
        role: 'client',
        content: request.additional_notes,
        timestamp: utcNowIso(),
      });
      const analysis = await this._analyzeContext(session);
      session.collected_context = sanitizeCollectedContext(analysis.updated_context);
    }

    return this._generateAndSaveBrief({
      session,
      revisionNotes,
      assistantIntro:
        'Here is your structured project brief draft. Please review all sections and explicitly approve it before freelancer matching.',
    });
  }

  approveBrief(sessionId, request) {
    const session = this.getSession(sessionId);
    if (!session.brief) {
      throw new ConflictError(
        'Cannot approve: no project brief has been generated for this session yet.',
      );
    }

    let assistantMessage;
    if (request.approved) {
      session.brief.status = 'approved';
      session.brief.approved_at = utcNowIso();
      session.brief = enforceApprovalGate(session.brief);
      session.state = 'approved';
      assistantMessage = `Project brief v${session.brief.version} has been approved and is now ready for freelancer matching.`;
    } else {
      session.brief.status = 'awaiting_approval';
      session.brief.approved_at = null;
      session.brief = enforceApprovalGate(session.brief);
      session.state = 'awaiting_approval';
      const suffix = request.approval_notes ? ` Notes received: ${request.approval_notes}` : '';
      assistantMessage = `Brief approval was withheld. Please send the changes you would like me to make.${suffix}`;
    }

    if (request.approval_notes) {
      session.messages.push({
        role: 'client',
        content: `[Approval feedback] ${request.approval_notes}`,
        timestamp: utcNowIso(),
      });
    }
    session.messages.push({
      role: 'assistant',
      content: assistantMessage,
      timestamp: utcNowIso(),
    });
    session.updated_at = utcNowIso();
    this.repo.save(session.session_id, AGENT_TYPE, session);

    return this._buildTurnResponse(session, assistantMessage);
  }

  getSession(sessionId) {
    const session = this.repo.get(sessionId, UnderstandingSessionSchema);
    if (!session) {
      throw new NotFoundError(`Session '${sessionId}' was not found.`);
    }
    return session;
  }

  getApprovedBrief(sessionId) {
    const session = this.getSession(sessionId);
    if (!session.brief || session.state !== 'approved' || !session.brief.ready_for_matching) {
      throw new ConflictError(
        'Project brief has not been approved by the client yet and cannot be used for freelancer matching.',
      );
    }
    return {
      session_id: session.session_id,
      client_id: session.client_id,
      project_id: session.project_id,
      ready_for_matching: true,
      brief: session.brief,
    };
  }

  async _processGatheringTurn(session) {
    const analysis = await this._analyzeContext(session);
    const cleanContext = sanitizeCollectedContext(analysis.updated_context);
    session.collected_context = cleanContext;

    const questions = filterClarificationQuestions(
      analysis.clarification_questions,
      cleanContext,
      4,
    );

    const reachedRoundLimit = session.clarification_rounds >= this.maxClarificationRounds;
    const shouldGenerateBrief =
      analysis.client_requested_brief_now ||
      analysis.ready_to_generate_brief ||
      reachedRoundLimit ||
      questions.length === 0;

    if (shouldGenerateBrief) {
      return this._generateAndSaveBrief({
        session,
        assistantIntro:
          'Thanks for sharing those details. I have generated a structured project brief for your review. Please approve it before it can be used for freelancer matching.',
      });
    }

    session.state = 'gathering';
    session.clarification_rounds += 1;
    session.pending_questions = questions;
    session.messages.push({
      role: 'assistant',
      content: analysis.assistant_reply,
      timestamp: utcNowIso(),
    });
    session.updated_at = utcNowIso();
    this.repo.save(session.session_id, AGENT_TYPE, session);

    return this._buildTurnResponse(session, analysis.assistant_reply);
  }

  async _analyzeContext(session) {
    const userPrompt = buildContextAnalysisPrompt({
      messages: session.messages,
      collectedContext: session.collected_context,
      clarificationRounds: session.clarification_rounds,
      maxClarificationRounds: this.maxClarificationRounds,
    });
    return this.llm.generateStructured({
      systemPrompt: CONTEXT_ANALYSIS_SYSTEM_PROMPT,
      userPrompt,
      responseSchema: ContextAnalysisResultSchema,
    });
  }

  async _generateAndSaveBrief({ session, assistantIntro, revisionNotes = null }) {
    const userPrompt = buildBriefGenerationPrompt({
      messages: session.messages,
      collectedContext: session.collected_context,
      existingBrief: session.brief,
      revisionNotes,
    });
    const draft = await this.llm.generateStructured({
      systemPrompt: BRIEF_GENERATION_SYSTEM_PROMPT,
      userPrompt,
      responseSchema: BriefDraftPayloadSchema,
    });

    const nextVersion = session.brief ? session.brief.version + 1 : 1;
    let brief = ProjectBriefSchema.parse({
      ...draft,
      ...(session.brief ? { brief_id: session.brief.brief_id } : {}),
      version: nextVersion,
      status: 'awaiting_approval',
      ready_for_matching: false,
      approved_at: null,
    });

    if (!brief.title.trim()) {
      brief.title = session.collected_context.project_summary.trim().slice(0, 80) || 'Project Brief';
    }
    brief = enforceNoInventedBudgetOrTimeline(brief, session.collected_context);
    brief = sanitizeBudgetSuggestions(brief, session.collected_context);
    brief = enforceApprovalGate(brief);

    session.brief = brief;
    session.state = 'awaiting_approval';
    session.pending_questions = [];
    session.messages.push({
      role: 'assistant',
      content: assistantIntro,
      timestamp: utcNowIso(),
    });
    session.updated_at = utcNowIso();
    this.repo.save(session.session_id, AGENT_TYPE, session);

    return this._buildTurnResponse(session, assistantIntro);
  }

  _buildTurnResponse(session, assistantMessage) {
    return {
      session_id: session.session_id,
      state: session.state,
      assistant_message: assistantMessage,
      clarification_questions: session.pending_questions,
      missing_dimensions: computeMissingDimensions(session.collected_context),
      collected_context: session.collected_context,
      brief: session.brief,
      ready_for_matching: session.brief?.ready_for_matching ?? false,
    };
  }
}
