import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, LoaderCircle, Sparkles, Wand2 } from "lucide-react";
import { PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer, Tooltip } from "recharts";
import { api, getApiErrorMessage } from "../api";
import { AppShell } from "../components/Shell";
import { PageTransition, ProgressRing, StatusPill } from "../components/ui";

type ResultPayload = {
  attemptId: string;
  assessment: { id: string; title: string; totalMarks: number; resultVisibility: string };
  scenario: { title: string; category: string; difficulty: string };
  submittedAt: string;
  promptText: string;
  wordCount: number;
  charCount: number;
  tokenEstimate: number;
  evaluation: {
    id: string;
    status: "PENDING" | "EVALUATING" | "COMPLETED" | "FAILED";
    modelUsed: string;
    finalTotalScore: number | null;
    maximumMarks: number;
    percentage: number | null;
    overallGrade: string | null;
    evaluationSummary: string | null;
    dimensions: Array<{
      name: string;
      maximum_marks: number;
      awarded_marks: number;
      performance_level: string;
      evidence: Array<{ quote: string; explanation: string }>;
      strengths: string[];
      weaknesses: string[];
      improvement_suggestions: string[];
    }> | null;
    overallStrengths: string[] | null;
    overallWeaknesses: string[] | null;
    priorityImprovements: string[] | null;
    missingElements: string[] | null;
    recommendedSteps: string[] | null;
    examinerComments: string | null;
    resultsPublished: boolean;
    errorMessage: string | null;
    improvementSuggestion: {
      identifiedWeaknesses: string[];
      improvedPrompt: string;
      explanationOfImprovements: string;
    } | null;
    rubricVersion: { version: string; name: string };
  } | null;
};

export function PromptResultPage() {
  const { attemptId = "" } = useParams();
  const [data, setData] = useState<ResultPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [improving, setImproving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get<ResultPayload>(`/prompt-assessments/attempts/${attemptId}/result`)
      .then(({ data }) => setData(data))
      .catch((err) => setError(getApiErrorMessage(err, "Unable to load evaluation result")))
      .finally(() => setLoading(false));
  }, [attemptId]);

  const requestImprovement = async () => {
    setImproving(true);
    setError("");
    try {
      const { data: improvement } = await api.post(`/prompt-assessments/attempts/${attemptId}/improvement`);
      setData((prev) =>
        prev && prev.evaluation
          ? { ...prev, evaluation: { ...prev.evaluation, improvementSuggestion: improvement } }
          : prev
      );
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to generate prompt improvement comparison"));
    } finally {
      setImproving(false);
    }
  };

  if (loading) {
    return (
      <AppShell>
        <div className="grid min-h-60 place-items-center text-sm text-slate-500">
          <span className="inline-flex items-center gap-2"><LoaderCircle size={18} className="animate-spin" /> Loading evaluation report...</span>
        </div>
      </AppShell>
    );
  }

  if (error && !data) {
    return (
      <AppShell>
        <div className="mx-auto max-w-3xl">
          <Link to="/prompt-assessments" className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-600"><ArrowLeft size={15} /> Back to assessments</Link>
          <div role="alert" className="card mt-4 p-6 text-sm text-red-600">{error}</div>
        </div>
      </AppShell>
    );
  }

  if (!data) return null;
  const ev = data.evaluation;

  return (
    <AppShell>
      <PageTransition>
        <div className="mx-auto max-w-5xl space-y-6">
          <Link to="/prompt-assessments" className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-600 dark:text-indigo-400">
            <ArrowLeft size={15} /> All Prompt Assessments
          </Link>

          {error && (
            <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-500/15 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Score overview */}
          <section className="card p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-6">
              <div>
                <div className="flex flex-wrap gap-2">
                  <StatusPill tone="indigo">{data.scenario.category}</StatusPill>
                  <StatusPill tone="neutral">{data.scenario.difficulty}</StatusPill>
                  <StatusPill tone={ev?.status === "COMPLETED" ? "emerald" : ev?.status === "FAILED" ? "red" : "amber"}>
                    {ev?.status || "PENDING"}
                  </StatusPill>
                </div>
                <h1 className="mt-3 text-2xl font-bold text-[#12223d] dark:text-white">{data.assessment.title}</h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Scenario: {data.scenario.title} · Submitted {new Date(data.submittedAt).toLocaleString()}
                </p>
                {ev?.evaluationSummary && (
                  <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-700 dark:text-slate-200">
                    {ev.evaluationSummary}
                  </p>
                )}
                {ev?.examinerComments && (
                  <div className="mt-3 rounded-xl bg-indigo-50 p-3 text-xs text-indigo-900 dark:bg-indigo-500/15 dark:text-indigo-200">
                    <strong>Examiner Comments:</strong> {ev.examinerComments}
                  </div>
                )}
              </div>

              {ev?.status === "COMPLETED" && ev.finalTotalScore !== null && (
                <div className="flex flex-col items-center gap-2">
                  <ProgressRing percentage={ev.percentage ?? ev.finalTotalScore} size={124} />
                  <p className="text-sm font-bold text-[#12223d] dark:text-white">
                    {ev.finalTotalScore} / {ev.maximumMarks} · Grade {ev.overallGrade}
                  </p>
                </div>
              )}
            </div>

            {ev?.status === "FAILED" && (
              <div className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
                Your prompt has been safely saved, but AI evaluation encountered an error ({ev.errorMessage || "temporary error"}). An administrator can reevaluate your submission shortly.
              </div>
            )}
          </section>

          {/* Six-Dimension Breakdown + Radar Chart */}
          {Array.isArray(ev?.dimensions) && (
            <section className="space-y-4">
              <div className="card p-5 sm:p-6">
                <h2 className="text-base font-bold text-[#12223d] dark:text-white">Six-Dimension Performance Profile</h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Percentage mastery across each prompt engineering rubric dimension</p>
                <div className="mt-4 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart
                      data={ev.dimensions.map((d) => ({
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

              <h2 className="text-lg font-bold text-[#12223d] dark:text-white">Six-Dimension Rubric Breakdown</h2>
              <div className="grid gap-4 md:grid-cols-2">
                {ev.dimensions.map((dim) => {
                  const pct = dim.maximum_marks ? Math.round((dim.awarded_marks / dim.maximum_marks) * 100) : 0;
                  return (
                    <article key={dim.name} className="card space-y-3 p-5">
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
                        <div className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-900/70">
                          <p className="font-semibold text-slate-700 dark:text-slate-200">Evidence from your prompt:</p>
                          {dim.evidence.map((item, i) => (
                            <p key={i} className="mt-1 text-slate-600 dark:text-slate-300">
                              &ldquo;{item.quote}&rdquo; — <span className="text-slate-500">{item.explanation}</span>
                            </p>
                          ))}
                        </div>
                      )}
                      {dim.strengths.length > 0 && (
                        <p className="text-xs text-emerald-700 dark:text-emerald-300">
                          <strong>Strengths:</strong> {dim.strengths.join(" · ")}
                        </p>
                      )}
                      {dim.weaknesses.length > 0 && (
                        <p className="text-xs text-amber-700 dark:text-amber-300">
                          <strong>Weaknesses:</strong> {dim.weaknesses.join(" · ")}
                        </p>
                      )}
                      {dim.improvement_suggestions.length > 0 && (
                        <p className="text-xs text-indigo-700 dark:text-indigo-300">
                          <strong>Recommendation:</strong> {dim.improvement_suggestions.join(" · ")}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* AI Feedback Summary */}
          {ev?.status === "COMPLETED" && (
            <section className="card grid gap-5 p-6 md:grid-cols-2">
              <div>
                <h3 className="text-sm font-bold text-emerald-700 dark:text-emerald-300">What You Did Well</h3>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-5 text-slate-600 dark:text-slate-300">
                  {(ev.overallStrengths || []).map((s, i) => <li key={i}>{s}</li>)}
                </ul>
                <h3 className="mt-4 text-sm font-bold text-amber-700 dark:text-amber-300">Missing Critical Elements</h3>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-5 text-slate-600 dark:text-slate-300">
                  {(ev.missingElements || []).map((s, i) => <li key={i}>{s}</li>)}
                </ul>
              </div>
              <div>
                <h3 className="text-sm font-bold text-indigo-700 dark:text-indigo-300">Top 3 Priority Improvements</h3>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-5 text-slate-600 dark:text-slate-300">
                  {(ev.priorityImprovements || []).map((s, i) => <li key={i}>{s}</li>)}
                </ul>
                <h3 className="mt-4 text-sm font-bold text-[#12223d] dark:text-white">Recommended Next Steps</h3>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-5 text-slate-600 dark:text-slate-300">
                  {(ev.recommendedSteps || []).map((s, i) => <li key={i}>{s}</li>)}
                </ul>
              </div>
            </section>
          )}

          {/* Optional Prompt Improvement Comparison */}
          <section className="card p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="inline-flex items-center gap-2 text-base font-bold text-[#12223d] dark:text-white">
                  <Sparkles size={16} className="text-indigo-500" /> Prompt Improvement Comparison
                </h2>
                <p className="mt-1 text-xs text-slate-500">Optional learning guide — does not alter your recorded score.</p>
              </div>
              {!ev?.improvementSuggestion && (
                <button type="button" disabled={improving} onClick={() => void requestImprovement()} className="button-secondary !px-4 !py-2 text-xs">
                  {improving ? <><LoaderCircle size={14} className="animate-spin" /> Generating...</> : <><Wand2 size={14} /> Show Improved Prompt</>}
                </button>
              )}
            </div>

            {ev?.improvementSuggestion ? (
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Your Original Prompt</p>
                  <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-5 text-slate-700 dark:text-slate-300">{data.promptText}</pre>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/5">
                  <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 size={13} /> Suggested Improved Prompt
                  </p>
                  <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-5 text-slate-800 dark:text-slate-200">{ev.improvementSuggestion.improvedPrompt}</pre>
                </div>
                <div className="md:col-span-2 rounded-xl bg-slate-50 p-4 text-xs leading-6 text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                  <strong>Why this improves the prompt:</strong> {ev.improvementSuggestion.explanationOfImprovements}
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-xl bg-slate-50 p-4 text-xs text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                <p className="font-semibold">Your Submitted Prompt ({data.wordCount} words · ~{data.tokenEstimate} tokens):</p>
                <pre className="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap font-sans leading-5">{data.promptText}</pre>
              </div>
            )}
          </section>
        </div>
      </PageTransition>
    </AppShell>
  );
}
