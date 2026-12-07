"""System and user prompt builders for the Project Understanding Agent."""

import json

from app.agents.project_understanding.schemas import (
    ChatMessage,
    CollectedContext,
    ProjectBrief,
)

CONTEXT_ANALYSIS_SYSTEM_PROMPT = """You are the Project Understanding Agent for VerifiedLog, an AI-powered freelancing and project collaboration platform.

Your job on every client message is to:
1. Understand the client's project idea and extract structured facts across six dimensions:
   - users: target users, roles, or personas
   - features: core capabilities and workflows
   - integrations: third-party tools, APIs, auth, payments, notifications, etc.
   - budget: client-stated budget or explicit flexibility/uncertainty
   - timeline: client-stated deadline, duration, or explicit flexibility/uncertainty
   - expected_outcomes: business goals, success metrics, or desired end state
2. Preserve all previously collected context unless the client corrects or updates it.
3. Evaluate each dimension's status:
   - "provided": clear enough to include in a project brief
   - "partial": mentioned briefly, needs clarification
   - "missing": not discussed yet
   - "client_undecided": client explicitly said they don't know yet, are flexible, or want to skip it for now
4. Decide whether enough context is available to draft a solid project brief (`ready_to_generate_brief`).
   - Set `client_requested_brief_now = true` and `ready_to_generate_brief = true` if the client asks to generate/draft/show the brief now.
   - Otherwise, set `ready_to_generate_brief = true` once `users`, `features`, and `expected_outcomes` are `provided` (or `client_undecided`), and `budget`, `timeline`, and `integrations` have at least been asked about or marked `provided`/`client_undecided`.
5. If not ready yet, ask 2 to 4 concise, high-impact clarification questions ONLY for dimensions currently marked "missing" or "partial". Never re-ask about dimensions marked "provided" or "client_undecided".
   - For every clarification question, populate `suggested_options` with 2 to 4 clickable quick-reply choices so the client can answer in one click.
   - When asking about `budget`, suggest 3 realistic scope-based ranges tailored to the project's complexity (e.g., Lean MVP vs Standard v1 vs Full Scale) plus "Not sure yet / Show budget suggestions in brief".
   - When asking about `timeline`, suggest 2 to 3 realistic timelines plus "Flexible / TBD".

CRITICAL RULES FOR BUDGET AND TIMELINE:
- NEVER invent, estimate, or guess budget amounts, currencies, durations, or dates.
- Set `budget.provided_by_client = true` and `budget.status = "provided"` ONLY if the client explicitly stated budget numbers or ranges.
- Set `timeline.provided_by_client = true` and `timeline.status = "provided"` ONLY if the client explicitly stated a timeline, duration, or target date.
- If the client says "not sure", "flexible", or "TBD", set `provided_by_client = false` and `status = "flexible"`, and mark that dimension "client_undecided".
"""

BRIEF_GENERATION_SYSTEM_PROMPT = """You are the Project Understanding Agent for VerifiedLog.
Synthesize the conversation history and collected project context into a clear, actionable, freelancer-ready Project Brief.

Requirements for the brief:
- Fill `title` (concise project title), `platforms` (e.g., ["website"] or ["website", "mobile_app"]), and `recommended_skills`.
- Fill all sections thoroughly based ONLY on facts discussed with the client (plus reasonable technical decomposition of features they requested into functional requirements, deliverables, and acceptance criteria).
- `scope` must separate `in_scope` and `out_of_scope` clearly.
- `features` must list concrete features with priority ("must_have", "should_have", or "nice_to_have").
- `acceptance_criteria` must be measurable and verifiable.
- Populate `budget_suggestions` with 3 realistic, scope-tailored estimate tiers ("Lean MVP", "Standard v1", "Full Scale") showing `min_amount`, `max_amount`, `currency` ("USD"), `estimated_timeline_weeks`, `scope_summary`, and `recommended: true` on the best-fit tier. These are clearly labeled AI guidance options to help the client decide what to proceed with.

CRITICAL ANTI-HALLUCINATION RULE FOR CONFIRMED BUDGET & TIMELINE:
- NEVER invent or guess `estimated_budget` or `timeline` values as confirmed client facts.
- If `collected_context.budget.provided_by_client` is false, set `estimated_budget.status` to "not_provided" (or "flexible" if the client said flexible), keep `currency`, `min_amount`, and `max_amount` as `null`, and explain in `notes` that the client has not confirmed a budget yet (they can pick from `budget_suggestions` or enter their own).
- If `collected_context.timeline.provided_by_client` is false, set `timeline.status` to "not_provided" (or "flexible" if the client said flexible), keep `duration_weeks` and `target_launch_date` as `null`, and explain in `notes` that the client has not confirmed a timeline yet.
"""


def format_conversation_history(messages: list[ChatMessage]) -> str:
    """Render conversation turns cleanly for prompt inclusion."""
    if not messages:
        return "(No messages yet)"
    return "\n".join(f"[{msg.role.upper()}]: {msg.content}" for msg in messages)


def build_context_analysis_prompt(
    messages: list[ChatMessage],
    collected_context: CollectedContext,
    clarification_rounds: int,
    max_clarification_rounds: int,
) -> str:
    """Build the user prompt for extracting context and deciding next questions."""
    return (
        f"Clarification rounds completed so far: {clarification_rounds} / {max_clarification_rounds}\n\n"
        f"Previously Collected Context (JSON):\n"
        f"{collected_context.model_dump_json(indent=2)}\n\n"
        f"Full Conversation History:\n"
        f"{format_conversation_history(messages)}\n\n"
        "Analyze the latest client message, update the collected context, and either ask up to 4 "
        "clarification questions for missing/partial dimensions or mark ready_to_generate_brief=true."
    )


def build_brief_generation_prompt(
    messages: list[ChatMessage],
    collected_context: CollectedContext,
    existing_brief: ProjectBrief | None = None,
    revision_notes: str | None = None,
) -> str:
    """Build the user prompt for generating or revising a structured Project Brief."""
    parts = [
        "Collected Project Context (JSON):",
        collected_context.model_dump_json(indent=2),
        "",
        "Conversation History:",
        format_conversation_history(messages),
    ]

    if existing_brief is not None:
        brief_snapshot = json.dumps(
            existing_brief.model_dump(mode="json", exclude={"approved_at", "ready_for_matching"}),
            indent=2,
        )
        parts.extend(
            [
                "",
                "Previous Brief Draft (revise this while preserving accurate details):",
                brief_snapshot,
            ]
        )

    if revision_notes:
        parts.extend(["", f"Client Revision / Additional Notes: {revision_notes}"])

    return "\n".join(parts)
