import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, BookOpenCheck, CheckCircle2, Flag, Sparkles, Timer, XCircle } from "lucide-react";
import { api, getApiErrorMessage } from "../api";
import { AppShell } from "../components/Shell";
import { confirmAssessmentStart, requestAssessmentFullscreen, useAssessmentGuard } from "../assessmentGuard";
import { showSuccessAlert } from "../feedback";
import { ConfirmModal, PageTransition, ProgressRing, StatusPill } from "../components/ui";

type Subject = { id: string; name: string; overview?: string; topics: Array<{ id: string; name: string }>; _count?: { questions: number } };
type Question = { id: string; subject: string; topic?: string; difficulty: string; cognitiveLevel: string; statement: string; options: Array<{ id: string; label: string; text: string }> };

export function PracticePage() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [subjectId, setSubjectId] = useState("");
  const [topicId, setTopicId] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [limit, setLimit] = useState(10);
  const [session, setSession] = useState<{ attemptId: string; questions: Question[] } | null>(null);
  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [review, setReview] = useState<any[] | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState("");
  const submittingRef = useRef(false);

  useEffect(() => {
    api.get("/subjects?pageSize=100").then(({ data }) => setSubjects(data.items));
  }, []);

  const selectedSubject = subjects.find((subject) => subject.id === subjectId);

  const start = async () => {
    if (!subjectId) return setError("Choose a subject.");
    if (!await confirmAssessmentStart()) return;
    setLoading(true);
    setError("");
    setReview(null);
    setScore(null);
    requestAssessmentFullscreen();
    try {
      const { data } = await api.post("/practice/start", { subjectId, topicId: topicId || undefined, difficulty: difficulty || undefined, limit });
      setSession(data);
      setCurrent(0);
      setAnswers({});
      showSuccessAlert("Practice session ready.");
    } catch (error) {
      setError(getApiErrorMessage(error, "Unable to start practice"));
    } finally {
      setLoading(false);
    }
  };

  const submit = async () => {
    if (!session || submittingRef.current) return;
    submittingRef.current = true;
    setConfirmOpen(false);
    setLoading(true);
    setError("");
    try {
      const payload = {
        attemptId: session.attemptId,
        answers: session.questions.map((question) => ({
          questionId: question.id,
          selectedOptionId: answers[question.id] || null,
          responseDurationSeconds: 30
        }))
      };
      const { data } = await api.post("/practice/submit", payload);
      setReview(data.review);
      setScore(data.score);
      showSuccessAlert(`Practice completed with ${Math.round(data.score)}% accuracy.`);
    } catch (error) {
      setError(getApiErrorMessage(error, "Unable to submit practice"));
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  useAssessmentGuard(Boolean(session && !review), () => {
    void submit();
  });

  if (review && session) {
    const correctCount = review.filter((item) => item.isCorrect).length;
    return (
      <AppShell>
        <PageTransition>
          <div className="mx-auto max-w-4xl">
            <div className="card p-7 text-center sm:p-9">
              <div className="flex justify-center">
                <ProgressRing percentage={score || 0} size={120} />
              </div>
              <h1 className="mt-5 text-2xl font-bold text-[#12223d] dark:text-white">Practice complete</h1>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                You answered {correctCount} of {review.length} questions correctly. Your attempt has been saved.
              </p>
              <button
                onClick={() => {
                  setSession(null);
                  setReview(null);
                  setScore(null);
                }}
                className="button-primary mt-6"
              >
                Practice again
              </button>
            </div>
            <div className="mt-5 space-y-4">
              {review.map((item, index) => (
                <div key={item.questionId} className="card p-5">
                  <div className="flex gap-3">
                    {item.isCorrect ? (
                      <CheckCircle2 className="shrink-0 text-emerald-500" />
                    ) : (
                      <XCircle className="shrink-0 text-red-500" />
                    )}
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-bold text-[#12223d] dark:text-white">Question {index + 1}</p>
                        <StatusPill tone={item.isCorrect ? "emerald" : "red"}>
                          {item.isCorrect ? "Correct" : "Incorrect"}
                        </StatusPill>
                      </div>
                      <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">
                        <strong>Correct answer:</strong> {item.correctAnswer}
                      </p>
                      <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{item.explanation}</p>
                      <p className="mt-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                        Related: {item.relatedTopic || "General review"}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </PageTransition>
      </AppShell>
    );
  }

  if (!session) {
    return (
      <AppShell>
        <PageTransition>
          <div className="mx-auto max-w-4xl">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[.16em] text-indigo-600 dark:text-indigo-400">
                  <Sparkles size={13} /> Focused practice
                </p>
                <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#12223d] dark:text-white">
                  Create a practice session
                </h1>
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                  Choose your subject and customise the difficulty and question count.
                </p>
              </div>
            </div>

            <div className="card mt-7 p-6">
              {error && (
                <div role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/15 dark:text-red-300">
                  {error}
                </div>
              )}
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="practice-subject" className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Subject
                  </label>
                  <select
                    id="practice-subject"
                    className="input"
                    value={subjectId}
                    onChange={(event) => {
                      setSubjectId(event.target.value);
                      setTopicId("");
                    }}
                  >
                    <option value="">Select subject</option>
                    {subjects.map((subject) => (
                      <option key={subject.id} value={subject.id}>
                        {subject.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="practice-topic" className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Topic
                  </label>
                  <select
                    id="practice-topic"
                    className="input"
                    value={topicId}
                    onChange={(event) => setTopicId(event.target.value)}
                  >
                    <option value="">All topics</option>
                    {selectedSubject?.topics.map((topic) => (
                      <option key={topic.id} value={topic.id}>
                        {topic.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="practice-difficulty" className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Difficulty
                  </label>
                  <select
                    id="practice-difficulty"
                    className="input"
                    value={difficulty}
                    onChange={(event) => setDifficulty(event.target.value)}
                  >
                    <option value="">Mixed</option>
                    <option value="INTERMEDIATE">Intermediate</option>
                    <option value="ADVANCED">Advanced</option>
                    <option value="EXPERT">Expert</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="practice-limit" className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Questions
                  </label>
                  <select
                    id="practice-limit"
                    className="input"
                    value={limit}
                    onChange={(event) => setLimit(Number(event.target.value))}
                  >
                    <option value={5}>5 questions</option>
                    <option value={10}>10 questions</option>
                    <option value={20}>20 questions</option>
                  </select>
                </div>
              </div>
              <button onClick={start} disabled={loading} className="button-primary mt-6 w-full">
                {loading ? "Preparing..." : "Start practice"}
              </button>
            </div>

            {subjects.length > 0 && (
              <section className="mt-7">
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Available curriculum subjects
                </h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {subjects.map((subject) => (
                    <button
                      key={subject.id}
                      type="button"
                      onClick={() => {
                        setSubjectId(subject.id);
                        setTopicId("");
                      }}
                      className={`card-interactive p-4 text-left ${
                        subjectId === subject.id ? "border-indigo-500 ring-2 ring-indigo-500/20" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                          <BookOpenCheck size={16} />
                        </span>
                        <span className="text-[11px] font-semibold text-slate-400">
                          {subject.topics.length} topics
                        </span>
                      </div>
                      <p className="mt-3 text-sm font-bold text-[#12223d] dark:text-white">{subject.name}</p>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </PageTransition>
      </AppShell>
    );
  }

  const question = session.questions[current];
  const answeredCount = Object.keys(answers).length;
  const progressPct = Math.round(((current + 1) / session.questions.length) * 100);

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl">
        <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          Assessment monitoring is active. Switching tabs or leaving fullscreen will show a warning; browser security does not allow this page to block other tabs.
        </p>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">{question.subject}</p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Question {current + 1} of {session.questions.length} · {answeredCount} answered
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            <Timer size={16} /> Untimed
          </div>
        </div>

        <div className="mb-5 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-cyan-400 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="grid gap-5 lg:grid-cols-[1fr_220px]">
          <motion.div
            key={question.id}
            initial={{ opacity: 0, x: 8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.18 }}
            className="card p-6"
          >
            <div className="flex flex-wrap gap-2">
              <StatusPill tone="neutral">{question.difficulty}</StatusPill>
              <StatusPill tone="indigo">{question.cognitiveLevel}</StatusPill>
            </div>
            <h2 className="mt-5 text-xl font-semibold leading-8 text-[#12223d] dark:text-white">{question.statement}</h2>
            <div className="mt-6 space-y-3">
              {question.options.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setAnswers((old) => ({ ...old, [question.id]: option.id }))}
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
            <div className="mt-7 flex justify-between">
              <button
                type="button"
                disabled={current === 0}
                onClick={() => setCurrent((value) => value - 1)}
                className="button-secondary disabled:opacity-40"
              >
                <ArrowLeft size={16} /> Previous
              </button>
              {current < session.questions.length - 1 ? (
                <button type="button" onClick={() => setCurrent((value) => value + 1)} className="button-primary">
                  Next <ArrowRight size={16} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmOpen(true)}
                  disabled={loading}
                  className="button-primary"
                >
                  {loading ? "Submitting..." : "Submit practice"}
                </button>
              )}
            </div>
          </motion.div>

          <aside className="card h-fit p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-[#12223d] dark:text-white">Question palette</p>
              <Flag size={15} className="text-slate-400" />
            </div>
            <div className="mt-4 grid grid-cols-5 gap-2">
              {session.questions.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCurrent(index)}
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

        <ConfirmModal
          open={confirmOpen}
          title="Submit practice session?"
          description={`You have answered ${answeredCount} of ${session.questions.length} questions. Once submitted, your score and explanations will be shown.`}
          confirmLabel="Submit practice"
          busy={loading}
          onConfirm={() => void submit()}
          onCancel={() => setConfirmOpen(false)}
        />
      </div>
    </AppShell>
  );
}
