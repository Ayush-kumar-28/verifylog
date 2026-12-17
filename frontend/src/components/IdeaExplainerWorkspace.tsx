import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  Bot,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  DollarSign,
  Download,
  FolderOpen,
  Layers,
  Lightbulb,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, ApiError, downloadProtectedFile } from '../lib/api';
import type {
  IdeaSessionDetail,
  IdeaSessionSummary,
  IdeaStatus,
  StructuredIdeaBrief,
} from '../types/idea';

interface IdeaExplainerWorkspaceProps {
  searchQuery: string;
  onSessionChanged?: () => void;
  onFindFreelancers?: (sessionId: string) => void;
  onBuildTeam?: (sessionId: string) => void | Promise<void>;
}

function extractApiErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    const firstDetail = err.details ? Object.values(err.details).flat()[0] : null;
    return firstDetail || err.message || fallback;
  }
  return err instanceof Error ? err.message : fallback;
}

type InspectorTab = 'blueprint' | 'milestones' | 'memory';

const IDEA_CATEGORIES = [
  'E-Commerce',
  'SaaS / Web App',
  'AI & Automation',
  'Marketplace',
  'Mobile App',
  'Internal Tool',
  'Other',
];

const STARTER_EXAMPLES = [
  {
    title: 'Clothing Store Online Shop',
    subtitle: 'E-commerce storefront with direct checkout & payments',
    category: 'E-Commerce',
    budgetHint: '',
    timelineHint: '',
    rawIdea: 'I want to build an online shopping website for my clothing store.',
  },
  {
    title: 'AI Clinic Appointment SaaS',
    subtitle: 'Patient booking, symptom intake & AI triage summary',
    category: 'AI & Automation',
    budgetHint: '$6,000 - $10,000',
    timelineHint: '6 - 8 weeks',
    rawIdea:
      'Build a web portal where small medical clinics can let patients book appointments, upload basic symptoms, and get an AI pre-visit summary before talking to the doctor.',
  },
  {
    title: 'Video Editor Marketplace',
    subtitle: 'Creator-to-editor matching with milestone escrow',
    category: 'Marketplace',
    budgetHint: '$8,000 - $15,000',
    timelineHint: '8 - 10 weeks',
    rawIdea:
      'A two-sided marketplace connecting YouTube creators with vetted short-form video editors, featuring portfolio reels and milestone escrow payments.',
  },
];

const FACT_LABELS: Record<string, string> = {
  purchaseFlow: 'Purchase Flow',
  paymentMethods: 'Payments',
  catalogScope: 'Catalog & Ops',
  targetUsers: 'Users & Roles',
  coreWorkflow: 'Core Workflow',
  monetization: 'Monetization',
  mobilePlatforms: 'Mobile Platforms',
  mobileFeatures: 'Mobile Features',
  timeline: 'Timeline',
  budget: 'Client Target Budget',
};

const STATUS_BADGE: Record<IdeaStatus, { label: string; className: string }> = {
  DRAFT: {
    label: 'Draft',
    className: 'bg-[#363B59] text-slate-300 border-[#4B5178]',
  },
  IN_DISCOVERY: {
    label: 'In Discovery',
    className: 'bg-[#00CFE8]/15 text-[#4CE4F7] border-[#00CFE8]/40',
  },
  BRIEF_READY: {
    label: 'Brief Ready',
    className: 'bg-[#FF9F43]/15 text-[#FFB976] border-[#FF9F43]/40',
  },
  READY_FOR_MATCHING: {
    label: 'Ready for Matching',
    className: 'bg-[#28C76F]/15 text-[#55E392] border-[#28C76F]/40',
  },
  APPROVED: {
    label: 'Approved Brief',
    className: 'bg-[#28C76F]/20 text-[#55E392] border-[#28C76F]/50',
  },
  ARCHIVED: {
    label: 'Archived',
    className: 'bg-[#363B59] text-slate-400 border-[#4B5178]',
  },
};

const OFF_SCOPE_QUICK_REPLY_REGEX =
  /\b(?:(?:export|download|print|save(?:\s+as)?|email|send|share|generate)\s+(?:the\s+|this\s+|my\s+)?(?:project\s+)?(?:brief|blueprint|summary|plan)(?:\s+(?:as\s+)?(?:a\s+)?(?:pdf|doc|docx|word|markdown|file))?|(?:export|download|print|generate|save)\s+(?:a\s+|the\s+)?pdf(?:\s+(?:of|for)\s+(?:the\s+)?brief)?|(?:post|publish|submit)\s+(?:this\s+)?(?:project|job)|(?:find|hire|match|invite)\s+(?:a\s+|the\s+)?freelancers?|(?:create|generate|draft)\s+(?:a\s+|the\s+)?contract)\b/i;

const APPROVED_PROJECT_QUICK_REPLIES = [
  'Refine my project idea & summary.',
  'Suggest optional features for v1.',
  'Explain Milestone 2 deliverables.',
  'Adjust the timeline or budget estimate.',
];

function formatPlatformLabel(platform: string): string {
  if (platform === 'mobile_app') return 'Mobile App';
  if (platform === 'website') return 'Website';
  return platform;
}

function renderFormattedText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={index} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={index}>{part}</span>;
  });
}

function formatBriefAsMarkdown(title: string, brief: StructuredIdeaBrief): string {
  const milestonesText = brief.suggestedMilestones
    .map(
      (m, idx) =>
        `### ${idx + 1}. ${m.title} (${m.estimatedDuration})\n**Deliverables:**\n${m.deliverables.map((d) => `- ${d}`).join('\n')}\n**Acceptance Criteria:**\n${m.acceptanceCriteria.map((a) => `- ${a}`).join('\n')}`,
    )
    .join('\n\n');

  const clientBudgetLine = brief.clientTargetBudget
    ? ` | **Client Target Budget:** ${brief.clientTargetBudget}`
    : '';

  return [
    `# ${brief.projectTitle || title}`,
    `**Platforms:** ${(brief.platforms ?? ['website']).map(formatPlatformLabel).join(' + ')} | **Clarity:** ${brief.clarityScore}% | **Market Est. Budget:** ${brief.estimatedBudgetRange}${clientBudgetLine} | **Timeline:** ${brief.estimatedTimeline}`,
    `## Summary\n${brief.summary}`,
    `## Problem Statement\n${brief.problemStatement}`,
    `## Target Users\n${brief.targetUsers.map((u) => `- ${u}`).join('\n')}`,
    `## Core Features\n${brief.coreFeatures.map((f) => `- ${f}`).join('\n')}`,
    `## Recommended Freelancer Skills\n${brief.recommendedSkills.join(', ')}`,
    `## Suggested Milestones\n${milestonesText}`,
  ].join('\n\n');
}

export function IdeaExplainerWorkspace({
  searchQuery,
  onSessionChanged,
  onFindFreelancers,
  onBuildTeam,
}: IdeaExplainerWorkspaceProps) {
  const [sessions, setSessions] = useState<IdeaSessionSummary[]>([]);
  const [activeSession, setActiveSession] = useState<IdeaSessionDetail | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingSession, setLoadingSession] = useState(false);
  const [submittingNew, setSubmittingNew] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [approvingBrief, setApprovingBrief] = useState(false);
  const [buildingTeam, setBuildingTeam] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedBrief, setCopiedBrief] = useState(false);

  // Interactive UI controls
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [activeTab, setActiveTab] = useState<InspectorTab>('blueprint');
  const [expandedMilestoneIdx, setExpandedMilestoneIdx] = useState<number>(0);

  // New idea creation form
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('E-Commerce');
  const [budgetHint, setBudgetHint] = useState('');
  const [timelineHint, setTimelineHint] = useState('');
  const [rawIdea, setRawIdea] = useState('');

  // Chat composer
  const [chatInput, setChatInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  const sessionLoadSeqRef = useRef(0);
  const chatReqSeqRef = useRef(0);

  useEffect(() => {
    activeSessionIdRef.current = activeSession?.id ?? null;
  }, [activeSession?.id]);

  const loadSessions = useCallback(async (selectId?: string) => {
    setLoadingList(true);
    try {
      const res = await apiRequest<{ sessions: IdeaSessionSummary[] }>('/ideas');
      setSessions(res.sessions);
      setError(null);
      if (selectId) {
        const detail = await apiRequest<{ session: IdeaSessionDetail }>(`/ideas/${selectId}`);
        setActiveSession(detail.session);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load idea sessions');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession?.messages.length, sendingMessage]);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.rawIdea.toLowerCase().includes(q) ||
        (s.category ?? '').toLowerCase().includes(q),
    );
  }, [sessions, searchQuery]);

  async function handleSelectSession(id: string) {
    const reqId = ++sessionLoadSeqRef.current;
    chatReqSeqRef.current += 1;
    activeSessionIdRef.current = id;
    setSendingMessage(false);
    setLoadingSession(true);
    setShowHistoryDrawer(false);
    setError(null);
    try {
      const res = await apiRequest<{ session: IdeaSessionDetail }>(`/ideas/${id}`);
      if (sessionLoadSeqRef.current !== reqId) return;
      activeSessionIdRef.current = res.session.id;
      setActiveSession(res.session);
      setExpandedMilestoneIdx(0);
    } catch (err) {
      if (sessionLoadSeqRef.current !== reqId) return;
      setError(extractApiErrorMessage(err, 'Unable to open idea session'));
    } finally {
      if (sessionLoadSeqRef.current === reqId) {
        setLoadingSession(false);
      }
    }
  }

  function handleStartNewMode() {
    sessionLoadSeqRef.current += 1;
    chatReqSeqRef.current += 1;
    activeSessionIdRef.current = null;
    setSendingMessage(false);
    setLoadingSession(false);
    setActiveSession(null);
    setShowHistoryDrawer(false);
    setError(null);
    setChatInput('');
  }

  function applyExample(example: (typeof STARTER_EXAMPLES)[number]) {
    setTitle(example.title);
    setCategory(example.category);
    setBudgetHint(example.budgetHint);
    setTimelineHint(example.timelineHint);
    setRawIdea(example.rawIdea);
  }

  async function handleCreateIdea(e: FormEvent) {
    e.preventDefault();
    if (rawIdea.trim().length < 15) {
      setError('Please describe your idea in at least 15 characters so AI can scope it.');
      return;
    }

    setSubmittingNew(true);
    setError(null);
    try {
      const res = await apiRequest<{ session: IdeaSessionDetail }>('/ideas', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim() || undefined,
          rawIdea: rawIdea.trim(),
          category,
          budgetHint: budgetHint.trim() || undefined,
          timelineHint: timelineHint.trim() || undefined,
        }),
      });
      sessionLoadSeqRef.current += 1;
      activeSessionIdRef.current = res.session.id;
      setActiveSession(res.session);
      setActiveTab('blueprint');
      setExpandedMilestoneIdx(0);
      setTitle('');
      setBudgetHint('');
      setTimelineHint('');
      setRawIdea('');
      await loadSessions();
      onSessionChanged?.();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to analyze idea'));
    } finally {
      setSubmittingNew(false);
    }
  }

  async function sendChatMessage(content: string) {
    if (!activeSession) return;
    const trimmed = content.trim();
    if (trimmed.length < 2 || sendingMessage) return;

    const msgSeq = ++chatReqSeqRef.current;
    const sessionId = activeSession.id;
    const optimisticId = `optimistic-${Date.now()}`;
    const optimisticMsg = {
      id: optimisticId,
      sessionId,
      role: 'USER' as const,
      content: trimmed,
      suggestedQuestions: [],
      createdAt: new Date().toISOString(),
    };

    setSendingMessage(true);
    setError(null);
    setChatInput('');
    setActiveSession((prev) =>
      prev && prev.id === sessionId
        ? { ...prev, messages: [...prev.messages, optimisticMsg] }
        : prev,
    );
    try {
      const res = await apiRequest<{ session: IdeaSessionDetail }>(
        `/ideas/${sessionId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ content: trimmed }),
        },
      );
      if (activeSessionIdRef.current === sessionId) {
        setActiveSession(res.session);
      }
      setSessions((prev) =>
        prev.map((item) =>
          item.id === res.session.id
            ? {
                ...item,
                title: res.session.title,
                status: res.session.status,
                approvedAt: res.session.approvedAt,
                projectMemory: res.session.projectMemory,
                structuredBrief: res.session.structuredBrief,
                aiProvider: res.session.aiProvider,
                updatedAt: res.session.updatedAt,
                _count: res.session._count,
              }
            : item,
        ),
      );
      onSessionChanged?.();
    } catch (err) {
      if (activeSessionIdRef.current === sessionId) {
        setActiveSession((prev) =>
          prev && prev.id === sessionId
            ? { ...prev, messages: prev.messages.filter((m) => m.id !== optimisticId) }
            : prev,
        );
        setError(extractApiErrorMessage(err, 'Failed to send message'));
        setChatInput(trimmed);
      }
    } finally {
      if (chatReqSeqRef.current === msgSeq) {
        setSendingMessage(false);
      }
    }
  }

  function handleComposerKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendChatMessage(chatInput);
    }
  }

  async function handleApproveBrief() {
    if (!activeSession || approvingBrief) return;
    const sessionId = activeSession.id;
    setApprovingBrief(true);
    setError(null);
    try {
      const res = await apiRequest<{ session: IdeaSessionDetail }>(
        `/ideas/${sessionId}/approve`,
        { method: 'POST' },
      );
      if (activeSessionIdRef.current === sessionId) {
        setActiveSession(res.session);
      }
      setSessions((prev) =>
        prev.map((s) =>
          s.id === res.session.id
            ? {
                ...s,
                status: res.session.status,
                approvedAt: res.session.approvedAt,
              }
            : s,
        ),
      );
      onSessionChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve brief');
    } finally {
      setApprovingBrief(false);
    }
  }

  async function handleDeleteSession(id: string) {
    setError(null);
    try {
      await apiRequest(`/ideas/${id}`, { method: 'DELETE' });
      if (activeSession?.id === id) {
        setActiveSession(null);
      }
      setSessions((prev) => prev.filter((s) => s.id !== id));
      onSessionChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete session');
    }
  }

  async function handleCopyBrief() {
    if (!activeSession?.structuredBrief) return;
    const markdown = formatBriefAsMarkdown(activeSession.title, activeSession.structuredBrief);
    try {
      await navigator.clipboard.writeText(markdown);
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 2000);
    } catch {
      setError('Unable to copy to clipboard. Please check browser permissions.');
    }
  }

  const brief = activeSession?.structuredBrief ?? null;
  const memory = activeSession?.projectMemory ?? null;
  const clientTargetBudget =
    brief?.clientTargetBudget ??
    memory?.confirmedFacts?.budget ??
    activeSession?.budgetHint ??
    null;
  const confirmedFactEntries = Object.entries(memory?.confirmedFacts ?? {}).filter(
    ([key]) => key !== 'budget',
  );
  const addedFeatures = memory?.additionalRequirements ?? [];
  const activeStatusBadge = activeSession
    ? STATUS_BADGE[activeSession.status] ?? STATUS_BADGE.IN_DISCOVERY
    : null;

  const lastAssistantMessage = useMemo(() => {
    if (!activeSession) return null;
    for (let i = activeSession.messages.length - 1; i >= 0; i--) {
      if (activeSession.messages[i].role === 'ASSISTANT') {
        return activeSession.messages[i];
      }
    }
    return null;
  }, [activeSession]);

  const visibleQuickReplies = useMemo(() => {
    const raw = lastAssistantMessage?.suggestedQuestions ?? [];
    const filtered = raw.filter(
      (prompt) =>
        !OFF_SCOPE_QUICK_REPLY_REGEX.test(prompt) &&
        !(
          !memory?.platforms?.includes('mobile_app') &&
          /^\s*(?:also\s+)?add\s+(?:a\s+)?mobile\s*app[.!?]*\s*$/i.test(prompt)
        ),
    );
    if (filtered.length > 0) return filtered;
    if (activeSession?.status === 'APPROVED' || lastAssistantMessage?.responseType === 'PROJECT_BRIEF') {
      return APPROVED_PROJECT_QUICK_REPLIES;
    }
    return [];
  }, [activeSession?.status, lastAssistantMessage, memory?.platforms]);

  return (
    <div className="space-y-4">
      {/* Studio Top Bar */}
      <div className="rounded-xl border border-white/[0.08] bg-[#131622] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="h-9 w-9 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0 text-indigo-400">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-white tracking-tight">
                Idea Explainer
              </h2>
              {activeStatusBadge && (
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${activeStatusBadge.className}`}
                >
                  {activeStatusBadge.label}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Describe your project in plain language to structure milestones, scope, and budget.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowHistoryDrawer((prev) => !prev)}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
              showHistoryDrawer
                ? 'border-[#00CFE8] bg-[#00CFE8]/15 text-[#4CE4F7]'
                : 'border-white/[0.08] bg-[#0E1019] text-slate-300 hover:border-indigo-500'
            }`}
          >
            <FolderOpen className="w-4 h-4" />
            Saved Ideas ({filteredSessions.length})
          </button>

          <button
            type="button"
            onClick={handleStartNewMode}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white shadow-[0_6px_18px_rgba(115,103,240,0.35)] transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Idea
          </button>
        </div>
      </div>

      {/* Collapsible Saved Ideas Drawer */}
      {showHistoryDrawer && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-4 shadow-2xl space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Your Saved Idea Conversations ({filteredSessions.length})
            </h3>
            <button
              type="button"
              onClick={() => setShowHistoryDrawer(false)}
              className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-[#2E324F] transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {loadingList ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-300">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
              Loading saved sessions...
            </div>
          ) : filteredSessions.length === 0 ? (
            <p className="text-xs text-slate-300 py-3">
              No saved ideas match your search yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-64 overflow-y-auto pr-1">
              {filteredSessions.map((session) => {
                const isSelected = activeSession?.id === session.id;
                const score = session.structuredBrief?.clarityScore ?? 30;
                const badge = STATUS_BADGE[session.status] ?? STATUS_BADGE.IN_DISCOVERY;
                return (
                  <div
                    key={session.id}
                    className={`rounded-xl border p-3.5 transition flex items-start justify-between gap-2 ${
                      isSelected
                        ? 'border-indigo-500 bg-[#2C3052]'
                        : 'border-white/[0.08] bg-[#0E1019] hover:border-[#636AE8]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectSession(session.id)}
                      className="text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <div className="text-[13px] font-semibold text-white truncate">
                        {session.title}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className={`rounded-full border px-2 py-0.5 font-medium ${badge.className}`}>
                          {badge.label}
                        </span>
                        <span className="text-slate-300">{score}% clarity</span>
                        <span className="text-slate-400">· {session._count?.messages ?? 2} msgs</span>
                      </div>
                    </button>
                    <button
                      type="button"
                      title="Delete idea session"
                      onClick={() => handleDeleteSession(session.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-[#FF6B6B] hover:bg-[#2E324F] transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-[#EA5455]/50 bg-[#EA5455]/15 px-4 py-3 text-xs font-medium text-[#FFD0D0]">
          {error}
        </div>
      )}

      {/* Spacious 2-Column Interactive AI Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left Column (7/12): Chat / New Idea Workspace */}
        <section className="lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#131622] flex flex-col min-h-[480px] lg:h-[calc(100vh-13rem)] shadow-sm overflow-hidden">
          {loadingSession ? (
            <div className="flex-1 flex items-center justify-center gap-2.5 text-sm text-slate-300">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
              Loading your conversation...
            </div>
          ) : !activeSession ? (
            <form onSubmit={handleCreateIdea} className="p-5 sm:p-6 space-y-3.5 overflow-y-auto flex-1">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[#00CFE8]" />
                    Explain Your Project Idea
                  </h3>
                  <p className="text-[13px] text-slate-300">
                    Write in simple English. AI will ask one focused question at a time and build your blueprint live.
                  </p>
                </div>
              </div>

              {/* Quick Resume Recent Sessions (if any) */}
              {sessions.length > 0 && (
                <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-3.5 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Continue a Recent Idea
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {sessions.slice(0, 3).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => handleSelectSession(s.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#252942] hover:border-[#00CFE8] px-3 py-1.5 text-xs font-medium text-white transition cursor-pointer"
                      >
                        <Lightbulb className="w-3.5 h-3.5 text-[#00CFE8]" />
                        <span className="max-w-[190px] truncate">{s.title}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Interactive Starter Cards */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-300">
                  Or pick a starter example:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {STARTER_EXAMPLES.map((ex) => (
                    <button
                      key={ex.title}
                      type="button"
                      onClick={() => applyExample(ex)}
                      className="text-left rounded-xl border border-[#3E446B] bg-[#0E1019] hover:border-indigo-500 hover:bg-[#232742] p-3 transition cursor-pointer group"
                    >
                      <div className="text-xs font-semibold text-white group-hover:text-[#B8B2FF] transition">
                        {ex.title}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1 leading-snug">
                        {ex.subtitle}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#D6DAF2] mb-1.5">
                    Project Name (optional)
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. UrbanThread Store"
                    className="w-full rounded-xl border border-white/[0.08] bg-[#191C2E] px-3.5 py-2.5 text-[13px] text-white placeholder:text-[#7E84A6] focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#D6DAF2] mb-1.5">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#191C2E] px-3.5 py-2.5 text-[13px] text-white focus:border-indigo-500 focus:outline-none"
                  >
                    {IDEA_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#D6DAF2] mb-1.5">
                  Describe Your Idea <span className="text-[#FF6B6B]">*</span>
                </label>
                <textarea
                  rows={3}
                  value={rawIdea}
                  onChange={(e) => setRawIdea(e.target.value)}
                  placeholder="e.g. I want to build an online shopping website for my clothing store."
                  className="w-full resize-none rounded-xl border border-white/[0.08] bg-[#191C2E] px-4 py-2.5 text-[13.5px] text-white placeholder:text-[#7E84A6] focus:border-indigo-500 focus:outline-none leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#D6DAF2] mb-1.5">
                    Budget Hint (optional)
                  </label>
                  <input
                    type="text"
                    value={budgetHint}
                    onChange={(e) => setBudgetHint(e.target.value)}
                    placeholder="Leave blank to decide in chat"
                    className="w-full rounded-xl border border-white/[0.08] bg-[#191C2E] px-3.5 py-2.5 text-[13px] text-white placeholder:text-[#7E84A6] focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#D6DAF2] mb-1.5">
                    Timeline Hint (optional)
                  </label>
                  <input
                    type="text"
                    value={timelineHint}
                    onChange={(e) => setTimelineHint(e.target.value)}
                    placeholder="Leave blank to decide in chat"
                    className="w-full rounded-xl border border-white/[0.08] bg-[#191C2E] px-3.5 py-2.5 text-[13px] text-white placeholder:text-[#7E84A6] focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-xs text-slate-400">
                  Your scoping answers are saved automatically as you refine the brief
                </span>
                <button
                  type="submit"
                  disabled={submittingNew}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 px-5 py-2.5 text-[13px] font-medium text-white transition-colors cursor-pointer"
                >
                  {submittingNew ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Starting Discovery...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      Start AI Discovery
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Active Chat Header */}
              <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#202338] flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[15px] font-bold text-white truncate">
                      {activeSession.title}
                    </h3>
                    <span className="rounded-md bg-[#2E3352] border border-white/[0.08] px-2 py-0.5 text-[10.5px] font-medium text-indigo-200">
                      {activeSession.aiProvider}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {memory?.platforms?.map(formatPlatformLabel).join(' + ') || 'Website'} ·{' '}
                    {memory?.missingKeys?.length
                      ? `${memory.missingKeys.length} question${memory.missingKeys.length === 1 ? '' : 's'} remaining`
                      : 'All core requirements clarified'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(activeSession.status === 'APPROVED' ||
                    activeSession.status === 'READY_FOR_MATCHING') &&
                    onFindFreelancers && (
                    <button
                      type="button"
                      onClick={() => onFindFreelancers(activeSession.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white shadow-[0_4px_14px_rgba(115,103,240,0.35)] transition cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5" />
                      Find Freelancers
                    </button>
                  )}
                  {(activeSession.status === 'APPROVED' ||
                    activeSession.status === 'READY_FOR_MATCHING') &&
                    onBuildTeam && (
                    <button
                      type="button"
                      disabled={buildingTeam}
                      onClick={async () => {
                        setBuildingTeam(true);
                        try {
                          await Promise.resolve(onBuildTeam(activeSession.id));
                        } finally {
                          setBuildingTeam(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#00CFE8]/45 bg-[#00CFE8]/15 hover:bg-[#00CFE8]/25 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-[#4CE4F7] transition cursor-pointer"
                    >
                      {buildingTeam ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Layers className="w-3.5 h-3.5" />
                      )}
                      Make a Team
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleApproveBrief}
                    disabled={
                      approvingBrief ||
                      activeSession.status === 'APPROVED' ||
                      activeSession.status === 'READY_FOR_MATCHING'
                    }
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                      activeSession.status === 'APPROVED' ||
                      activeSession.status === 'READY_FOR_MATCHING'
                        ? 'bg-[#28C76F]/20 text-[#55E392] border border-[#28C76F]/50 cursor-default'
                        : 'bg-[#28C76F] hover:bg-[#22B362] text-[#0D1F15] shadow-[0_4px_14px_rgba(40,199,111,0.3)]'
                    }`}
                  >
                    {approvingBrief ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    {activeSession.status === 'APPROVED' ||
                    activeSession.status === 'READY_FOR_MATCHING'
                      ? 'Brief Approved'
                      : 'Approve Brief'}
                  </button>
                </div>
              </div>

              {/* Chat Message Thread */}
              <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-[#1E2134]/60">
                {activeSession.messages.map((msg) => {
                  const isUser = msg.role === 'USER';
                  return (
                    <div
                      key={msg.id}
                      className={`flex items-start gap-3 ${
                        isUser ? 'flex-row-reverse' : 'flex-row'
                      }`}
                    >
                      <div
                        className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 shadow-sm ${
                          isUser
                            ? 'bg-indigo-600 text-white'
                            : 'bg-[#172838] border border-[#00CFE8]/50 text-[#4CE4F7]'
                        }`}
                      >
                        {isUser ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                      </div>

                      <div
                        className={`max-w-[84%] space-y-1.5 flex flex-col ${
                          isUser ? 'items-end' : 'items-start'
                        }`}
                      >
                        {!isUser && msg.responseType && (
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                                msg.responseType === 'PROJECT_BRIEF'
                                  ? 'bg-[#28C76F]/15 text-[#55E392] border-[#28C76F]/40'
                                  : 'bg-[#00CFE8]/15 text-[#4CE4F7] border-[#00CFE8]/40'
                              }`}
                            >
                              {msg.responseType === 'PROJECT_BRIEF'
                                ? 'Project Brief'
                                : 'Next Question'}
                            </span>
                            {msg.questionKey && (
                              <span className="text-[11px] font-medium text-slate-300">
                                {FACT_LABELS[msg.questionKey] ?? msg.questionKey}
                              </span>
                            )}
                          </div>
                        )}

                        <div
                          className={`rounded-2xl px-4 py-3 text-[13.5px] leading-relaxed whitespace-pre-wrap shadow-sm ${
                            isUser
                              ? 'bg-gradient-to-br from-[#7367F0] to-[#6153E6] text-white rounded-tr-sm'
                              : 'bg-[#272B45] border border-[#3F456B] text-[#F1F3FF] rounded-tl-sm'
                          }`}
                        >
                          {renderFormattedText(msg.content)}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {sendingMessage && (
                  <div className="flex items-start gap-3">
                    <div className="h-8 w-8 rounded-full bg-[#172838] border border-[#00CFE8]/50 text-[#4CE4F7] flex items-center justify-center shrink-0">
                      <Bot className="w-4 h-4" />
                    </div>
                    <div className="rounded-2xl rounded-tl-sm bg-[#272B45] border border-[#3F456B] px-4 py-3 text-[13px] text-slate-300 flex items-center gap-2.5">
                      <Loader2 className="w-4 h-4 animate-spin text-[#4CE4F7]" />
                      Updating Project Memory & blueprint...
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Interactive Quick Replies & Chat Composer */}
              <div className="border-t border-white/[0.08] bg-[#202338] p-4 space-y-3 shrink-0">
                <div className="flex flex-wrap gap-2">
                  {visibleQuickReplies.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={sendingMessage}
                      onClick={() => sendChatMessage(prompt)}
                      className="rounded-xl border border-white/[0.08] bg-[#0E1019] hover:border-indigo-500 hover:bg-indigo-600/15 px-3 py-1.5 text-xs font-medium text-[#E2E5FA] transition cursor-pointer disabled:opacity-50"
                    >
                      {prompt}
                    </button>
                  ))}
                  {!memory?.platforms?.includes('mobile_app') && (
                    <button
                      type="button"
                      disabled={sendingMessage}
                      onClick={() => sendChatMessage('Also add a mobile app.')}
                      className="rounded-xl border border-dashed border-[#00CFE8]/60 bg-[#0E1019] hover:bg-[#00CFE8]/15 px-3 py-1.5 text-xs font-medium text-[#4CE4F7] transition cursor-pointer disabled:opacity-50"
                    >
                      + Also add a mobile app
                    </button>
                  )}
                </div>

                <div className="flex items-end gap-2.5">
                  <textarea
                    rows={2}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    placeholder="Type your answer, add a feature, or update budget/timeline... (Enter to send)"
                    className="flex-1 resize-none rounded-xl border border-white/[0.08] bg-[#171A2B] px-4 py-2.5 text-[13.5px] text-white placeholder:text-[#848AA8] focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={sendingMessage || chatInput.trim().length < 2}
                    onClick={() => sendChatMessage(chatInput)}
                    className="h-11 w-11 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white flex items-center justify-center shrink-0 shadow-[0_4px_14px_rgba(115,103,240,0.35)] transition cursor-pointer"
                    title="Send message"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </>
          )}
        </section>

        {/* Right Column (5/12): Clean Tabbed Project Inspector */}
        <section className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#131622] flex flex-col min-h-[480px] lg:h-[calc(100vh-13rem)] shadow-sm overflow-hidden">
          {/* Inspector Header */}
          <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#202338] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#8B80FF]" />
              <h3 className="text-[15px] font-bold text-white">Live Blueprint</h3>
            </div>
            {brief && (
              <div className="flex items-center gap-2">
                {activeSession && (
                  <button
                    type="button"
                    onClick={() =>
                      void downloadProtectedFile(
                        `/ideas/${activeSession.id}/pdf`,
                        `verifylog-brief-${activeSession.id.slice(-6)}.pdf`,
                      ).catch((err) =>
                        setError(err instanceof Error ? err.message : 'Failed to export brief PDF'),
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 hover:bg-indigo-500/25 px-3 py-1.5 text-xs font-medium text-indigo-200 hover:text-white transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export PDF
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCopyBrief}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#191C2E] hover:border-indigo-500 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition cursor-pointer"
                >
                  {copiedBrief ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#55E392]" />
                      Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Brief
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {!brief ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
              <div className="h-14 w-14 rounded-2xl bg-[#1C2138] border border-white/[0.08] flex items-center justify-center">
                <ShieldCheck className="w-7 h-7 text-[#4CE4F7]" />
              </div>
              <h4 className="text-sm font-bold text-white">
                Your Interactive Blueprint Will Appear Here
              </h4>
              <p className="text-xs text-slate-300 leading-relaxed max-w-xs">
                As you answer each question in chat, confirmed decisions are stored in Project Memory and turned into clear features, skills, and verifiable milestones.
              </p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0">
              {/* Top Always-Visible KPI Strip */}
              <div className="p-4 border-b border-white/[0.08] bg-[#1E2135] space-y-3 shrink-0">
                {/* Clarity Score */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-300">Scope Clarity</span>
                    <span className="font-bold text-[#55E392]">{brief.clarityScore}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#2E3352] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#7367F0] via-[#00CFE8] to-[#28C76F] transition-all duration-300"
                      style={{ width: `${brief.clarityScore}%` }}
                    />
                  </div>
                </div>

                {/* Budget & Timeline KPI Cards */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-white/[0.08] bg-[#252942] px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-1.5 text-[11px] font-semibold text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <DollarSign className="w-3.5 h-3.5 text-[#55E392]" />
                        Est. Budget
                      </span>
                      <span className="text-[10px] font-medium text-[#55E392]/90">Market</span>
                    </div>
                    <div className="mt-1 text-[13.5px] font-bold text-white truncate" title={brief.estimatedBudgetRange}>
                      {brief.estimatedBudgetRange}
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-[#252942] px-3.5 py-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                      <Clock className="w-3.5 h-3.5 text-[#4CE4F7]" />
                      Est. Timeline
                    </div>
                    <div className="mt-1 text-[13.5px] font-bold text-white truncate" title={brief.estimatedTimeline}>
                      {brief.estimatedTimeline}
                    </div>
                  </div>
                </div>

                {/* Interactive Inspector Tabs */}
                <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#16192A] p-1 border border-[#353A5C]">
                  <button
                    type="button"
                    onClick={() => setActiveTab('blueprint')}
                    className={`rounded-lg py-1.5 px-2 text-xs font-semibold transition cursor-pointer ${
                      activeTab === 'blueprint'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Features ({brief.coreFeatures.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('milestones')}
                    className={`rounded-lg py-1.5 px-2 text-xs font-semibold transition cursor-pointer ${
                      activeTab === 'milestones'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Milestones ({brief.suggestedMilestones.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('memory')}
                    className={`rounded-lg py-1.5 px-2 text-xs font-semibold transition cursor-pointer ${
                      activeTab === 'memory'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Memory ({confirmedFactEntries.length + addedFeatures.length + (clientTargetBudget ? 1 : 0)})
                  </button>
                </div>
              </div>

              {/* Scrollable Tab Content */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                {activeTab === 'blueprint' && (
                  <>
                    {/* Summary & Problem Statement */}
                    <div className="rounded-xl border border-white/[0.08] bg-[#1D2034] p-4 space-y-2.5">
                      <div className="space-y-1">
                        <div className="text-xs font-bold text-[#C6C1FF]">Project Summary</div>
                        <p className="text-[13px] text-[#E9ECFF] leading-relaxed">{brief.summary}</p>
                      </div>
                      {brief.problemStatement && (
                        <div className="pt-2 border-t border-[#2E3352] space-y-1">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Problem Statement
                          </div>
                          <p className="text-xs text-slate-300 leading-relaxed">
                            {brief.problemStatement}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Target Users */}
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#D6DAF2]">
                        <Target className="w-3.5 h-3.5 text-[#FFB976]" />
                        Target Users
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {brief.targetUsers.map((u) => (
                          <span
                            key={u}
                            className="rounded-lg bg-[#1D2034] border border-white/[0.08] px-3 py-1 text-xs font-medium text-white"
                          >
                            {u}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Core Features */}
                    <div className="space-y-2">
                      <div className="text-xs font-bold text-[#D6DAF2]">
                        Core Features ({brief.coreFeatures.length})
                      </div>
                      <ul className="space-y-2">
                        {brief.coreFeatures.map((feat) => {
                          const isAddedLate = addedFeatures.includes(feat);
                          return (
                            <li
                              key={feat}
                              className="flex items-start justify-between gap-2.5 rounded-xl bg-[#1D2034] border border-white/[0.08] px-3.5 py-2.5 text-[13px] text-[#F1F3FF]"
                            >
                              <span className="flex items-start gap-2.5">
                                <CheckCircle2 className="w-4 h-4 text-[#8B80FF] shrink-0 mt-0.5" />
                                <span>{feat}</span>
                              </span>
                              {isAddedLate && (
                                <span className="shrink-0 rounded-full bg-[#28C76F]/20 border border-[#28C76F]/40 px-2 py-0.5 text-[10px] font-semibold text-[#55E392]">
                                  Added
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    {/* Recommended Skills */}
                    <div className="space-y-2">
                      <div className="text-xs font-bold text-[#D6DAF2]">
                        Recommended Freelancer Skills
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {brief.recommendedSkills.map((skill) => (
                          <span
                            key={skill}
                            className="rounded-full bg-indigo-600/20 border border-indigo-500/45 px-3 py-1 text-xs font-medium text-[#DDD8FF]"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {activeTab === 'milestones' && (
                  <div className="space-y-3">
                    {brief.suggestedMilestones.map((ms, idx) => {
                      const isExpanded = expandedMilestoneIdx === idx;
                      return (
                        <div
                          key={`${ms.title}-${idx}`}
                          className="rounded-xl border border-white/[0.08] bg-[#1D2034] overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedMilestoneIdx((prev) => (prev === idx ? -1 : idx))
                            }
                            className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#242842] transition cursor-pointer"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-[#8B80FF] shrink-0" />
                              ) : (
                                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                              )}
                              <span className="text-[13px] font-semibold text-white truncate">
                                {ms.title}
                              </span>
                            </span>
                            <span className="shrink-0 rounded-md bg-[#2B3050] border border-white/[0.08] px-2.5 py-0.5 text-[11px] font-semibold text-[#4CE4F7]">
                              {ms.estimatedDuration}
                            </span>
                          </button>

                          {isExpanded && (
                            <div className="px-4 pb-4 pt-2 border-t border-[#323759] space-y-3 text-xs">
                              <div className="space-y-1.5">
                                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                                  Deliverables
                                </div>
                                {ms.deliverables.map((d, dIdx) => (
                                  <div key={`${d}-${dIdx}`} className="text-[#E9ECFF] leading-relaxed">
                                    • {d}
                                  </div>
                                ))}
                              </div>
                              <div className="space-y-1.5 pt-2 border-t border-[#2E3352]">
                                <div className="text-[11px] font-bold uppercase tracking-wider text-[#55E392]">
                                  Verifiable Acceptance Criteria
                                </div>
                                {ms.acceptanceCriteria.map((a, aIdx) => (
                                  <div key={`${a}-${aIdx}`} className="text-[#B8F2D1] leading-relaxed">
                                    ✓ {a}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {activeTab === 'memory' && (
                  <div className="space-y-4">
                    {/* Active Platforms */}
                    <div className="rounded-xl border border-white/[0.08] bg-[#1D2034] p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4CE4F7]">
                          <Brain className="w-4 h-4" />
                          Active Platforms
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {(memory?.platforms ?? ['website']).map((platform) => (
                            <span
                              key={platform}
                              className="rounded-lg bg-indigo-600/25 border border-indigo-500/50 px-2.5 py-0.5 text-xs font-semibold text-[#E2DFFF]"
                            >
                              {formatPlatformLabel(platform)}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Client Target Budget (Saved for Freelancer Matching Agent) */}
                    <div className="rounded-xl border border-white/[0.08] bg-[#1D2034] p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#55E392]">
                          <DollarSign className="w-3.5 h-3.5" />
                          Client Target Budget
                        </span>
                        <span className="text-xs font-bold text-white">
                          {clientTargetBudget || 'Not specified yet'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Saved separately for the Freelancer Matching agent; Est. Budget above always shows the independent market estimate.
                      </p>
                    </div>

                    {/* Confirmed Decisions */}
                    <div className="rounded-xl border border-white/[0.08] bg-[#1D2034] p-4 space-y-2.5">
                      <div className="text-xs font-bold text-[#D6DAF2]">
                        Confirmed Requirements
                      </div>
                      {confirmedFactEntries.length === 0 ? (
                        <p className="text-xs text-slate-300">
                          Waiting for your first answer in chat...
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {confirmedFactEntries.map(([key, value]) => (
                            <div
                              key={key}
                              className="flex items-start justify-between gap-3 rounded-lg bg-[#252942] border border-[#383E63] px-3 py-2 text-xs"
                            >
                              <span className="font-medium text-slate-300 shrink-0">
                                {FACT_LABELS[key] ?? key}
                              </span>
                              <span className="text-white font-semibold text-right">{value}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Added Late-Stage Features */}
                    {addedFeatures.length > 0 && (
                      <div className="rounded-xl border border-[#28C76F]/40 bg-[#172826] p-4 space-y-2">
                        <div className="text-xs font-bold text-[#55E392]">
                          Added Features ({addedFeatures.length})
                        </div>
                        {addedFeatures.map((req) => (
                          <div key={req} className="text-xs text-[#E3FFF0]">
                            + {req}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Excluded Features */}
                    {(memory?.excludedFeatures?.length ?? 0) > 0 && (
                      <div className="rounded-xl border border-[#EA5455]/35 bg-[#2A1D24] p-4 space-y-2">
                        <div className="text-xs font-bold text-[#FF8585]">
                          Excluded From Scope ({memory!.excludedFeatures!.length})
                        </div>
                        {memory!.excludedFeatures!.map((ex) => (
                          <div key={ex} className="text-xs text-[#FFD7D7]">
                            − {ex}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Pending Questions */}
                    {memory && memory.missingKeys.length > 0 && (
                      <div className="rounded-xl border border-white/[0.08] bg-[#1D2034] p-4 space-y-2">
                        <div className="text-xs font-bold text-[#FFB976]">
                          Still To Clarify ({memory.missingKeys.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {memory.missingKeys.map((k) => (
                            <span
                              key={k}
                              className="rounded-lg bg-[#2A2E4B] border border-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-[#D6DAF2]"
                            >
                              {FACT_LABELS[k] ?? k}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Adaptive AI Intelligence & Smart Recommendations */}
                    {memory?.learningState && (
                      <div className="rounded-xl border border-indigo-500/40 bg-[#1B1E36] p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-200">
                            <Sparkles className="w-3.5 h-3.5 text-[#8B80FF]" />
                            Adaptive AI Learning
                          </span>
                          <span className="rounded-full bg-indigo-600/25 border border-indigo-500/50 px-2.5 py-0.5 text-[11px] font-semibold text-[#E2DFFF]">
                            IQ {memory.learningState.intelligenceScore}% · Turn {memory.learningState.turnCount}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-300">
                          <span className="rounded-md bg-[#252942] border border-white/[0.08] px-2 py-0.5">
                            Style: {memory.learningState.communicationStyle}
                          </span>
                          {memory.learningState.pastSessionsLearned > 0 && (
                            <span className="rounded-md bg-[#252942] border border-white/[0.08] px-2 py-0.5">
                              {memory.learningState.pastSessionsLearned} past project
                              {memory.learningState.pastSessionsLearned === 1 ? '' : 's'} learned
                            </span>
                          )}
                          {memory.learningState.inferredPriorities.map((p) => (
                            <span
                              key={p}
                              className="rounded-md bg-[#00CFE8]/15 border border-[#00CFE8]/35 px-2 py-0.5 text-[#4CE4F7]"
                            >
                              {p}
                            </span>
                          ))}
                        </div>

                        {memory.learningState.proactiveRecommendations.length > 0 && (
                          <div className="space-y-1.5 pt-1 border-t border-[#2E3352]">
                            <div className="text-[11px] font-semibold text-slate-300">
                              Smart Suggestions (click to add)
                            </div>
                            <div className="flex flex-col gap-1.5">
                              {memory.learningState.proactiveRecommendations.map((rec) => (
                                <button
                                  key={rec}
                                  type="button"
                                  disabled={sendingMessage}
                                  onClick={() => sendChatMessage(`Add: ${rec}`)}
                                  className="text-left rounded-lg border border-[#3E446B] bg-[#242844] hover:border-indigo-500 hover:bg-indigo-600/15 px-3 py-1.5 text-[11.5px] text-[#E9ECFF] transition cursor-pointer disabled:opacity-50"
                                >
                                  + {rec}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
