import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, CheckCircle2, Clock3, FileText, LoaderCircle, Save, Sparkles, Wand2
} from "lucide-react";
import { PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer, Tooltip } from "recharts";
import { api, getApiErrorMessage } from "../api";
import { confirmAssessmentStart, requestAssessmentFullscreen, useAssessmentGuard } from "../assessmentGuard";
import { AppShell } from "../components/Shell";
import { ConfirmModal, PageTransition, ProgressRing, StatusPill } from "../components/ui";
import { showSuccessAlert } from "../feedback";

type AssessmentSummary = {
  id: string;
  title: string;
  description: string;
  instructions: string;
  durationMinutes: number;
  totalMarks: number;
  startAt: string | null;
  endAt: string | null;
  maxAttempts: number;
  status: string;
  attempts: Array<{
    id: string;
    attemptNumber: number;
    status: "IN_PROGRESS" | "SUBMITTED" | "EXPIRED";
    startedAt: string;
    deadlineAt: string;
    submittedAt: string | null;
    evaluation: {
      status: string;
      finalTotalScore: number | null;
      maximumMarks: number;
      overallGrade: string | null;
      resultsPublished: boolean;
    } | null;
  }>;
};

type ActiveAttempt = {
  attemptId: string;
  attemptNumber: number;
  status: string;
  startedAt: string;
  deadlineAt: string;
  draftPrompt: string;
  assessment: {
    id: string;
    title: string;
    description: string;
    instructions: string;
    durationMinutes: number;
    totalMarks: number;
    allowLateSubmission: boolean;
  };
  scenario: {
    id: string;
    title: string;
    category: string;
    difficulty: string;
    problemDescription: string;
    backgroundInfo: string;
    realWorldContext: string;
    stakeholders: string;
    availableData: string;
    constraints: string;
  };
};

export function PromptAssessmentListPage() {
  const [assessments, setAssessments] = useState<AssessmentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get<AssessmentSummary[]>("/prompt-assessments")
      .then(({ data }) => setAssessments(data))
      .catch((err) => setError(getApiErrorMessage(err, "Unable to load prompt assessments")))
      .finally(() => setLoading(false));
  }, []);

  return (
    <AppShell>
      <PageTransition>
        <div className="mx-auto max-w-5xl">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[.16em] text-indigo-600 dark:text-indigo-400">
                <Sparkles size={13} /> AI Prompt Engineering
              </p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#12223d] dark:text-white">
                Prompt Engineering Assessments
              </h1>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                Design structured, tool-aware, token-efficient AI prompts for real-world scenarios.
              </p>
            </div>
          </div>

          {error && (
            <div role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-500/15 dark:text-red-300">
              {error}
            </div>
          )}

          {loading ? (
            <div className="mt-8 grid min-h-40 place-items-center text-sm text-slate-500">
              <span className="inline-flex items-center gap-2"><LoaderCircle size={18} className="animate-spin" /> Loading assessments...</span>
            </div>
          ) : assessments.length ? (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {assessments.map((a) => {
                const inProgress = a.attempts.find((at) => at.status === "IN_PROGRESS");
                const latestDone = a.attempts.find((at) => at.status !== "IN_PROGRESS");
                const canStartMore = a.attempts.length < a.maxAttempts && !inProgress;

                return (
                  <article key={a.id} className="card-interactive flex flex-col justify-between p-6">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <StatusPill tone="indigo">{a.totalMarks} marks</StatusPill>
                        <StatusPill tone="cyan"><Clock3 size={12} /> {a.durationMinutes} min</StatusPill>
                      </div>
                      <h2 className="mt-4 text-lg font-bold text-[#12223d] dark:text-white">{a.title}</h2>
                      {a.description && (
                        <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{a.description}</p>
                      )}
                      <p className="mt-3 text-xs text-slate-400">
                        Attempts: {a.attempts.length}/{a.maxAttempts}
                        {latestDone?.evaluation?.finalTotalScore !== null && latestDone?.evaluation?.finalTotalScore !== undefined
                          ? ` · Latest score: ${latestDone.evaluation.finalTotalScore}/100 (${latestDone.evaluation.overallGrade})`
                          : ""}
                      </p>
                    </div>

                    <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                      {inProgress && (
                        <Link to={`/prompt-assessments/${a.id}`} className="button-primary !rounded-xl !px-4 !py-2.5 text-xs">
                          Continue Attempt <ArrowRight size={14} />
                        </Link>
                      )}
                      {canStartMore && (
                        <Link to={`/prompt-assessments/${a.id}`} className="button-primary !rounded-xl !px-4 !py-2.5 text-xs">
                          Start Test <ArrowRight size={14} />
                        </Link>
                      )}
                      {latestDone && (
                        <Link to={`/prompt-assessments/attempts/${latestDone.id}/result`} className="button-secondary !rounded-xl !px-4 !py-2.5 text-xs">
                          View Result
                        </Link>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="card mt-6 p-8 text-center text-sm text-slate-500">
              No Prompt Engineering Assessments are currently published.
            </div>
          )}
        </div>
      </PageTransition>
    </AppShell>
  );
}

export function PromptAssessmentWorkspacePage() {
  const { assessmentId = "" } = useParams();
  const navigate = useNavigate();
  const [assessmentInfo, setAssessmentInfo] = useState<AssessmentSummary | null>(null);
  const [attempt, setAttempt] = useState<ActiveAttempt | null>(null);
  const [promptText, setPromptText] = useState("");
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const submittedRef = useRef(false);
  const latestPromptRef = useRef("");

  useEffect(() => {
    latestPromptRef.current = promptText;
  }, [promptText]);

  useEffect(() => {
    let active = true;
    api
      .get<AssessmentSummary[]>("/prompt-assessments")
      .then(({ data }) => {
        if (!active) return;
        const found = data.find((item) => item.id === assessmentId) || null;
        if (!found) {
          setError("Prompt assessment not found or unavailable.");
        } else {
          setAssessmentInfo(found);
        }
      })
      .catch((err) => {
        if (active) setError(getApiErrorMessage(err, "Unable to load prompt assessment"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [assessmentId]);

  const startInFullscreen = async () => {
    if (!(await confirmAssessmentStart())) return;
    setStarting(true);
    setError("");
    requestAssessmentFullscreen();
    try {
      const { data } = await api.post<ActiveAttempt>(`/prompt-assessments/${assessmentId}/start`);
      setAttempt(data);
      setPromptText(data.draftPrompt || "");
      latestPromptRef.current = data.draftPrompt || "";
      submittedRef.current = false;
      const secs = Math.max(0, Math.ceil((new Date(data.deadlineAt).getTime() - Date.now()) / 1000));
      setRemainingSeconds(secs);
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to initialize prompt assessment"));
    } finally {
      setStarting(false);
    }
  };

  const submitPrompt = useCallback(
    async (autoSubmittedOnTimeout = false) => {
      if (!attempt || submittedRef.current) return;
      submittedRef.current = true;
      setConfirmOpen(false);
      setSubmitting(true);
      setError("");
      try {
        await api.post(`/prompt-assessments/attempts/${attempt.attemptId}/submit`, {
          promptText: latestPromptRef.current,
          autoSubmittedOnTimeout
        });
        if (document.fullscreenElement && document.exitFullscreen) {
          void document.exitFullscreen().catch(() => {});
        }
        showSuccessAlert("Prompt submitted and evaluated.");
        navigate(`/prompt-assessments/attempts/${attempt.attemptId}/result`, { replace: true });
      } catch (err) {
        submittedRef.current = false;
        setSubmitting(false);
        setError(getApiErrorMessage(err, "Unable to submit prompt"));
      }
    },
    [attempt, navigate]
  );

  useAssessmentGuard(Boolean(attempt && !submitting), () => {
    void submitPrompt(true);
  });

  // Server-truth countdown timer
  useEffect(() => {
    if (!attempt) return;
    const deadlineMs = new Date(attempt.deadlineAt).getTime();
    const tick = () => {
      const secs = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000));
      setRemainingSeconds(secs);
      if (secs === 0 && !submittedRef.current) {
        void submitPrompt(true);
      }
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [attempt, submitPrompt]);

  // Periodic auto-save
  useEffect(() => {
    if (!attempt || submitting) return;
    const timeout = window.setTimeout(async () => {
      setSaveState("saving");
      try {
        await api.patch(`/prompt-assessments/attempts/${attempt.attemptId}/draft`, {
          draftPrompt: promptText
        });
        setSaveState("saved");
      } catch {
        setSaveState("idle");
      }
    }, 2500);
    return () => window.clearTimeout(timeout);
  }, [attempt, promptText, submitting]);

  const wordCount = promptText.trim() ? promptText.trim().split(/\s+/).length : 0;
  const charCount = promptText.length;
  const tokenEstimate = promptText.trim() ? Math.max(1, Math.ceil(promptText.trim().length / 4)) : 0;

  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  const timeDisplay = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  if (loading) {
    return (
      <AppShell>
        <div className="grid min-h-60 place-items-center text-sm text-slate-500">
          <span className="inline-flex items-center gap-2"><LoaderCircle size={18} className="animate-spin" /> Assigning your scenario...</span>
        </div>
      </AppShell>
    );
  }

  if (error && !attempt) {
    return (
      <AppShell>
        <div className="mx-auto max-w-2xl">
          <Link to="/prompt-assessments" className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-600"><ArrowLeft size={15} /> Back to assessments</Link>
          <div role="alert" className="card mt-4 p-6 text-sm text-red-600 dark:text-red-400">{error}</div>
        </div>
      </AppShell>
    );
  }

  if (!attempt) {
    if (!assessmentInfo) return null;
    const inProgress = assessmentInfo.attempts.some((at) => at.status === "IN_PROGRESS");
    return (
      <AppShell>
        <div className="mx-auto max-w-3xl">
          <section className="card p-7 sm:p-8">
            <Link to="/prompt-assessments" className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-600 dark:text-indigo-400">
              <ArrowLeft size={15} /> Back to assessments
            </Link>
            <p className="mt-5 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              AI Prompt Engineering Assessment
            </p>
            <h1 className="mt-2 text-2xl font-bold text-[#12223d] dark:text-white">{assessmentInfo.title}</h1>
            {assessmentInfo.description && (
              <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{assessmentInfo.description}</p>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              <StatusPill tone="indigo">{assessmentInfo.totalMarks} marks</StatusPill>
              <StatusPill tone="cyan"><Clock3 size={12} /> {assessmentInfo.durationMinutes} minutes</StatusPill>
            </div>
            {assessmentInfo.instructions && (
              <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-6 text-slate-700 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                <strong className="block text-slate-900 dark:text-white">Instructions</strong>
                {assessmentInfo.instructions}
              </div>
            )}
            <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              Fullscreen mode is required for this assessment. Switching tabs will show a warning, and exiting fullscreen or pressing Esc will automatically submit your prompt.
            </p>
            {error && (
              <div role="alert" className="mt-4 rounded-xl bg-red-50 p-3.5 text-sm text-red-700 dark:bg-red-500/15 dark:text-red-300">
                {error}
              </div>
            )}
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={starting}
                onClick={() => void startInFullscreen()}
                className="button-primary"
              >
                {starting ? (
                  <><LoaderCircle size={16} className="animate-spin" /> Starting...</>
                ) : (
                  <>{inProgress ? "Resume Assessment in Fullscreen" : "Start Assessment in Fullscreen"} <ArrowRight size={16} /></>
                )}
              </button>
            </div>
          </section>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              {attempt.assessment.title} · Attempt #{attempt.attemptNumber}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-[#12223d] dark:text-white">{attempt.scenario.title}</h1>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <Save size={14} />
              {saveState === "saving" ? "Saving draft..." : saveState === "saved" ? "Draft saved" : "Auto-save active"}
            </span>
            <div
              role="timer"
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-bold tabular-nums ${
                remainingSeconds <= 300
                  ? "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300"
                  : "border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
              }`}
            >
              <Clock3 size={16} />
              {timeDisplay}
            </div>
          </div>
        </div>

        {/* Required instruction banner */}
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/80 p-4 text-sm leading-6 text-indigo-950 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-100">
          <strong>Task Instruction:</strong> Your task is to write ONE comprehensive, well-structured prompt that instructs an AI assistant to solve the given real-world problem. Your prompt should demonstrate effective use of context, memory, requirements, tools, model selection, problem-solving strategy, and token efficiency.
        </div>

        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          Assessment monitoring is active. Switching tabs or leaving fullscreen will show a warning; exiting fullscreen will automatically submit your assessment.
        </p>

        {error && (
          <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-500/15 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr]">
          {/* Scenario Presentation */}
          <section className="card space-y-4 p-6">
            <div className="flex flex-wrap gap-2">
              <StatusPill tone="indigo">{attempt.scenario.category}</StatusPill>
              <StatusPill tone="neutral">{attempt.scenario.difficulty}</StatusPill>
            </div>
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">Problem Statement</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-800 dark:text-slate-100">
                {attempt.scenario.problemDescription}
              </p>
            </div>
            {attempt.scenario.backgroundInfo && (
              <ScenarioBlock title="Background Information" text={attempt.scenario.backgroundInfo} />
            )}
            {attempt.scenario.realWorldContext && (
              <ScenarioBlock title="Real-World Context" text={attempt.scenario.realWorldContext} />
            )}
            {attempt.scenario.stakeholders && (
              <ScenarioBlock title="Stakeholders" text={attempt.scenario.stakeholders} />
            )}
            {attempt.scenario.availableData && (
              <ScenarioBlock title="Available Data" text={attempt.scenario.availableData} />
            )}
            {attempt.scenario.constraints && (
              <ScenarioBlock title="Constraints & Limitations" text={attempt.scenario.constraints} />
            )}
          </section>

          {/* Prompt Writing Workspace */}
          <section className="card flex flex-col p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-2 text-base font-bold text-[#12223d] dark:text-white">
                <FileText size={17} className="text-indigo-500" /> Prompt Editor
              </h2>
              <div className="flex gap-3 text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>{wordCount} words</span>
                <span>{charCount} chars</span>
                <span>~{tokenEstimate} tokens</span>
              </div>
            </div>

            <textarea
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              disabled={submitting}
              placeholder="Write your comprehensive AI prompt here..."
              className="input mt-4 min-h-[24rem] flex-1 resize-y font-mono text-sm leading-6"
            />

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="text-xs text-slate-500">
                Evaluated on Context &amp; Memory (15), Clear Requirements (20), Tools (15), Model Selection (15), Problem-Solving (20), Token Efficiency (15).
              </p>
              <button
                type="button"
                disabled={submitting || !promptText.trim()}
                onClick={() => setConfirmOpen(true)}
                className="button-primary !rounded-xl"
              >
                {submitting ? <><LoaderCircle size={16} className="animate-spin" /> Evaluating with Groq...</> : <><CheckCircle2 size={16} /> Submit Prompt</>}
              </button>
            </div>
          </section>
        </div>

        <ConfirmModal
          open={confirmOpen}
          title="Submit your prompt for AI evaluation?"
          description={`Your prompt (${wordCount} words, ~${tokenEstimate} tokens) will be submitted and evaluated across all 6 rubric dimensions. This action cannot be undone.`}
          confirmLabel="Submit Prompt"
          busy={submitting}
          onConfirm={() => void submitPrompt(false)}
          onCancel={() => setConfirmOpen(false)}
        />
      </div>
    </AppShell>
  );
}

function ScenarioBlock({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{title}</h3>
      <p className="mt-1.5 whitespace-pre-line text-xs leading-6 text-slate-700 dark:text-slate-300">{text}</p>
    </div>
  );
}

type PracticeScenario = ActiveAttempt["scenario"];
type PracticeEvaluationResponse = {
  scenario: PracticeScenario;
  promptText: string;
  wordCount: number;
  charCount: number;
  tokenEstimate: number;
  modelUsed: string;
  evaluation: {
    total_score: number;
    maximum_marks: number;
    percentage: number;
    overall_grade: string;
    evaluation_summary: string;
    dimensions: Array<{
      name: string;
      maximum_marks: number;
      awarded_marks: number;
      performance_level: string;
      evidence: Array<{ quote: string; explanation: string }>;
      strengths: string[];
      weaknesses: string[];
      improvement_suggestions: string[];
    }>;
    overall_strengths: string[];
    overall_weaknesses: string[];
    priority_improvements: string[];
    missing_critical_elements: string[];
    recommended_next_steps: string[];
  };
};

export function PromptPracticeWorkspacePage() {
  const { scenarioId } = useParams();
  const [scenarios, setScenarios] = useState<PracticeScenario[]>([]);
  const [promptText, setPromptText] = useState("");
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [improving, setImproving] = useState(false);
  const [result, setResult] = useState<PracticeEvaluationResponse | null>(null);
  const [improvement, setImprovement] = useState<{
    identifiedWeaknesses: string[];
    improvedPrompt: string;
    explanationOfImprovements: string;
  } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setResult(null);
    setImprovement(null);
    setPromptText("");
    setError("");
    api
      .get<PracticeScenario[]>("/prompt-scenarios/practice")
      .then(({ data }) => setScenarios(Array.isArray(data) ? data : []))
      .catch((err) => setError(getApiErrorMessage(err, "Unable to load practice scenarios")))
      .finally(() => setLoading(false));
  }, [scenarioId]);

  const activeScenario = scenarioId ? scenarios.find((s) => s.id === scenarioId) : undefined;
  const wordCount = promptText.trim() ? promptText.trim().split(/\s+/).length : 0;
  const charCount = promptText.length;
  const tokenEstimate = promptText.trim() ? Math.max(1, Math.ceil(promptText.trim().length / 4)) : 0;

  const evaluatePrompt = async () => {
    if (!activeScenario || !promptText.trim()) return;
    setEvaluating(true);
    setError("");
    setImprovement(null);
    try {
      const { data } = await api.post<PracticeEvaluationResponse>(
        `/prompt-scenarios/${activeScenario.id}/evaluate`,
        { promptText }
      );
      setResult(data);
      showSuccessAlert(`Evaluated by Groq AI: ${data.evaluation.total_score}/100 (${data.evaluation.overall_grade})`);
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to evaluate prompt with Groq"));
    } finally {
      setEvaluating(false);
    }
  };

  const requestImprovement = async () => {
    if (!activeScenario || !result) return;
    setImproving(true);
    setError("");
    try {
      const { data } = await api.post(`/prompt-scenarios/${activeScenario.id}/improve`, {
        promptText: result.promptText,
        weaknesses: result.evaluation.overall_weaknesses
      });
      setImprovement(data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to generate improved prompt"));
    } finally {
      setImproving(false);
    }
  };

  if (loading) {
    return (
      <AppShell>
        <div className="grid min-h-60 place-items-center text-sm text-slate-500">
          <span className="inline-flex items-center gap-2"><LoaderCircle size={18} className="animate-spin" /> Loading prompt practice scenarios...</span>
        </div>
      </AppShell>
    );
  }

  if (!scenarioId || !activeScenario) {
    return (
      <AppShell>
        <PageTransition>
          <div className="mx-auto max-w-5xl space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <Link to="/dashboard" className="mb-2 inline-flex items-center gap-2 text-sm font-semibold text-indigo-600 dark:text-indigo-400">
                  <ArrowLeft size={15} /> Back to Dashboard
                </Link>
                <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[.16em] text-indigo-600 dark:text-indigo-400">
                  <Sparkles size={13} /> Groq AI Practice Mode
                </p>
                <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#12223d] dark:text-white">
                  AI Prompt Engineering Practice
                </h1>
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                  Choose any approved scenario below, write your prompt, and get instant 6-dimension feedback from Groq LLM.
                </p>
              </div>
            </div>

            {error && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-500/15 dark:text-red-300">{error}</div>}

            {scenarios.length ? (
              <div className="grid gap-4 md:grid-cols-2">
                {scenarios.map((sc) => (
                  <article key={sc.id} className="card-interactive flex flex-col justify-between p-5">
                    <div>
                      <div className="flex flex-wrap gap-2">
                        <StatusPill tone="indigo">{sc.category}</StatusPill>
                        <StatusPill tone="neutral">{sc.difficulty}</StatusPill>
                      </div>
                      <h2 className="mt-3 text-lg font-bold text-[#12223d] dark:text-white">{sc.title}</h2>
                      <p className="mt-2 line-clamp-3 text-xs leading-5 text-slate-600 dark:text-slate-300">{sc.problemDescription}</p>
                    </div>
                    <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <Link to={`/prompt-practice/${sc.id}`} className="button-primary !rounded-xl !px-4 !py-2 text-xs">
                        Practice Prompt <ArrowRight size={14} />
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="card p-8 text-center text-sm text-slate-500">
                No practice scenarios have been published yet.
              </div>
            )}
          </div>
        </PageTransition>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <PageTransition>
        <div className="mx-auto max-w-6xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Link to="/prompt-practice" className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                <ArrowLeft size={14} /> All Practice Scenarios
              </Link>
              <h1 className="mt-1 text-2xl font-bold text-[#12223d] dark:text-white">{activeScenario.title}</h1>
            </div>
            <StatusPill tone="cyan"><Sparkles size={12} /> Groq LLM Practice</StatusPill>
          </div>

          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/80 p-4 text-sm leading-6 text-indigo-950 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-100">
            <strong>Practice Instruction:</strong> Your task is to write ONE comprehensive, well-structured prompt that instructs an AI assistant to solve the given real-world problem. Your prompt should demonstrate effective use of context, memory, requirements, tools, model selection, problem-solving strategy, and token efficiency.
          </div>

          {error && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-500/15 dark:text-red-300">{error}</div>}

          <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr]">
            <section className="card space-y-4 p-6">
              <div className="flex flex-wrap gap-2">
                <StatusPill tone="indigo">{activeScenario.category}</StatusPill>
                <StatusPill tone="neutral">{activeScenario.difficulty}</StatusPill>
              </div>
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">Problem Statement</h2>
                <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-800 dark:text-slate-100">
                  {activeScenario.problemDescription}
                </p>
              </div>
              {activeScenario.backgroundInfo && <ScenarioBlock title="Background Information" text={activeScenario.backgroundInfo} />}
              {activeScenario.realWorldContext && <ScenarioBlock title="Real-World Context" text={activeScenario.realWorldContext} />}
              {activeScenario.stakeholders && <ScenarioBlock title="Stakeholders" text={activeScenario.stakeholders} />}
              {activeScenario.availableData && <ScenarioBlock title="Available Data" text={activeScenario.availableData} />}
              {activeScenario.constraints && <ScenarioBlock title="Constraints & Limitations" text={activeScenario.constraints} />}
            </section>

            <section className="card flex flex-col p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="inline-flex items-center gap-2 text-base font-bold text-[#12223d] dark:text-white">
                  <FileText size={17} className="text-indigo-500" /> Practice Prompt Editor
                </h2>
                <div className="flex gap-3 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>{wordCount} words</span>
                  <span>{charCount} chars</span>
                  <span>~{tokenEstimate} tokens</span>
                </div>
              </div>

              <textarea
                value={promptText}
                onChange={(e) => setPromptText(e.target.value)}
                disabled={evaluating}
                placeholder="Write your prompt here and click Evaluate with Groq AI..."
                className="input mt-4 min-h-[22rem] flex-1 resize-y font-mono text-sm leading-6"
              />

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <p className="text-xs text-slate-500">
                  Instant 6-dimension evaluation powered by Groq LLM.
                </p>
                <button
                  type="button"
                  disabled={evaluating || promptText.trim().length < 10}
                  onClick={() => void evaluatePrompt()}
                  className="button-primary !rounded-xl"
                >
                  {evaluating ? <><LoaderCircle size={16} className="animate-spin" /> Evaluating with Groq...</> : <><Sparkles size={16} /> Evaluate with Groq AI</>}
                </button>
              </div>
            </section>
          </div>

          {result && (
            <div className="space-y-6">
              <section className="card p-6 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-6">
                  <div>
                    <div className="flex flex-wrap gap-2">
                      <StatusPill tone="emerald">Groq Evaluated ({result.modelUsed})</StatusPill>
                      <StatusPill tone="indigo">Grade {result.evaluation.overall_grade}</StatusPill>
                    </div>
                    <h2 className="mt-3 text-2xl font-bold text-[#12223d] dark:text-white">Practice Evaluation Report</h2>
                    <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-700 dark:text-slate-200">
                      {result.evaluation.evaluation_summary}
                    </p>
                  </div>
                  <div className="flex flex-col items-center gap-2">
                    <ProgressRing percentage={result.evaluation.percentage} size={120} />
                    <p className="text-sm font-bold text-[#12223d] dark:text-white">
                      {result.evaluation.total_score} / {result.evaluation.maximum_marks}
                    </p>
                  </div>
                </div>
              </section>

              <div className="card p-5 sm:p-6">
                <h3 className="text-base font-bold text-[#12223d] dark:text-white">Six-Dimension Performance Profile</h3>
                <div className="mt-4 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart
                      data={result.evaluation.dimensions.map((d) => ({
                        subject: d.name.replace(" & Justification", "").replace(" & Usage", ""),
                        percentage: d.maximum_marks ? Math.round((d.awarded_marks / d.maximum_marks) * 100) : 0
                      }))}
                    >
                      <PolarGrid stroke="#94a3b8" strokeOpacity={0.3} />
                      <PolarAngleAxis dataKey="subject" tick={{ fill: "#64748b", fontSize: 11 }} />
                      <Tooltip formatter={(val) => [`${val}%`, "Mastery"]} />
                      <Radar name="Score" dataKey="percentage" stroke="#4f46e5" fill="#4f46e5" fillOpacity={0.35} />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {result.evaluation.dimensions.map((dim) => {
                  const pct = dim.maximum_marks ? Math.round((dim.awarded_marks / dim.maximum_marks) * 100) : 0;
                  return (
                    <article key={dim.name} className="card space-y-2.5 p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-bold text-[#12223d] dark:text-white">{dim.name}</h3>
                          <p className="text-xs text-slate-500">{dim.performance_level}</p>
                        </div>
                        <StatusPill tone={pct >= 75 ? "emerald" : pct >= 50 ? "indigo" : "amber"}>
                          {dim.awarded_marks} / {dim.maximum_marks}
                        </StatusPill>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-cyan-400" style={{ width: `${pct}%` }} />
                      </div>
                      {dim.evidence.length > 0 && (
                        <p className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600 dark:bg-slate-900/70 dark:text-slate-300">
                          &ldquo;{dim.evidence[0].quote}&rdquo; — {dim.evidence[0].explanation}
                        </p>
                      )}
                      {dim.strengths.length > 0 && <p className="text-xs text-emerald-700 dark:text-emerald-300"><strong>Strengths:</strong> {dim.strengths.join(" · ")}</p>}
                      {dim.weaknesses.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-300"><strong>Weaknesses:</strong> {dim.weaknesses.join(" · ")}</p>}
                      {dim.improvement_suggestions.length > 0 && <p className="text-xs text-indigo-700 dark:text-indigo-300"><strong>Recommendation:</strong> {dim.improvement_suggestions.join(" · ")}</p>}
                    </article>
                  );
                })}
              </div>

              <section className="card p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="inline-flex items-center gap-2 text-base font-bold text-[#12223d] dark:text-white">
                      <Wand2 size={16} className="text-indigo-500" /> AI Prompt Improvement Guide
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">See how Groq suggests refining your practice prompt.</p>
                  </div>
                  {!improvement && (
                    <button type="button" disabled={improving} onClick={() => void requestImprovement()} className="button-secondary !px-4 !py-2 text-xs">
                      {improving ? <><LoaderCircle size={14} className="animate-spin" /> Generating...</> : <><Wand2 size={14} /> Show Improved Prompt</>}
                    </button>
                  )}
                </div>
                {improvement && (
                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Your Prompt</p>
                      <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-5">{result.promptText}</pre>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/5">
                      <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Improved Prompt</p>
                      <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-5">{improvement.improvedPrompt}</pre>
                    </div>
                    <div className="md:col-span-2 rounded-xl bg-slate-50 p-4 text-xs leading-6 text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                      <strong>Explanation:</strong> {improvement.explanationOfImprovements}
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </PageTransition>
    </AppShell>
  );
}
