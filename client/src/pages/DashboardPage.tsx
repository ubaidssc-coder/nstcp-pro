import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Award, BookOpenCheck, Clock3, Sparkles, Target } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, getApiErrorMessage } from "../api";
import { AppShell } from "../components/Shell";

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
  }>;
  subjectProgress: Array<{ subject: { name: string }; attempts: number; correct: number }>;
  topicProgress: Array<{ topic: { name: string }; attempts: number; correct: number }>;
  weakTopics: string[];
};

export function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/dashboard").then(({ data }) => setData(data)).catch((error) => setError(getApiErrorMessage(error, "Unable to load dashboard"))).finally(() => setLoading(false));
  }, []);

  const subjectChart = (data?.subjectProgress || []).map((item) => ({
    name: item.subject.name.replace("Artificial Intelligence and Machine Learning", "AI & ML").replace("Information Security / Cyber Security", "Cyber Security"),
    accuracy: item.attempts ? Math.round((item.correct / item.attempts) * 100) : 0
  }));

  return (
    <AppShell>
      {loading ? <Skeleton /> : error ? <div className="card p-6 text-red-700">{error}</div> : data && (
        <>
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div><p className="text-xs font-bold uppercase tracking-[.16em] text-indigo-600">Preparation overview</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-[#12223d] sm:text-4xl">Your learning journey</h1><p className="mt-2 text-sm text-slate-500">A clear view of your practice, progress and next steps.</p></div>
            <Link to="/practice" className="button-primary !rounded-xl !px-5 !py-3">Continue practice <ArrowRight size={16} /></Link>
          </div>
          <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Metric icon={<Target />} label="Questions attempted" value={data.totalAttempted.toString()} />
            <Metric icon={<Award />} label="Overall accuracy" value={`${Math.round(data.accuracy)}%`} accent />
            <Metric icon={<BookOpenCheck />} label="Completed quizzes" value={data.completedQuizzes.toString()} />
            <Metric icon={<Clock3 />} label="Practice time" value={`${Math.round(data.practiceTimeSeconds / 3600)}h`} />
          </div>
          <section className="card mt-6 p-5 sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-base font-bold text-[#12223d]">Published mock examinations</h2><p className="mt-1 text-sm text-slate-500">Examinations available to all students</p></div><span className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">{data.availableExaminations.length} available</span></div>
            {data.availableExaminations.length ? <div className="mt-4 grid gap-3 md:grid-cols-2">
              {data.availableExaminations.map((examination) => <article key={examination.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2"><h3 className="font-semibold text-[#12223d]">{examination.title}</h3><span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700"><Clock3 size={13} />{Math.ceil(examination.durationSeconds / 60)} min</span></div>
                {examination.description && <p className="mt-2 text-sm leading-6 text-slate-600">{examination.description}</p>}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-slate-400">Published {new Date(examination.createdAt).toLocaleDateString()}</p><Link to={`/examinations/${examination.id}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:text-indigo-900">View and start <ArrowRight size={14} /></Link></div>
              </article>)}
            </div> : <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-5 py-7 text-center text-sm text-slate-500">No mock examinations have been published yet.</div>}
          </section>
          <div className="mt-6 grid gap-6 xl:grid-cols-[1.6fr_.8fr]">
            <div className="card overflow-hidden p-5 sm:p-6">
              <div className="flex items-center justify-between gap-4"><div><p className="text-base font-bold text-[#12223d]">Subject performance</p><p className="mt-1 text-sm text-slate-500">Accuracy across your attempted subjects</p></div><span className="hidden items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 sm:inline-flex"><Sparkles size={14} /> Performance</span></div>
              <div className="mt-5 h-72">
                {subjectChart.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={subjectChart} layout="vertical" margin={{ left: 12, right: 20, top: 4, bottom: 4 }}>
                      <CartesianGrid stroke="#edf0f6" horizontal={false} />
                      <XAxis type="number" domain={[0, 100]} tickFormatter={(value) => `${value}%`} tick={{ fill: "#94a3b8", fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="name" width={125} tick={{ fill: "#64748b", fontSize: 11 }} axisLine={false} tickLine={false} />
                      <Tooltip cursor={{ fill: "#f8f9fc" }} contentStyle={{ border: "1px solid #e8ebf2", borderRadius: 12, boxShadow: "0 8px 24px rgba(15,23,42,.08)" }} formatter={(value) => [`${value}%`, "Accuracy"]} />
                      <Bar dataKey="accuracy" fill="#4f46e5" radius={[0, 7, 7, 0]} barSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : <EmptyChart text="Complete a quiz to build subject performance." />}
              </div>
            </div>
            <div className="card p-5 sm:p-6">
              <div className="flex items-center justify-between"><div><p className="text-base font-bold text-[#12223d]">Recommended focus</p><p className="mt-1 text-sm text-slate-500">Topics to revisit next</p></div><span className="grid h-9 w-9 place-items-center rounded-xl bg-amber-50 text-amber-600"><Target size={18} /></span></div>
              {data.weakTopics.length ? (
                <div className="mt-5 space-y-2.5">{data.weakTopics.slice(0, 5).map((topic, index) => <div key={topic} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-xs font-bold text-amber-700">0{index + 1}</span><span className="min-w-0 flex-1 text-sm font-medium text-slate-700">{topic}</span><span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-700">Review</span></div>)}</div>
              ) : <div className="my-7 rounded-2xl bg-emerald-50/70 px-4 py-6 text-center"><div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-white text-emerald-600 shadow-sm"><Target size={21} /></div><p className="mt-3 text-sm font-semibold text-slate-700">No weak topics detected</p><p className="mt-1 text-xs leading-5 text-slate-500">Keep practising to refine recommendations.</p></div>}
              <Link to="/practice" className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 py-3 text-sm font-semibold text-indigo-700 transition hover:border-indigo-200 hover:bg-indigo-50">Target weak areas <ArrowRight size={15} /></Link>
            </div>
          </div>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="card p-5 sm:p-6"><p className="text-base font-bold text-[#12223d]">Answer breakdown</p><p className="mt-1 text-sm text-slate-500">Your overall response accuracy</p><div className="mt-5 flex flex-wrap items-center gap-6"><div aria-label={`${Math.round(data.accuracy)}% overall accuracy`} className="grid h-28 w-28 shrink-0 place-items-center rounded-full p-2" style={{ background: `conic-gradient(#4f46e5 ${Math.max(0, Math.min(100, data.accuracy))}%, #e8ecf5 0)` }}><div className="grid h-full w-full place-items-center rounded-full bg-white text-xl font-bold text-[#12223d]">{Math.round(data.accuracy)}%</div></div><div className="space-y-3"><p className="text-sm text-slate-600"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full bg-indigo-600" />Correct <strong className="ml-1 text-slate-900">{data.correctAnswers}</strong></p><p className="text-sm text-slate-600"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full bg-slate-300" />Incorrect <strong className="ml-1 text-slate-900">{data.incorrectAnswers}</strong></p></div></div></div>
            <div className="card p-5 sm:p-6"><p className="text-base font-bold text-[#12223d]">Examination progress</p><p className="mt-1 text-sm text-slate-500">Completed assessments so far</p><div className="mt-5 grid grid-cols-2 gap-3"><div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4"><p className="text-2xl font-bold text-[#12223d]">{data.completedQuizzes}</p><p className="mt-1 text-xs font-medium text-slate-500">Practice quizzes</p></div><div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4"><p className="text-2xl font-bold text-[#12223d]">{data.completedMocks}</p><p className="mt-1 text-xs font-medium text-slate-500">Mock examinations</p></div></div></div>
          </div>
        </>
      )}
    </AppShell>
  );
}

function Metric({ icon, label, value, accent = false }: { icon: React.ReactNode; label: string; value: string; accent?: boolean }) {
  return <div className="card group p-5 transition hover:-translate-y-0.5 hover:shadow-md"><div className={`grid h-10 w-10 place-items-center rounded-xl ${accent ? "bg-indigo-50 text-indigo-600" : "bg-slate-50 text-slate-500"}`}>{icon}</div><p className="mt-5 text-2xl font-bold tracking-tight text-[#12223d]">{value}</p><p className="mt-1 text-xs font-medium text-slate-500">{label}</p></div>;
}

function EmptyChart({ text }: { text: string }) { return <div className="grid h-full place-items-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-5 text-center text-sm text-slate-500">{text}</div>; }

function Skeleton() { return <div><div className="mb-7 h-20 max-w-md animate-pulse rounded-2xl bg-slate-200/60" /><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[1, 2, 3, 4].map((item) => <div key={item} className="h-36 animate-pulse rounded-2xl bg-white shadow-sm" />)}</div><div className="mt-6 grid gap-6 xl:grid-cols-[1.6fr_.8fr]"><div className="h-96 animate-pulse rounded-2xl bg-white shadow-sm" /><div className="h-96 animate-pulse rounded-2xl bg-white shadow-sm" /></div></div>; }
