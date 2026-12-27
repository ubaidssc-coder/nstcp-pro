import { useEffect, useRef, useState } from "react";
import { Flag, Timer, ArrowLeft, ArrowRight, CheckCircle2, XCircle } from "lucide-react";
import { api, getApiErrorMessage } from "../api";
import { AppShell } from "../components/Shell";
import { confirmAssessmentStart, requestAssessmentFullscreen, useAssessmentGuard } from "../assessmentGuard";
import { showSuccessAlert } from "../feedback";

type Subject = { id: string; name: string; topics: Array<{ id: string; name: string }> };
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
  const [error, setError] = useState("");
  const submittingRef = useRef(false);

  useEffect(() => {
    api.get("/subjects?pageSize=100").then(({ data }) => setSubjects(data.items));
  }, []);

  const selectedSubject = subjects.find((subject) => subject.id === subjectId);

  const start = async () => {
    if (!subjectId) return setError("Choose a subject.");
    if (!await confirmAssessmentStart()) return;
    setLoading(true); setError(""); setReview(null); setScore(null);
    requestAssessmentFullscreen();
    try {
      const { data } = await api.post("/practice/start", { subjectId, topicId: topicId || undefined, difficulty: difficulty || undefined, limit });
      setSession(data); setCurrent(0); setAnswers({});
      showSuccessAlert("Practice session ready.");
    } catch (error) { setError(getApiErrorMessage(error, "Unable to start practice")); }
    finally { setLoading(false); }
  };

  const submit = async () => {
    if (!session || submittingRef.current) return;
    submittingRef.current = true;
    setLoading(true); setError("");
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
      setReview(data.review); setScore(data.score);
      showSuccessAlert(`Practice completed with ${Math.round(data.score)}% accuracy.`);
    } catch (error) { setError(getApiErrorMessage(error, "Unable to submit practice")); }
    finally { submittingRef.current = false; setLoading(false); }
  };

  useAssessmentGuard(Boolean(session && !review), () => { void submit(); });

  if (review && session) {
    return (
      <AppShell>
        <div className="mx-auto max-w-4xl">
          <div className="card p-6 text-center">
            <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-indigo-50 text-2xl font-bold text-indigo-700">{Math.round(score || 0)}%</div>
            <h1 className="mt-4 text-2xl font-bold text-navy">Practice complete</h1>
            <p className="mt-2 text-sm text-slate-500">Your attempt has been saved to your preparation record.</p>
            <button onClick={() => { setSession(null); setReview(null); setScore(null); }} className="button-primary mt-5">Practise again</button>
          </div>
          <div className="mt-5 space-y-4">
            {review.map((item, index) => (
              <div key={item.questionId} className="card p-5">
                <div className="flex gap-3">
                  {item.isCorrect ? <CheckCircle2 className="shrink-0 text-emerald-600" /> : <XCircle className="shrink-0 text-red-500" />}
                  <div><p className="text-sm font-bold text-navy">Question {index + 1}</p><p className="mt-2 text-sm text-slate-700"><strong>Correct answer:</strong> {item.correctAnswer}</p><p className="mt-2 text-sm leading-6 text-slate-600">{item.explanation}</p><p className="mt-2 text-xs font-semibold text-indigo-600">Related: {item.relatedTopic || "General review"}</p></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </AppShell>
    );
  }

  if (!session) {
    return (
      <AppShell>
        <div className="mx-auto max-w-3xl">
          <h1 className="text-3xl font-bold text-navy">Create a practice session</h1>
          <p className="mt-2 text-sm text-slate-500">Choose your subject and customise the difficulty and question count.</p>
          <div className="card mt-7 p-6">
            {error && <div className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
            <div className="grid gap-5 sm:grid-cols-2">
              <div><label className="mb-2 block text-sm font-medium text-slate-700">Subject</label><select className="input" value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setTopicId(""); }}><option value="">Select subject</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></div>
              <div><label className="mb-2 block text-sm font-medium text-slate-700">Topic</label><select className="input" value={topicId} onChange={(event) => setTopicId(event.target.value)}><option value="">All topics</option>{selectedSubject?.topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></div>
              <div><label className="mb-2 block text-sm font-medium text-slate-700">Difficulty</label><select className="input" value={difficulty} onChange={(event) => setDifficulty(event.target.value)}><option value="">Mixed</option><option value="INTERMEDIATE">Intermediate</option><option value="ADVANCED">Advanced</option><option value="EXPERT">Expert</option></select></div>
              <div><label className="mb-2 block text-sm font-medium text-slate-700">Questions</label><select className="input" value={limit} onChange={(event) => setLimit(Number(event.target.value))}><option value={5}>5 questions</option><option value={10}>10 questions</option><option value={20}>20 questions</option></select></div>
            </div>
            <button onClick={start} disabled={loading} className="button-primary mt-6 w-full">{loading ? "Preparing..." : "Start practice"}</button>
          </div>
        </div>
      </AppShell>
    );
  }

  const question = session.questions[current];
  return (
    <AppShell>
      <div className="mx-auto max-w-5xl">
        <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">Assessment monitoring is active. Switching tabs or leaving fullscreen will show a warning; browser security does not allow this page to block other tabs.</p>
        <div className="mb-4 flex items-center justify-between"><div><p className="text-xs font-bold uppercase tracking-wider text-indigo-600">{question.subject}</p><p className="mt-1 text-sm text-slate-500">Question {current + 1} of {session.questions.length}</p></div><div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600"><Timer size={16} />Untimed</div></div>
        <div className="grid gap-5 lg:grid-cols-[1fr_220px]">
          <div className="card p-6">
            <div className="flex gap-2"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">{question.difficulty}</span><span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-600">{question.cognitiveLevel}</span></div>
            <h2 className="mt-5 text-xl font-semibold leading-8 text-navy">{question.statement}</h2>
            <div className="mt-6 space-y-3">
              {question.options.map((option) => (
                <button key={option.id} onClick={() => setAnswers((old) => ({ ...old, [question.id]: option.id }))} className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${answers[question.id] === option.id ? "border-indigo-500 bg-indigo-50 text-indigo-800" : "border-slate-200 hover:border-indigo-200"}`}>
                  <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-bold ${answers[question.id] === option.id ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"}`}>{option.label}</span>{option.text}
                </button>
              ))}
            </div>
            <div className="mt-7 flex justify-between">
              <button disabled={current === 0} onClick={() => setCurrent((value) => value - 1)} className="button-secondary disabled:opacity-40"><ArrowLeft size={16} />Previous</button>
              {current < session.questions.length - 1 ? <button onClick={() => setCurrent((value) => value + 1)} className="button-primary">Next <ArrowRight size={16} /></button> : <button onClick={submit} disabled={loading} className="button-primary">{loading ? "Submitting..." : "Submit practice"}</button>}
            </div>
          </div>
          <aside className="card h-fit p-4">
            <div className="flex items-center justify-between"><p className="text-sm font-bold text-navy">Question palette</p><Flag size={15} className="text-slate-400" /></div>
            <div className="mt-4 grid grid-cols-5 gap-2">{session.questions.map((item, index) => <button key={item.id} onClick={() => setCurrent(index)} className={`h-9 rounded-lg text-xs font-bold ${index === current ? "bg-indigo-600 text-white" : answers[item.id] ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{index + 1}</button>)}</div>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
