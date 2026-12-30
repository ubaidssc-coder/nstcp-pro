import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight, Award, BookOpenCheck, CalendarClock, CheckCircle2, Clock3,
  History, ShieldCheck, Sparkles, Target
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, getApiErrorMessage } from "../api";
import { useAuth } from "../App";
import { AppShell, PartnerLogos } from "../components/Shell";
import { AnimatedNumber, ConfirmModal, PageTransition, StatusPill } from "../components/ui";

type DashboardData = {
  totalAttempted: number;
  correctAnswers: number;
  incorrectAnswers: number;
  accuracy: number;
  completedQuizzes: number;
  completedMocks: number;
  practiceTimeSeconds: number;
  availableExaminations: Array<{
    id: string;
    title: string;
    description: string;
    durationSeconds: number;
    createdAt: string;
    updatedAt?: string;
  }>;
  subjectProgress: Array<{ subject: { name: string }; attempts: number; correct: number }>;
  topicProgress: Array<{ topic: { name: string }; attempts: number; correct: number }>;
  recentAttempts?: Array<{ id: string; score: number | null; submittedAt: string | null }>;
  weakTopics: string[];
};

type PracticeScenarioSummary = {
  id: string;
  title: string;
  category: string;
  difficulty: string;
  problemDescription: string;
};

type NsctExamCard = {
  examinationId: string;
  title: string;
  code: string;
  sittingType: string;
  startTime: string;
  totalDurationMin: number;
  partADurationMin: number;
  partBDurationMin: number;
  eligible: boolean;
  registered: boolean;
  studentStatus: string;
  attemptId: string | null;
};

function formatCountdown(targetIso: string, nowMs: number): string | null {
  const diffMs = new Date(targetIso).getTime() - nowMs;
  if (diffMs <= 0) return null;
  const totalMins = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [practiceScenarios, setPracticeScenarios] = useState<PracticeScenarioSummary[]>([]);
  const [nsctExams, setNsctExams] = useState<NsctExamCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [confirmAction, setConfirmAction] = useState<{
    type: "register" | "start";
    exam: NsctExamCard;
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    api
      .get("/dashboard")
      .then(({ data }) => setData(data))
      .catch((err) => setError(getApiErrorMessage(err, "Unable to load dashboard")))
      .finally(() => setLoading(false));
    api
      .get<PracticeScenarioSummary[]>("/prompt-scenarios/practice")
      .then((res) => {
        if (Array.isArray(res?.data)) setPracticeScenarios(res.data);
      })
      .catch(() => {});
    api
      .get<{ examinations: NsctExamCard[] }>("/nsct-examinations")
      .then((res) => {
        if (Array.isArray(res?.data?.examinations)) setNsctExams(res.data.examinations);
      })
      .catch(() => {});
  }, []);

  const registerForNsct = async (examId: string) => {
    setActionBusy(true);
    try {
      await api.post(`/nsct-examinations/${examId}/register`);
      const { data: refreshed } = await api.get<{ examinations: NsctExamCard[] }>("/nsct-examinations");
      setNsctExams(refreshed.examinations || []);
      setConfirmAction(null);
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to confirm registration"));
    } finally {
      setActionBusy(false);
    }
  };

  const launchNsct = async (examId: string) => {
    setActionBusy(true);
    try {
      const { data: started } = await api.post<{ attemptId: string }>(`/nsct-examinations/${examId}/start`);
      setConfirmAction(null);
      navigate(`/nsct-examinations/attempts/${started.attemptId}`);
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to launch NSCT sitting"));
    } finally {
      setActionBusy(false);
    }
  };

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  const visibleExaminations = (data?.availableExaminations || []).filter(
    (exam) => !exam.updatedAt || nowMs <= new Date(exam.updatedAt).getTime() + exam.durationSeconds * 1000
  );

  const subjectChart = (data?.subjectProgress || []).map((item) => ({
    name: item.subject.name
      .replace("Artificial Intelligence and Machine Learning", "AI & ML")
      .replace("Information Security / Cyber Security", "Cyber Security"),
    accuracy: item.attempts ? Math.round((item.correct / item.attempts) * 100) : 0
  }));

  const firstName = user?.fullName?.split(/\s+/)[0] || "Student";
  const readyNsctExam = nsctExams.find((ex) => ex.studentStatus === "Ready to Start" || ex.studentStatus === "In Progress");
  const practiceHours = data ? Math.round((data.practiceTimeSeconds / 3600) * 10) / 10 : 0;

  return (
    <AppShell>
      {loading ? (
        <Skeleton />
      ) : error ? (
        <div role="alert" className="card p-5 text-sm text-red-700 dark:text-red-400">
          {error}
        </div>
      ) : (
        data && (
          <PageTransition>
            <div className="space-y-5">
              {/* Compact Welcome Banner */}
              <section className="rounded-2xl border border-slate-800/80 bg-[#0b1533] px-5 py-4 text-white shadow-sm sm:px-6 sm:py-5">
                <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-200">
                        <Sparkles size={11} /> Student Workspace
                      </span>
                      <span className="text-xs text-slate-400">
                        {readyNsctExam
                          ? `Next action: ${readyNsctExam.title}`
                          : visibleExaminations.length > 0
                          ? `${visibleExaminations.length} mock exam${visibleExaminations.length > 1 ? "s" : ""} available`
                          : "Ready for focused preparation"}
                      </span>
                    </div>
                    <h1 className="mt-2 text-xl font-bold tracking-tight sm:text-2xl">
                      Welcome back, {firstName}
                    </h1>
                    <p className="mt-0.5 text-xs leading-5 text-slate-300 sm:text-sm">
                      Track your NSCT examination schedule, practice subject MCQs, and refine prompt engineering skills.
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                    {readyNsctExam ? (
                      readyNsctExam.studentStatus === "In Progress" && readyNsctExam.attemptId ? (
                        <Link
                          to={`/nsct-examinations/attempts/${readyNsctExam.attemptId}`}
                          className="button-primary !rounded-xl !px-4 !py-2.5 text-xs sm:text-sm"
                        >
                          Resume NSCT Sitting <ArrowRight size={15} />
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmAction({ type: "start", exam: readyNsctExam })}
                          className="button-primary !rounded-xl !px-4 !py-2.5 text-xs sm:text-sm"
                        >
                          Start NSCT Sitting <ArrowRight size={15} />
                        </button>
                      )
                    ) : (
                      <Link to="/practice" className="button-primary !rounded-xl !px-4 !py-2.5 text-xs sm:text-sm">
                        Continue Practice <ArrowRight size={15} />
                      </Link>
                    )}
                  </div>
                </div>

                <div className="mt-3.5 border-t border-white/10 pt-3">
                  <PartnerLogos inverse />
                </div>
              </section>

              {/* Four Compact Learning Statistics */}
              <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                <Metric
                  icon={<Target size={17} />}
                  label="Questions Attempted"
                  value={data.totalAttempted}
                  hint={data.totalAttempted ? `${data.correctAnswers} correct responses` : "Start a quiz to track"}
                />
                <Metric
                  icon={<Award size={17} />}
                  label="Overall Accuracy"
                  value={Math.round(data.accuracy)}
                  suffix="%"
                  accent
                  progress={Math.round(data.accuracy)}
                  hint={data.totalAttempted ? "Across all attempts" : "No attempts yet"}
                />
                <Metric
                  icon={<BookOpenCheck size={17} />}
                  label="Completed Quizzes"
                  value={data.completedQuizzes}
                  hint={`${data.completedMocks} mock exam${data.completedMocks === 1 ? "" : "s"} completed`}
                />
                <Metric
                  icon={<Clock3 size={17} />}
                  label="Practice Time"
                  value={practiceHours}
                  suffix="h"
                  hint={data.practiceTimeSeconds > 0 ? "Active study time" : "Begin practicing"}
                />
              </div>

              {/* Highest Priority: Examination Center */}
              <section id="my-examinations" className="card border-indigo-200/80 p-5 dark:border-indigo-500/30 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                      <ShieldCheck size={18} />
                    </span>
                    <div>
                      <h2 className="text-base font-bold text-[#12223d] dark:text-white">My NSCT Examinations</h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Official 150-minute sitting (Part A 120m MCQ + Part B 30m Prompt Writing)
                      </p>
                    </div>
                  </div>
                  <StatusPill tone="indigo">{nsctExams.length} scheduled</StatusPill>
                </div>

                {nsctExams.length ? (
                  <div className="mt-4 grid gap-3.5 md:grid-cols-2">
                    {nsctExams.map((ex) => {
                      const countdown = formatCountdown(ex.startTime, nowMs);
                      const isReady = ex.studentStatus === "Ready to Start";
                      const isInProgress = ex.studentStatus === "In Progress";
                      const isResultReady = ex.studentStatus === "Result Published";
                      const isCompleted = ex.studentStatus === "Evaluation Pending" || ex.studentStatus === "Completed";

                      return (
                        <article
                          key={ex.examinationId}
                          className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-slate-50/50 p-4 transition hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-indigo-500/40"
                        >
                          <div>
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <h3 className="truncate font-semibold text-[#12223d] dark:text-white">{ex.title}</h3>
                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                  {ex.code} · {ex.sittingType === "JANUARY_MAIN" ? "January Main Sitting" : "Second Sitting"}
                                </p>
                              </div>
                              <StatusPill
                                tone={
                                  isReady || isResultReady
                                    ? "emerald"
                                    : isInProgress
                                    ? "amber"
                                    : "indigo"
                                }
                              >
                                {ex.studentStatus}
                              </StatusPill>
                            </div>

                            <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-slate-200/70 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                              <div>
                                <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">Date &amp; Start</span>
                                <span className="font-medium text-slate-700 dark:text-slate-200">
                                  {new Date(ex.startTime).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                                </span>
                              </div>
                              <div>
                                <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">Duration</span>
                                <span className="font-medium text-slate-700 dark:text-slate-200">
                                  {ex.totalDurationMin} min ({ex.partADurationMin}m + {ex.partBDurationMin}m)
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-800">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <StatusPill tone={ex.registered ? "emerald" : ex.eligible ? "amber" : "neutral"}>
                                {ex.registered ? "Registered" : ex.eligible ? "Unconfirmed" : "Not Eligible"}
                              </StatusPill>
                              {countdown && (
                                <span className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400">
                                  <CalendarClock size={13} /> Starts in {countdown}
                                </span>
                              )}
                            </div>

                            <div>
                              {!ex.registered && ex.eligible ? (
                                <button
                                  type="button"
                                  onClick={() => setConfirmAction({ type: "register", exam: ex })}
                                  className="button-primary !rounded-lg !px-3.5 !py-1.5 text-xs"
                                >
                                  Register
                                </button>
                              ) : isReady ? (
                                <button
                                  type="button"
                                  onClick={() => setConfirmAction({ type: "start", exam: ex })}
                                  className="button-primary !rounded-lg !px-3.5 !py-1.5 text-xs"
                                >
                                  Start Examination <ArrowRight size={13} />
                                </button>
                              ) : isInProgress && ex.attemptId ? (
                                <Link
                                  to={`/nsct-examinations/attempts/${ex.attemptId}`}
                                  className="button-primary !rounded-lg !px-3.5 !py-1.5 text-xs"
                                >
                                  Resume Sitting <ArrowRight size={13} />
                                </Link>
                              ) : (isResultReady || isCompleted) && ex.attemptId ? (
                                <Link
                                  to={`/nsct-examinations/attempts/${ex.attemptId}/result`}
                                  className="button-secondary !rounded-lg !px-3.5 !py-1.5 text-xs"
                                >
                                  View Details
                                </Link>
                              ) : (
                                <button
                                  type="button"
                                  disabled
                                  title="Examination is not currently open to start"
                                  className="button-secondary cursor-not-allowed !rounded-lg !px-3.5 !py-1.5 text-xs opacity-50"
                                >
                                  {ex.studentStatus}
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-5 py-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                    No official NSCT examination sittings are scheduled for your cohort yet.
                  </div>
                )}
              </section>

              {/* Practice & Mock Examinations */}
              <div className="grid gap-5 lg:grid-cols-2">
                {/* Published mock examinations */}
                <section className="card flex flex-col p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-[#12223d] dark:text-white">Published mock examinations</h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Timed MCQ mock tests for self-assessment</p>
                    </div>
                    <StatusPill tone="emerald">{visibleExaminations.length} available</StatusPill>
                  </div>
                  {visibleExaminations.length ? (
                    <div className="mt-4 space-y-2.5">
                      {visibleExaminations.map((examination) => (
                        <article
                          key={examination.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 p-3.5 transition hover:border-indigo-300 dark:border-slate-800 dark:hover:border-indigo-500/40"
                        >
                          <div className="min-w-0 flex-1">
                            <h3 className="truncate text-sm font-semibold text-[#12223d] dark:text-white">{examination.title}</h3>
                            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                              <span className="font-medium text-indigo-600 dark:text-indigo-400">
                                {Math.ceil(examination.durationSeconds / 60)} min
                              </span>
                              <span>· Published {new Date(examination.createdAt).toLocaleDateString()}</span>
                            </p>
                          </div>
                          <Link
                            to={`/examinations/${examination.id}`}
                            className="button-secondary shrink-0 !rounded-lg !px-3 !py-1.5 text-xs text-indigo-700 dark:text-indigo-300"
                          >
                            Attempt <ArrowRight size={13} />
                          </Link>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                      <p>No mock examinations have been published yet.</p>
                      <Link to="/practice" className="mt-2 font-semibold text-indigo-600 hover:underline dark:text-indigo-400">
                        Practice subject MCQs instead →
                      </Link>
                    </div>
                  )}
                </section>

                {/* AI Prompt Engineering Practice Scenarios */}
                <section className="card flex flex-col p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-[#12223d] dark:text-white">AI Prompt Practice</h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Instant 6-dimension Groq LLM evaluation</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusPill tone="cyan">{practiceScenarios.length} scenarios</StatusPill>
                      <Link
                        to="/prompt-assessments"
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 dark:text-indigo-400"
                      >
                        Graded tests →
                      </Link>
                    </div>
                  </div>
                  {practiceScenarios.length ? (
                    <div className="mt-4 space-y-2.5">
                      {practiceScenarios.slice(0, 4).map((scenario) => (
                        <article
                          key={scenario.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 p-3.5 transition hover:border-indigo-300 dark:border-slate-800 dark:hover:border-indigo-500/40"
                        >
                          <div className="min-w-0 flex-1">
                            <h3 className="truncate text-sm font-semibold text-[#12223d] dark:text-white">{scenario.title}</h3>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <StatusPill tone="indigo">{scenario.category}</StatusPill>
                              <StatusPill tone="neutral">{scenario.difficulty}</StatusPill>
                            </div>
                          </div>
                          <Link
                            to={`/prompt-practice/${scenario.id}`}
                            className="button-secondary shrink-0 !rounded-lg !px-3 !py-1.5 text-xs text-indigo-700 dark:text-indigo-300"
                          >
                            Practice <ArrowRight size={13} />
                          </Link>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                      <p>No prompt practice scenarios have been published yet.</p>
                      <Link to="/prompt-assessments" className="mt-2 font-semibold text-indigo-600 hover:underline dark:text-indigo-400">
                        View graded prompt assessments →
                      </Link>
                    </div>
                  )}
                </section>
              </div>

              {/* Compact Analytics, Recommended Focus & Recent Activity */}
              <div className="grid gap-5 xl:grid-cols-[1.35fr_.9fr_.75fr]">
                <div className="card overflow-hidden p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-[#12223d] dark:text-white">Subject performance</h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Accuracy across attempted subjects</p>
                    </div>
                    <StatusPill tone="indigo">Accuracy</StatusPill>
                  </div>
                  <div className="mt-4 h-60">
                    {subjectChart.length ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={subjectChart} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }}>
                          <CartesianGrid stroke="#edf0f6" strokeOpacity={0.35} horizontal={false} />
                          <XAxis
                            type="number"
                            domain={[0, 100]}
                            tickFormatter={(value) => `${value}%`}
                            tick={{ fill: "#94a3b8", fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis
                            type="category"
                            dataKey="name"
                            width={115}
                            tick={{ fill: "#64748b", fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            cursor={{ fill: "rgba(99, 102, 241, 0.06)" }}
                            contentStyle={{
                              border: "1px solid rgba(148,163,184,0.2)",
                              borderRadius: 12,
                              boxShadow: "0 8px 24px rgba(15,23,42,.12)"
                            }}
                            formatter={(value) => [`${value}%`, "Accuracy"]}
                          />
                          <Bar dataKey="accuracy" fill="#4f46e5" radius={[0, 6, 6, 0]} barSize={16} />
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <EmptyChart text="Complete a practice quiz to build subject performance." />
                    )}
                  </div>
                </div>

                <div className="card flex flex-col justify-between p-5">
                  <div>
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-base font-bold text-[#12223d] dark:text-white">Recommended focus</h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Topics to revisit next</p>
                      </div>
                      <Target size={17} className="text-amber-500" />
                    </div>
                    {data.weakTopics.length ? (
                      <div className="mt-4 space-y-2">
                        {data.weakTopics.slice(0, 4).map((topic, index) => (
                          <div
                            key={topic}
                            className="flex items-center gap-2.5 rounded-xl border border-slate-100 px-3 py-2 dark:border-slate-800"
                          >
                            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-amber-50 text-[11px] font-bold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                              0{index + 1}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700 dark:text-slate-200">{topic}</span>
                            <StatusPill tone="amber">Review</StatusPill>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="my-5 rounded-xl bg-emerald-50/70 px-4 py-5 text-center dark:bg-emerald-500/10">
                        <CheckCircle2 size={20} className="mx-auto text-emerald-600 dark:text-emerald-400" />
                        <p className="mt-2 text-xs font-semibold text-slate-700 dark:text-slate-200">No weak topics detected</p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Keep practicing to refine recommendations.</p>
                      </div>
                    )}
                  </div>
                  <Link
                    to="/practice"
                    className="button-secondary mt-3 flex w-full !rounded-xl !py-2.5 text-xs text-indigo-700 dark:text-indigo-300"
                  >
                    Target weak areas <ArrowRight size={14} />
                  </Link>
                </div>

                <div className="card p-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-bold text-[#12223d] dark:text-white">Recent activity</h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Latest quiz attempts</p>
                    </div>
                    <History size={17} className="text-slate-400" />
                  </div>
                  {data.recentAttempts && data.recentAttempts.length > 0 ? (
                    <ul className="mt-4 space-y-2">
                      {data.recentAttempts.slice(0, 5).map((attempt) => (
                        <li
                          key={attempt.id}
                          className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-xs dark:border-slate-800"
                        >
                          <span className="font-medium text-slate-700 dark:text-slate-200">
                            {attempt.submittedAt ? new Date(attempt.submittedAt).toLocaleDateString() : "Submitted"}
                          </span>
                          <StatusPill tone={(attempt.score ?? 0) >= 60 ? "emerald" : "amber"}>
                            {Math.round(attempt.score ?? 0)}%
                          </StatusPill>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="mt-4 rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      No recent quiz attempts yet. Start a practice session to track activity.
                    </div>
                  )}
                </div>
              </div>
            </div>

            <ConfirmModal
              open={Boolean(confirmAction)}
              title={
                confirmAction?.type === "register"
                  ? "Confirm NSCT Examination Registration"
                  : "Start NSCT Examination Sitting?"
              }
              description={
                confirmAction?.type === "register"
                  ? `Confirm your registration for "${confirmAction.exam.title}" (${confirmAction.exam.code}).`
                  : `You are about to start "${confirmAction?.exam.title}" (${confirmAction?.exam.totalDurationMin} minutes continuous sitting: Part A + Part B). Ensure a stable connection before proceeding.`
              }
              confirmLabel={confirmAction?.type === "register" ? "Confirm Registration" : "Start Examination"}
              busy={actionBusy}
              onConfirm={() => {
                if (!confirmAction) return;
                if (confirmAction.type === "register") {
                  void registerForNsct(confirmAction.exam.examinationId);
                } else {
                  void launchNsct(confirmAction.exam.examinationId);
                }
              }}
              onCancel={() => setConfirmAction(null)}
            />
          </PageTransition>
        )
      )}
    </AppShell>
  );
}

function Metric({
  icon,
  label,
  value,
  suffix = "",
  accent = false,
  progress,
  hint
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  suffix?: string;
  accent?: boolean;
  progress?: number;
  hint?: string;
}) {
  return (
    <div className="card-interactive flex flex-col justify-between p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</span>
        <span
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
            accent
              ? "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300"
              : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
          }`}
        >
          {icon}
        </span>
      </div>
      <div className="mt-3">
        <p className="text-2xl font-bold tracking-tight text-[#12223d] dark:text-white">
          <AnimatedNumber value={value} suffix={suffix} />
        </p>
        {typeof progress === "number" && (
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
            />
          </div>
        )}
        {hint && <p className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500">{hint}</p>}
      </div>
    </div>
  );
}

function EmptyChart({ text }: { text: string }) {
  return (
    <div className="grid h-full place-items-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
      {text}
    </div>
  );
}

function Skeleton() {
  return (
    <div className="space-y-5">
      <div className="h-28 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/60" />
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((item) => (
          <div key={item} className="h-28 animate-pulse rounded-2xl bg-white shadow-sm dark:bg-slate-900" />
        ))}
      </div>
      <div className="h-44 animate-pulse rounded-2xl bg-white shadow-sm dark:bg-slate-900" />
    </div>
  );
}
