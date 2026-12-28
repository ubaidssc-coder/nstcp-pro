import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Clock3 } from "lucide-react";
import { api } from "../api";
import { AppShell } from "../components/Shell";
import { confirmAssessmentStart, requestAssessmentFullscreen, useAssessmentGuard } from "../assessmentGuard";
import { showSuccessAlert } from "../feedback";
import { PageTransition, ProgressRing, StatusPill } from "../components/ui";

type ExaminationInfo = {
  id: string;
  title: string;
  description: string;
  durationSeconds: number;
  subjects: Array<{ name: string; questionCount: number }>;
};
type ExaminationQuestion = {
  id: string;
  subject: string;
  topic?: string;
  difficulty: string;
  cognitiveLevel: string;
  statement: string;
  options: Array<{ id: string; label: string; text: string }>;
};
type ExaminationSession = {
  attemptId: string;
  title: string;
  durationSeconds: number;
  startedAt: string;
  questions: ExaminationQuestion[];
};
type ExaminationResult = {
  score: number;
  correctCount: number;
  totalCount: number;
  status: "SUBMITTED" | "EXPIRED";
};

export function ExaminationPage() {
  const { examinationId = "" } = useParams();
  const [examination, setExamination] = useState<ExaminationInfo | null>(null);
  const [session, setSession] = useState<ExaminationSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [current, setCurrent] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [result, setResult] = useState<ExaminationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const submittingRef = useRef(false);

  useEffect(() => {
    let active = true;
    api
      .get<ExaminationInfo>(`/examinations/${examinationId}`)
      .then(({ data }) => {
        if (active) setExamination(data);
      })
      .catch((requestError) => {
        if (active) setError(getErrorMessage(requestError, "Unable to load examination"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [examinationId]);

  const submit = useCallback(
    async (timedOut = false) => {
      if (!session || submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setError("");
      try {
        const { data } = await api.post<ExaminationResult>(`/examinations/attempts/${session.attemptId}/submit`, {
          answers: session.questions.map((question) => ({
            questionId: question.id,
            selectedOptionId: answers[question.id] || null
          }))
        });
        setResult(data);
        setDeadline(null);
        if (timedOut) setRemainingSeconds(0);
        showSuccessAlert(
          data.status === "EXPIRED"
            ? "Examination time ended. Your result has been saved."
            : "Examination submitted successfully."
        );
      } catch (requestError) {
        submittingRef.current = false;
        setSubmitting(false);
        setError(getErrorMessage(requestError, "Unable to submit examination"));
      }
    },
    [answers, session]
  );

  useAssessmentGuard(Boolean(session && !result), () => {
    void submit();
  });

  useEffect(() => {
    if (!deadline || !session || result) return;
    const updateRemaining = () => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemainingSeconds(seconds);
      if (seconds === 0) void submit(true);
    };
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(timer);
  }, [deadline, result, session, submit]);

  const start = async () => {
    if (!(await confirmAssessmentStart())) return;
    setLoading(true);
    setError("");
    requestAssessmentFullscreen();
    try {
      const { data } = await api.post<ExaminationSession>(`/examinations/${examinationId}/start`);
      setSession(data);
      setAnswers({});
      setCurrent(0);
      setResult(null);
      submittingRef.current = false;
      showSuccessAlert("Examination started.");
      const endTime = new Date(data.startedAt).getTime() + data.durationSeconds * 1000;
      setDeadline(endTime);
      setRemainingSeconds(Math.max(0, Math.ceil((endTime - Date.now()) / 1000)));
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Unable to start examination"));
    } finally {
      setLoading(false);
    }
  };

  if (loading && !session) {
    return (
      <AppShell>
        <PageMessage text="Loading examination..." />
      </AppShell>
    );
  }
  if (error && !examination && !session) {
    return (
      <AppShell>
        <PageMessage text={error} error />
      </AppShell>
    );
  }
  if (result && session) {
    return (
      <AppShell>
        <PageTransition>
          <div className="mx-auto max-w-3xl">
            <section className="card p-7 text-center sm:p-10">
              <div className="flex justify-center">
                <ProgressRing percentage={result.score} size={120} />
              </div>
              <h1 className="mt-5 text-2xl font-bold text-[#12223d] dark:text-white">
                Examination {result.status === "EXPIRED" ? "time ended" : "submitted"}
              </h1>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{session.title}</p>
              <p className="mt-4 text-sm text-slate-700 dark:text-slate-200">
                You answered {result.correctCount} of {result.totalCount} questions correctly.
              </p>
              <Link to="/dashboard" className="button-primary mt-6">
                Back to dashboard
              </Link>
            </section>
          </div>
        </PageTransition>
      </AppShell>
    );
  }

  if (session) {
    const question = session.questions[current];
    if (!question) {
      return (
        <AppShell>
          <PageMessage text="This examination has no available questions." error />
        </AppShell>
      );
    }
    const progressPct = Math.round(((current + 1) / session.questions.length) * 100);
    return (
      <AppShell>
        <div className="mx-auto max-w-5xl">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">{session.title}</p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Question {current + 1} of {session.questions.length}
              </p>
            </div>
            <div
              role="timer"
              aria-label="Time remaining"
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold tabular-nums ${
                remainingSeconds < 60
                  ? "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300"
                  : "border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
              }`}
            >
              <Clock3 size={16} />
              {formatDuration(remainingSeconds)}
            </div>
          </div>

          <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-cyan-400 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            Assessment monitoring is active. Switching tabs or leaving fullscreen will show a warning; browser security does not allow this page to block other tabs.
          </p>
          {error && (
            <div role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/15 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-[1fr_220px]">
            <motion.section
              key={question.id}
              initial={{ opacity: 0, x: 8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.18 }}
              className="card p-6"
            >
              <div className="flex flex-wrap gap-2">
                <StatusPill tone="indigo">{question.subject}</StatusPill>
                <StatusPill tone="neutral">{question.difficulty}</StatusPill>
                <StatusPill tone="neutral">{question.cognitiveLevel}</StatusPill>
              </div>
              <h1 className="mt-5 text-xl font-semibold leading-8 text-[#12223d] dark:text-white">{question.statement}</h1>
              <div className="mt-6 space-y-3">
                {question.options.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    disabled={submitting}
                    onClick={() => setAnswers((previous) => ({ ...previous, [question.id]: option.id }))}
                    className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3.5 text-left text-sm transition-all ${
                      answers[question.id] === option.id
                        ? "border-indigo-500 bg-indigo-50 text-indigo-900 shadow-sm dark:border-indigo-400 dark:bg-indigo-500/15 dark:text-indigo-200"
                        : "border-slate-200 hover:border-indigo-300 dark:border-slate-800 dark:text-slate-200 dark:hover:border-indigo-500/40"
                    }`}
                  >
                    <span
                      className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-bold ${
                        answers[question.id] === option.id
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {option.label}
                    </span>
                    {option.text}
                  </button>
                ))}
              </div>
              <div className="mt-7 flex justify-between gap-3">
                <button
                  type="button"
                  disabled={current === 0 || submitting}
                  onClick={() => setCurrent((value) => value - 1)}
                  className="button-secondary disabled:opacity-40"
                >
                  <ArrowLeft size={16} />
                  Previous
                </button>
                {current < session.questions.length - 1 ? (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setCurrent((value) => value + 1)}
                    className="button-primary"
                  >
                    Next <ArrowRight size={16} />
                  </button>
                ) : (
                  <button type="button" disabled={submitting} onClick={() => void submit()} className="button-primary">
                    {submitting ? "Submitting..." : "Submit examination"}
                  </button>
                )}
              </div>
            </motion.section>

            <aside className="card h-fit p-4">
              <p className="text-sm font-bold text-[#12223d] dark:text-white">Question palette</p>
              <div className="mt-4 grid grid-cols-5 gap-2">
                {session.questions.map((item, index) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={submitting}
                    onClick={() => setCurrent(index)}
                    aria-label={`Go to question ${index + 1}`}
                    className={`h-9 rounded-lg text-xs font-bold transition ${
                      index === current
                        ? "bg-indigo-600 text-white shadow-sm"
                        : answers[item.id]
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                          : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                    }`}
                  >
                    {index + 1}
                  </button>
                ))}
              </div>
            </aside>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <PageTransition>
        <div className="mx-auto max-w-3xl">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-700 hover:text-indigo-900 dark:text-indigo-400 dark:hover:text-indigo-300"
          >
            <ArrowLeft size={15} /> Dashboard
          </Link>
          <section className="card mt-5 p-6 sm:p-8">
            {error && (
              <div role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/15 dark:text-red-300">
                {error}
              </div>
            )}
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Published examination
            </p>
            <h1 className="mt-2 text-2xl font-bold text-[#12223d] dark:text-white">
              {examination?.title || "Examination"}
            </h1>
            {examination?.description && (
              <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{examination.description}</p>
            )}
            <div className="mt-5 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
              <Clock3 size={16} />
              {formatDuration(examination?.durationSeconds || 0)} time limit
            </div>
            <div className="mt-5 rounded-xl bg-slate-50 p-4 dark:bg-slate-900/70">
              <h2 className="text-sm font-bold text-[#12223d] dark:text-white">Subject allocation</h2>
              <ul className="mt-2 space-y-2">
                {examination?.subjects.map((subject) => (
                  <li key={subject.name} className="flex justify-between gap-4 text-sm text-slate-600 dark:text-slate-300">
                    <span>{subject.name}</span>
                    <span className="font-semibold">{subject.questionCount} questions</span>
                  </li>
                ))}
              </ul>
            </div>
            <p className="mt-4 text-xs leading-5 text-slate-500 dark:text-slate-400">
              Questions are selected from the published question bank when you start. Your answers are submitted automatically when time runs out.
            </p>
            <button type="button" disabled={loading} onClick={() => void start()} className="button-primary mt-6 w-full">
              {loading ? "Preparing examination..." : "Start examination"}
            </button>
          </section>
        </div>
      </PageTransition>
    </AppShell>
  );
}

function PageMessage({ text, error = false }: { text: string; error?: boolean }) {
  return (
    <div role={error ? "alert" : undefined} className={`card p-6 ${error ? "text-red-700 dark:text-red-400" : "text-slate-600 dark:text-slate-300"}`}>
      {text}
    </div>
  );
}

function formatDuration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`
    : `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function getErrorMessage(error: unknown, fallback: string) {
  if (typeof error === "object" && error !== null && "response" in error) {
    const response = error.response;
    if (typeof response === "object" && response !== null && "data" in response) {
      const data = response.data;
      if (typeof data === "object" && data !== null && "error" in data && typeof data.error === "string") return data.error;
    }
  }
  return fallback;
}
