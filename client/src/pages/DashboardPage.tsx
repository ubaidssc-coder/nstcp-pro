import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowRight, Award, BookOpenCheck, CheckCircle2, Clock3,
  History, Layers3, Sparkles, Target
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, getApiErrorMessage } from "../api";
import { useAuth } from "../App";
import { AppShell, PartnerLogos } from "../components/Shell";
import { AnimatedNumber, PageTransition, ProgressRing, StatusPill } from "../components/ui";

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

export function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    api
      .get("/dashboard")
      .then(({ data }) => setData(data))
      .catch((error) => setError(getApiErrorMessage(error, "Unable to load dashboard")))
      .finally(() => setLoading(false));
  }, []);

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

  return (
    <AppShell>
      {loading ? (
        <Skeleton />
      ) : error ? (
        <div role="alert" className="card p-6 text-red-700 dark:text-red-400">
          {error}
        </div>
      ) : (
        data && (
          <PageTransition>
            {/* Hero welcome banner */}
            <section className="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#070d1f] via-[#0f1d45] to-[#1e1b4b] px-6 py-7 text-white shadow-xl shadow-indigo-950/20 ring-1 ring-white/10 sm:px-8 sm:py-9">
              <div className="bg-grid-pattern pointer-events-none absolute inset-0 opacity-20" />
              <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full bg-cyan-400/15 blur-3xl" />
              <div className="relative flex flex-wrap items-end justify-between gap-5">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[.16em] text-cyan-200">
                    <Sparkles size={12} /> Preparation overview
                  </span>
                  <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
                    Your learning journey, {firstName}
                  </h1>
                  <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">
                    A clear view of your practice, subject mastery, and upcoming mock examinations.
                  </p>
                </div>
                <Link to="/practice" className="button-primary !rounded-xl !px-5 !py-3">
                  Continue practice <ArrowRight size={16} />
                </Link>
              </div>
              <div className="relative mt-5 border-t border-white/10 pt-4">
                <PartnerLogos inverse />
              </div>
            </section>

            {/* Animated KPI cards */}
            <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Metric icon={<Target />} label="Questions attempted" value={data.totalAttempted} />
              <Metric icon={<Award />} label="Overall accuracy" value={Math.round(data.accuracy)} suffix="%" accent />
              <Metric icon={<BookOpenCheck />} label="Completed quizzes" value={data.completedQuizzes} />
              <Metric icon={<Clock3 />} label="Practice time" value={Math.round(data.practiceTimeSeconds / 3600)} suffix="h" />
            </div>

            {/* Published mock examinations */}
            <section className="card mt-6 p-5 sm:p-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#12223d] dark:text-white">Published mock examinations</h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Examinations available to all students</p>
                </div>
                <StatusPill tone="emerald">{visibleExaminations.length} available</StatusPill>
              </div>
              {visibleExaminations.length ? (
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  {visibleExaminations.map((examination) => (
                    <article
                      key={examination.id}
                      className="card-interactive rounded-xl p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h3 className="font-semibold text-[#12223d] dark:text-white">{examination.title}</h3>
                        <StatusPill tone="indigo">
                          <Clock3 size={12} />
                          {Math.ceil(examination.durationSeconds / 60)} min
                        </StatusPill>
                      </div>
                      {examination.description && (
                        <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{examination.description}</p>
                      )}
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-slate-400">
                          Published {new Date(examination.createdAt).toLocaleDateString()}
                        </p>
                        <Link
                          to={`/examinations/${examination.id}`}
                          className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300"
                        >
                          View and start <ArrowRight size={14} />
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-5 py-7 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                  No mock examinations have been published yet.
                </div>
              )}
            </section>

            {/* Analytics & Recommended Focus */}
            <div className="mt-6 grid gap-6 xl:grid-cols-[1.6fr_.8fr]">
              <div className="card overflow-hidden p-5 sm:p-6">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-base font-bold text-[#12223d] dark:text-white">Subject performance</p>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Accuracy across your attempted subjects</p>
                  </div>
                  <StatusPill tone="indigo">
                    <Sparkles size={12} /> Performance
                  </StatusPill>
                </div>
                <div className="mt-5 h-72">
                  {subjectChart.length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={subjectChart} layout="vertical" margin={{ left: 12, right: 20, top: 4, bottom: 4 }}>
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
                          width={125}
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
                        <Bar dataKey="accuracy" fill="#4f46e5" radius={[0, 7, 7, 0]} barSize={18} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <EmptyChart text="Complete a quiz to build subject performance." />
                  )}
                </div>
              </div>

              <div className="card p-5 sm:p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-base font-bold text-[#12223d] dark:text-white">Recommended focus</p>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Topics to revisit next</p>
                  </div>
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300">
                    <Target size={18} />
                  </span>
                </div>
                {data.weakTopics.length ? (
                  <div className="mt-5 space-y-2.5">
                    {data.weakTopics.slice(0, 5).map((topic, index) => (
                      <div
                        key={topic}
                        className="flex items-center gap-3 rounded-xl border border-slate-100 p-3 dark:border-slate-800"
                      >
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-xs font-bold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                          0{index + 1}
                        </span>
                        <span className="min-w-0 flex-1 text-sm font-medium text-slate-700 dark:text-slate-200">{topic}</span>
                        <StatusPill tone="amber">Review</StatusPill>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="my-7 rounded-2xl bg-emerald-50/70 px-4 py-6 text-center dark:bg-emerald-500/10">
                    <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-white text-emerald-600 shadow-sm dark:bg-slate-900 dark:text-emerald-400">
                      <CheckCircle2 size={21} />
                    </div>
                    <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-200">No weak topics detected</p>
                    <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">
                      Keep practicing to refine recommendations.
                    </p>
                  </div>
                )}
                <Link
                  to="/practice"
                  className="button-secondary mt-5 flex w-full !rounded-xl !py-3 text-indigo-700 dark:text-indigo-300"
                >
                  Target weak areas <ArrowRight size={15} />
                </Link>
              </div>
            </div>

            {/* Subject mastery cards when subjectProgress exists */}
            {data.subjectProgress.length > 0 && (
              <section className="card mt-6 p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-[#12223d] dark:text-white">Subject mastery breakdown</h2>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Completion and accuracy per subject</p>
                  </div>
                  <Layers3 size={19} className="text-indigo-500" />
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {data.subjectProgress.map((item) => {
                    const pct = item.attempts ? Math.round((item.correct / item.attempts) * 100) : 0;
                    return (
                      <div key={item.subject.name} className="rounded-xl border border-slate-100 p-4 dark:border-slate-800">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{item.subject.name}</p>
                          <span className="text-xs font-bold tabular-nums text-indigo-600 dark:text-indigo-400">{pct}%</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {item.correct} / {item.attempts} correct
                        </p>
                        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${pct}%` }}
                            transition={{ duration: 0.6, ease: "easeOut" }}
                            className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-cyan-400"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Answer breakdown, examination progress & recent activity */}
            <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <div className="card p-5 sm:p-6">
                <p className="text-base font-bold text-[#12223d] dark:text-white">Answer breakdown</p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Your overall response accuracy</p>
                <div className="mt-5 flex flex-wrap items-center gap-6">
                  <ProgressRing percentage={data.accuracy} label={`${Math.round(data.accuracy)}% overall accuracy`} />
                  <div className="space-y-3">
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full bg-indigo-600" />
                      Correct <strong className="ml-1 text-slate-900 dark:text-white">{data.correctAnswers}</strong>
                    </p>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-slate-600" />
                      Incorrect <strong className="ml-1 text-slate-900 dark:text-white">{data.incorrectAnswers}</strong>
                    </p>
                  </div>
                </div>
              </div>

              <div className="card p-5 sm:p-6">
                <p className="text-base font-bold text-[#12223d] dark:text-white">Examination progress</p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Completed assessments so far</p>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/60">
                    <p className="text-2xl font-bold text-[#12223d] dark:text-white">
                      <AnimatedNumber value={data.completedQuizzes} />
                    </p>
                    <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">Practice quizzes</p>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/60">
                    <p className="text-2xl font-bold text-[#12223d] dark:text-white">
                      <AnimatedNumber value={data.completedMocks} />
                    </p>
                    <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">Mock examinations</p>
                  </div>
                </div>
              </div>

              <div className="card p-5 sm:p-6 md:col-span-2 xl:col-span-1">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-base font-bold text-[#12223d] dark:text-white">Recent activity</p>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Latest submitted quiz attempts</p>
                  </div>
                  <History size={18} className="text-slate-400" />
                </div>
                {data.recentAttempts && data.recentAttempts.length > 0 ? (
                  <ul className="mt-4 space-y-2">
                    {data.recentAttempts.slice(0, 4).map((attempt) => (
                      <li
                        key={attempt.id}
                        className="flex items-center justify-between rounded-xl border border-slate-100 px-3.5 py-2.5 text-xs dark:border-slate-800"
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
                  <p className="mt-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No recent quiz attempts yet. Start a practice session to track activity.
                  </p>
                )}
              </div>
            </div>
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
  accent = false
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  suffix?: string;
  accent?: boolean;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="card-interactive p-5"
    >
      <div
        className={`grid h-10 w-10 place-items-center rounded-xl ${
          accent
            ? "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300"
            : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
        }`}
      >
        {icon}
      </div>
      <p className="mt-5 text-2xl font-bold tracking-tight text-[#12223d] dark:text-white">
        <AnimatedNumber value={value} suffix={suffix} />
      </p>
      <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
    </motion.div>
  );
}

function EmptyChart({ text }: { text: string }) {
  return (
    <div className="grid h-full place-items-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-5 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
      {text}
    </div>
  );
}

function Skeleton() {
  return (
    <div>
      <div className="mb-7 h-32 animate-pulse rounded-3xl bg-slate-200/70 dark:bg-slate-800/60" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((item) => (
          <div key={item} className="h-36 animate-pulse rounded-2xl bg-white shadow-sm dark:bg-slate-900" />
        ))}
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1.6fr_.8fr]">
        <div className="h-96 animate-pulse rounded-2xl bg-white shadow-sm dark:bg-slate-900" />
        <div className="h-96 animate-pulse rounded-2xl bg-white shadow-sm dark:bg-slate-900" />
      </div>
    </div>
  );
}
