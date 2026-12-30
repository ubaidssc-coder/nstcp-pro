import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, CheckCircle2, Clock3, FileText, LoaderCircle, Save, ShieldAlert } from "lucide-react";
import { api, getApiErrorMessage } from "../api";
import { AppShell } from "../components/Shell";
import { ConfirmModal, PageTransition, ProgressRing, StatusPill } from "../components/ui";
import { showSuccessAlert } from "../feedback";

type AttemptState = {
  attemptId: string;
  status: "PART_A_IN_PROGRESS" | "PART_B_IN_PROGRESS" | "SUBMITTED" | "EXPIRED";
  serverNow: string;
  deadlineAt: string | null;
  remainingSeconds: number;
  examination: {
    id: string;
    title: string;
    code: string;
    instructions: string;
    partADurationMin: number;
    partBDurationMin: number;
  };
  studentDiscipline: string;
  partAQuestions: Array<{
    id: string;
    subject: string;
    statement: string;
    options: Array<{ id: string; label: string; text: string }>;
  }>;
  partAAnswers: Record<string, string>;
  draftPrompt: string;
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
  } | null;
};

export function NsctSittingRunnerPage() {
  const { attemptId = "" } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState<AttemptState | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [currentQ, setCurrentQ] = useState(0);
  const [promptText, setPromptText] = useState("");
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const promptRef = useRef("");
  const submittedRef = useRef(false);

  useEffect(() => {
    promptRef.current = promptText;
  }, [promptText]);

  const loadAttempt = useCallback(async () => {
    try {
      const { data } = await api.get<AttemptState>(`/nsct-examinations/attempts/${attemptId}`);
      setState(data);
      setAnswers(data.partAAnswers || {});
      setPromptText(data.draftPrompt || "");
      promptRef.current = data.draftPrompt || "";
      setRemainingSeconds(data.remainingSeconds);
      if (data.status === "SUBMITTED" || data.status === "EXPIRED") {
        navigate(`/nsct-examinations/attempts/${attemptId}/result`, { replace: true });
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to load examination sitting"));
    } finally {
      setLoading(false);
    }
  }, [attemptId, navigate]);

  useEffect(() => {
    void loadAttempt();
  }, [loadAttempt]);

  const transitionToPartB = useCallback(async () => {
    if (!state || state.status !== "PART_A_IN_PROGRESS") return;
    setSubmitting(true);
    try {
      await api.patch(`/nsct-examinations/attempts/${state.attemptId}/part-a`, { answers });
      await api.post(`/nsct-examinations/attempts/${state.attemptId}/transition-part-b`);
      showSuccessAlert("Part A locked. Transitioning to Part B (Prompt Writing).");
      await loadAttempt();
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to transition to Part B"));
    } finally {
      setSubmitting(false);
    }
  }, [answers, loadAttempt, state]);

  const submitFinal = useCallback(
    async (autoSubmittedOnTimeout = false) => {
      if (!state || submittedRef.current) return;
      submittedRef.current = true;
      setConfirmOpen(false);
      setSubmitting(true);
      setError("");
      try {
        await api.post(`/nsct-examinations/attempts/${state.attemptId}/submit`, {
          promptText: promptRef.current,
          autoSubmittedOnTimeout
        });
        showSuccessAlert("NSCT Examination submitted.");
        navigate(`/nsct-examinations/attempts/${state.attemptId}/result`, { replace: true });
      } catch (err) {
        submittedRef.current = false;
        setSubmitting(false);
        setError(getApiErrorMessage(err, "Unable to submit Part B"));
      }
    },
    [navigate, state]
  );

  // Server-authoritative countdown
  useEffect(() => {
    if (!state?.deadlineAt) return;
    const deadlineMs = new Date(state.deadlineAt).getTime();
    const interval = window.setInterval(() => {
      const secs = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000));
      setRemainingSeconds(secs);
      if (secs === 0) {
        if (state.status === "PART_A_IN_PROGRESS") void transitionToPartB();
        else if (state.status === "PART_B_IN_PROGRESS") void submitFinal(true);
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [state?.deadlineAt, state?.status, submitFinal, transitionToPartB]);

  // Autosave Part A
  useEffect(() => {
    if (!state || state.status !== "PART_A_IN_PROGRESS") return;
    const t = window.setTimeout(async () => {
      setSaveStatus("saving");
      try {
        await api.patch(`/nsct-examinations/attempts/${state.attemptId}/part-a`, { answers });
        setSaveStatus("saved");
      } catch {
        setSaveStatus("idle");
      }
    }, 1800);
    return () => window.clearTimeout(t);
  }, [answers, state]);

  // Autosave Part B
  useEffect(() => {
    if (!state || state.status !== "PART_B_IN_PROGRESS" || submitting) return;
    const t = window.setTimeout(async () => {
      setSaveStatus("saving");
      try {
        await api.patch(`/nsct-examinations/attempts/${state.attemptId}/part-b/draft`, { draftPrompt: promptText });
        setSaveStatus("saved");
      } catch {
        setSaveStatus("idle");
      }
    }, 2000);
    return () => window.clearTimeout(t);
  }, [promptText, state, submitting]);

  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  const clock = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  const wordCount = promptText.trim() ? promptText.trim().split(/\s+/).length : 0;

  if (loading) {
    return (
      <AppShell>
        <div className="grid min-h-60 place-items-center text-sm text-slate-500">
          <span className="inline-flex items-center gap-2"><LoaderCircle size={18} className="animate-spin" /> Loading NSCT Examination Sitting...</span>
        </div>
      </AppShell>
    );
  }

  if (!state) {
    return (
      <AppShell>
        <div className="mx-auto max-w-2xl">
          <Link to="/dashboard" className="text-sm font-semibold text-indigo-600"><ArrowLeft size={14} className="mr-1 inline" /> Back to Dashboard</Link>
          <div role="alert" className="card mt-4 p-6 text-sm text-red-600">{error || "Attempt unavailable"}</div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              {state.examination.title} ({state.examination.code}) · {state.status === "PART_A_IN_PROGRESS" ? "Part A — MCQ Examination (120m)" : "Part B — Prompt-Writing Assessment (30m)"}
            </p>
            <h1 className="mt-1 text-xl font-bold text-[#12223d] dark:text-white">
              {state.status === "PART_A_IN_PROGRESS" ? "Part A: Computing Core & Domain Core" : state.scenario?.title}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <Save size={14} /> {saveStatus === "saving" ? "Saving..." : saveStatus === "saved" ? "Saved" : "Autosave ready"}
            </span>
            <div role="timer" className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-bold tabular-nums ${remainingSeconds <= 300 ? "border-red-200 bg-red-50 text-red-700" : "border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-white"}`}>
              <Clock3 size={16} /> {clock}
            </div>
          </div>
        </div>

        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <ShieldAlert size={14} className="mr-1.5 inline" />
          No AI assistance is permitted during the live sitting. Browser controls monitor session activity; server timestamps govern all deadlines.
        </p>

        {error && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</div>}

        {state.status === "PART_A_IN_PROGRESS" ? (
          <div className="card space-y-5 p-6">
            {state.partAQuestions.length > 0 ? (
              <>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Question {currentQ + 1} of {state.partAQuestions.length} ({state.partAQuestions[currentQ].subject})</span>
                  <span>{Object.keys(answers).length} answered</span>
                </div>
                <h2 className="text-lg font-semibold text-[#12223d] dark:text-white">{state.partAQuestions[currentQ].statement}</h2>
                <div className="space-y-2.5">
                  {state.partAQuestions[currentQ].options.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAnswers((prev) => ({ ...prev, [state.partAQuestions[currentQ].id]: opt.id }))}
                      className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm ${answers[state.partAQuestions[currentQ].id] === opt.id ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/15" : "border-slate-200 dark:border-slate-800"}`}
                    >
                      <span className="font-bold">{opt.label}.</span> {opt.text}
                    </button>
                  ))}
                </div>
                <div className="flex justify-between pt-3">
                  <button type="button" disabled={currentQ === 0} onClick={() => setCurrentQ((q) => q - 1)} className="button-secondary disabled:opacity-40"><ArrowLeft size={15} /> Previous</button>
                  {currentQ < state.partAQuestions.length - 1 ? (
                    <button type="button" onClick={() => setCurrentQ((q) => q + 1)} className="button-primary">Next <ArrowRight size={15} /></button>
                  ) : (
                    <button type="button" disabled={submitting} onClick={() => void transitionToPartB()} className="button-primary">Proceed to Part B <ArrowRight size={15} /></button>
                  )}
                </div>
              </>
            ) : (
              <div className="space-y-4 py-6 text-center">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Part A MCQ paper is not attached to this sitting blueprint.
                </p>
                <p className="text-xs text-slate-500">
                  You may proceed directly to Part B (30-minute Prompt-Writing Assessment).
                </p>
                <button type="button" disabled={submitting} onClick={() => void transitionToPartB()} className="button-primary">
                  Start Part B (Prompt Writing) <ArrowRight size={15} />
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr]">
            <section className="card space-y-4 p-6">
              <div className="flex flex-wrap gap-2">
                <StatusPill tone="indigo">{state.scenario?.category}</StatusPill>
                <StatusPill tone="neutral">{state.scenario?.difficulty}</StatusPill>
                <StatusPill tone="cyan">{state.studentDiscipline}</StatusPill>
              </div>
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Problem Statement</h2>
                <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-800 dark:text-slate-100">{state.scenario?.problemDescription}</p>
              </div>
              {state.scenario?.backgroundInfo && <div className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-900"><strong>Background:</strong> {state.scenario.backgroundInfo}</div>}
              {state.scenario?.stakeholders && <div className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-900"><strong>Stakeholders:</strong> {state.scenario.stakeholders}</div>}
              {state.scenario?.constraints && <div className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-900"><strong>Constraints:</strong> {state.scenario.constraints}</div>}
            </section>

            <section className="card flex flex-col p-6">
              <div className="flex items-center justify-between">
                <h2 className="inline-flex items-center gap-2 text-base font-bold"><FileText size={16} /> Plain-Text Prompt Editor</h2>
                <span className="text-xs text-slate-500">{wordCount} words (soft target: 300–600)</span>
              </div>
              <textarea
                value={promptText}
                onChange={(e) => setPromptText(e.target.value)}
                disabled={submitting}
                placeholder="Write your detailed AI prompt here (plain text only)..."
                className="input mt-4 min-h-[22rem] flex-1 resize-y font-mono text-sm leading-6"
              />
              <div className="mt-4 flex justify-end border-t border-slate-100 pt-4 dark:border-slate-800">
                <button type="button" disabled={submitting} onClick={() => setConfirmOpen(true)} className="button-primary">
                  <CheckCircle2 size={16} /> {submitting ? "Submitting..." : "Submit Examination"}
                </button>
              </div>
            </section>
          </div>
        )}

        <ConfirmModal
          open={confirmOpen}
          title="Submit your NSCT Part B prompt?"
          description={`Word count: ${wordCount} words. Once submitted, your response is locked and queued for official 5-criterion evaluation.`}
          confirmLabel="Submit Final Sitting"
          busy={submitting}
          onConfirm={() => void submitFinal(false)}
          onCancel={() => setConfirmOpen(false)}
        />
      </div>
    </AppShell>
  );
}

export function NsctResultPage() {
  const { attemptId = "" } = useParams();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get(`/nsct-examinations/attempts/${attemptId}/result`)
      .then(({ data }) => setData(data))
      .catch((err) => setError(getApiErrorMessage(err, "Unable to load NSCT result")))
      .finally(() => setLoading(false));
  }, [attemptId]);

  if (loading) {
    return (
      <AppShell>
        <div className="grid min-h-60 place-items-center text-sm text-slate-500">
          <span className="inline-flex items-center gap-2"><LoaderCircle size={18} className="animate-spin" /> Loading NSCT result...</span>
        </div>
      </AppShell>
    );
  }

  if (error || !data) {
    return (
      <AppShell>
        <div className="mx-auto max-w-2xl">
          <Link to="/dashboard" className="text-sm font-semibold text-indigo-600"><ArrowLeft size={14} className="mr-1 inline" /> Dashboard</Link>
          <div role="alert" className="card mt-4 p-6 text-sm text-red-600">{error || "Result unavailable"}</div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <PageTransition>
        <div className="mx-auto max-w-5xl space-y-6">
          <Link to="/dashboard" className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-600"><ArrowLeft size={15} /> Back to Dashboard</Link>

          <section className="card p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-6">
              <div>
                <StatusPill tone="indigo">{data.examination.code} · {data.examination.sittingType}</StatusPill>
                <h1 className="mt-3 text-2xl font-bold text-[#12223d] dark:text-white">{data.examination.title}</h1>
                <p className="mt-1 text-sm text-slate-500">
                  Scenario: {data.scenario?.title || "—"} · Evaluation Status: <strong>{data.evaluationStatus}</strong>
                </p>
                {data.partAScore !== null && (
                  <p className="mt-2 text-sm font-semibold text-indigo-600">Part A MCQ Score: {data.partAScore}%</p>
                )}
              </div>

              {data.published && data.evaluation ? (
                <div className="flex flex-col items-center gap-2">
                  <ProgressRing percentage={data.evaluation.finalTotalScore} size={124} />
                  <p className="text-sm font-bold">{data.evaluation.finalTotalScore}/100 · {data.evaluation.performanceBand}</p>
                </div>
              ) : (
                <StatusPill tone="amber">Results Awaiting Admin Publication</StatusPill>
              )}
            </div>
          </section>

          {data.published && Array.isArray(data.evaluation?.criteriaScores) && (
            <section className="grid gap-4 md:grid-cols-2">
              {data.evaluation.criteriaScores.map((c: any) => (
                <article key={c.code} className="card space-y-2 p-5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-bold text-[#12223d] dark:text-white">{c.code}: {c.name}</h2>
                    <StatusPill tone="indigo">{c.marks}/{c.weight} (L{c.level})</StatusPill>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{c.feedback}</p>
                  <p className="text-[11px] font-semibold text-emerald-600">GA: {c.ga}</p>
                </article>
              ))}
            </section>
          )}
        </div>
      </PageTransition>
    </AppShell>
  );
}
