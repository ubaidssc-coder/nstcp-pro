import { useEffect, useState } from "react";
import ExcelJS from "exceljs";
import {
  BarChart3, CheckCircle2, Download, Eye, FileText, Layers3, LoaderCircle,
  Pencil, Plus, RefreshCw, Rocket, Search, ShieldCheck, Sparkles, Trash2, Wand2, X
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, getApiErrorMessage } from "../api";
import { AppShell } from "../components/Shell";
import { AnimatedNumber, ConfirmModal, PageTransition, StatusPill } from "../components/ui";
import { confirmAction, showSuccessAlert } from "../feedback";

type Tab = "overview" | "scenarios" | "generator" | "assessments" | "evaluations";

const CATEGORIES = [
  "Healthcare", "Education", "Agriculture", "Environment", "Disaster Management",
  "Business", "Cybersecurity", "Software Engineering", "Smart Cities",
  "Public Administration", "Research and Development"
];

type OverviewData = {
  totalAssessments: number;
  publishedAssessments: number;
  draftAssessments: number;
  totalScenarios: number;
  publishedScenarios: number;
  totalAttempts: number;
  pendingEvaluations: number;
  completedEvaluations: number;
  averageScore: number;
  highestScore: number;
  lowestScore: number;
  scoreDistribution: Array<{ range: string; count: number }>;
  dimensionAverages: Array<{ name: string; average: number; maximumMarks: number; percentage: number }>;
  assessmentParticipation: Array<{ title: string; attempts: number; averageScore: number }>;
  scenarioPerformance: Array<{ title: string; category: string; attempts: number; averageScore: number }>;
  groqConfigured: boolean;
  groqModel: string;
};

type Scenario = {
  id: string;
  title: string;
  category: string;
  difficulty: "BEGINNER" | "INTERMEDIATE" | "ADVANCED";
  problemDescription: string;
  backgroundInfo: string;
  realWorldContext: string;
  stakeholders: string;
  availableData: string;
  constraints: string;
  expectedChallenges: string;
  evaluationExpectations: string;
  aiGenerated: boolean;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  createdAt: string;
};

type Assessment = {
  id: string;
  title: string;
  description: string;
  instructions: string;
  durationMinutes: number;
  totalMarks: number;
  assignmentStrategy: "RANDOM" | "CATEGORY_BALANCED" | "DIFFICULTY_BALANCED";
  startAt: string | null;
  endAt: string | null;
  maxAttempts: number;
  allowLateSubmission: boolean;
  resultVisibility: "IMMEDIATE" | "AFTER_REVIEW";
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED" | "ACTIVE" | "CLOSED" | "ARCHIVED";
  scenarioPool: Array<{ scenario: { id: string; title: string; category: string; difficulty: string; status: string } }>;
  _count: { attempts: number };
};

type SubmissionRow = {
  id: string;
  promptText: string;
  wordCount: number;
  charCount: number;
  tokenEstimate: number;
  isLate: boolean;
  submittedAt: string;
  attempt: {
    id: string;
    assessment: { id: string; title: string };
    scenario: { id: string; title: string; category: string; difficulty: string };
    profile: { user: { fullName: string; email: string }; degreeProgram: { name: string } | null };
  };
  evaluation: {
    id: string;
    status: "PENDING" | "EVALUATING" | "COMPLETED" | "FAILED";
    modelUsed: string;
    aiTotalScore: number | null;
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
    examinerComments: string | null;
    resultsPublished: boolean;
    errorMessage: string | null;
    auditLogs: Array<{
      id: string;
      action: string;
      previousFinalScore: number | null;
      newFinalScore: number | null;
      reason: string;
      createdAt: string;
      actor: { fullName: string; email: string } | null;
    }>;
  } | null;
};

const emptyScenarioForm = (): Omit<Scenario, "id" | "createdAt" | "aiGenerated" | "status"> & { status: Scenario["status"] } => ({
  title: "",
  category: "Healthcare",
  difficulty: "INTERMEDIATE",
  problemDescription: "",
  backgroundInfo: "",
  realWorldContext: "",
  stakeholders: "",
  availableData: "",
  constraints: "",
  expectedChallenges: "",
  evaluationExpectations: "",
  status: "DRAFT"
});

export function AdminPromptAssessmentPage() {
  const [tab, setTab] = useState<Tab>("overview");
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Scenario modal state
  const [scenarioModalOpen, setScenarioModalOpen] = useState(false);
  const [editingScenarioId, setEditingScenarioId] = useState<string | null>(null);
  const [scenarioForm, setScenarioForm] = useState(emptyScenarioForm);
  const [previewScenario, setPreviewScenario] = useState<Scenario | null>(null);
  const [scenarioCategoryFilter, setScenarioCategoryFilter] = useState("ALL");

  // AI Generator state
  const [genForm, setGenForm] = useState({
    category: "Healthcare",
    difficulty: "INTERMEDIATE" as "BEGINNER" | "INTERMEDIATE" | "ADVANCED",
    targetStudentLevel: "Undergraduate Computing",
    learningObjectives: "Design an AI workflow with strict constraints, tool integration, and verification.",
    complexity: "Multi-stakeholder real-world problem",
    durationMinutes: 30
  });
  const [generatedDraft, setGeneratedDraft] = useState<Scenario | null>(null);

  // Assessment modal state
  const [assessmentModalOpen, setAssessmentModalOpen] = useState(false);
  const [editingAssessmentId, setEditingAssessmentId] = useState<string | null>(null);
  const [wizardStep, setWizardStep] = useState(1);
  const [assessmentForm, setAssessmentForm] = useState({
    title: "",
    description: "",
    instructions: "Write ONE comprehensive, well-structured prompt that instructs an AI assistant to solve the assigned scenario.",
    durationMinutes: 30,
    totalMarks: 100,
    assignmentStrategy: "RANDOM" as "RANDOM" | "CATEGORY_BALANCED" | "DIFFICULTY_BALANCED",
    startAt: "",
    endAt: "",
    maxAttempts: 1,
    allowLateSubmission: false,
    resultVisibility: "IMMEDIATE" as "IMMEDIATE" | "AFTER_REVIEW",
    scenarioIds: [] as string[]
  });
  const [publishCandidate, setPublishCandidate] = useState<Assessment | null>(null);

  // Evaluation filters & detail modal
  const [evalFilterAssessment, setEvalFilterAssessment] = useState("");
  const [evalFilterStatus, setEvalFilterStatus] = useState("");
  const [evalSearch, setEvalSearch] = useState("");
  const [selectedSubmission, setSelectedSubmission] = useState<SubmissionRow | null>(null);
  const [overrideScore, setOverrideScore] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [examinerComments, setExaminerComments] = useState("");
  const [resultsPublished, setResultsPublished] = useState(true);

  const loadAll = async () => {
    setError("");
    try {
      const [ovRes, scRes, asRes, evRes] = await Promise.all([
        api.get<OverviewData>("/admin/prompt-assessments/overview"),
        api.get<Scenario[]>("/admin/prompt-scenarios"),
        api.get<Assessment[]>("/admin/prompt-assessments"),
        api.get<SubmissionRow[]>("/admin/prompt-evaluations")
      ]);
      setOverview(ovRes.data);
      setScenarios(scRes.data);
      setAssessments(asRes.data);
      setSubmissions(evRes.data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to load AI Prompt Engineering Assessment module"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const openCreateScenario = () => {
    setEditingScenarioId(null);
    setScenarioForm(emptyScenarioForm());
    setScenarioModalOpen(true);
  };

  const openEditScenario = (sc: Scenario) => {
    setEditingScenarioId(sc.id);
    setScenarioForm({
      title: sc.title,
      category: sc.category,
      difficulty: sc.difficulty,
      problemDescription: sc.problemDescription,
      backgroundInfo: sc.backgroundInfo,
      realWorldContext: sc.realWorldContext,
      stakeholders: sc.stakeholders,
      availableData: sc.availableData,
      constraints: sc.constraints,
      expectedChallenges: sc.expectedChallenges,
      evaluationExpectations: sc.evaluationExpectations,
      status: sc.status
    });
    setScenarioModalOpen(true);
  };

  const saveScenario = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (editingScenarioId) {
        await api.patch(`/admin/prompt-scenarios/${editingScenarioId}`, scenarioForm);
        showSuccessAlert("Scenario updated.");
      } else {
        await api.post("/admin/prompt-scenarios", scenarioForm);
        showSuccessAlert("Scenario created.");
      }
      setScenarioModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to save scenario"));
    } finally {
      setBusy(false);
    }
  };

  const updateScenarioStatus = async (sc: Scenario, status: Scenario["status"]) => {
    setBusy(true);
    try {
      await api.patch(`/admin/prompt-scenarios/${sc.id}`, { status });
      showSuccessAlert(`Scenario marked as ${status.toLowerCase()}.`);
      await loadAll();
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to update scenario status"));
    } finally {
      setBusy(false);
    }
  };

  const deleteScenario = async (sc: Scenario) => {
    if (!(await confirmAction("Delete scenario?", "This cannot be undone.", "Delete"))) return;
    setBusy(true);
    try {
      await api.delete(`/admin/prompt-scenarios/${sc.id}`);
      showSuccessAlert("Scenario deleted.");
      await loadAll();
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to delete scenario"));
    } finally {
      setBusy(false);
    }
  };

  const generateScenario = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post<Scenario>("/admin/prompt-scenarios/generate", {
        ...genForm,
        saveAsDraft: true
      });
      setGeneratedDraft(data);
      showSuccessAlert("AI scenario generated and saved as a draft.");
      await loadAll();
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to generate scenario with Groq"));
    } finally {
      setBusy(false);
    }
  };

  const openCreateAssessment = () => {
    setEditingAssessmentId(null);
    setWizardStep(1);
    const publishedIds = scenarios.filter((s) => s.status === "PUBLISHED").map((s) => s.id);
    setAssessmentForm({
      title: "",
      description: "",
      instructions: "Write ONE comprehensive, well-structured prompt that instructs an AI assistant to solve the assigned scenario.",
      durationMinutes: 30,
      totalMarks: 100,
      assignmentStrategy: "RANDOM",
      startAt: "",
      endAt: "",
      maxAttempts: 1,
      allowLateSubmission: false,
      resultVisibility: "IMMEDIATE",
      scenarioIds: publishedIds
    });
    setAssessmentModalOpen(true);
  };

  const openEditAssessment = (a: Assessment) => {
    setEditingAssessmentId(a.id);
    setWizardStep(1);
    setAssessmentForm({
      title: a.title,
      description: a.description,
      instructions: a.instructions,
      durationMinutes: a.durationMinutes,
      totalMarks: a.totalMarks,
      assignmentStrategy: a.assignmentStrategy,
      startAt: a.startAt ? a.startAt.slice(0, 16) : "",
      endAt: a.endAt ? a.endAt.slice(0, 16) : "",
      maxAttempts: a.maxAttempts,
      allowLateSubmission: a.allowLateSubmission,
      resultVisibility: a.resultVisibility,
      scenarioIds: a.scenarioPool.map((p) => p.scenario.id)
    });
    setAssessmentModalOpen(true);
  };

  const saveAssessment = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = {
        ...assessmentForm,
        startAt: assessmentForm.startAt ? new Date(assessmentForm.startAt).toISOString() : null,
        endAt: assessmentForm.endAt ? new Date(assessmentForm.endAt).toISOString() : null
      };
      if (editingAssessmentId) {
        await api.patch(`/admin/prompt-assessments/${editingAssessmentId}`, payload);
        showSuccessAlert("Assessment updated.");
      } else {
        await api.post("/admin/prompt-assessments", payload);
        showSuccessAlert("Assessment saved as draft.");
      }
      setAssessmentModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to save assessment"));
    } finally {
      setBusy(false);
    }
  };

  const confirmPublishAssessment = async () => {
    if (!publishCandidate) return;
    setBusy(true);
    setError("");
    try {
      await api.post(`/admin/prompt-assessments/${publishCandidate.id}/publish`);
      setPublishCandidate(null);
      showSuccessAlert("Assessment published and visible to students.");
      await loadAll();
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to publish assessment"));
      setPublishCandidate(null);
    } finally {
      setBusy(false);
    }
  };

  const openSubmissionReport = (row: SubmissionRow) => {
    setSelectedSubmission(row);
    setOverrideScore(row.evaluation?.finalTotalScore !== null && row.evaluation?.finalTotalScore !== undefined ? String(row.evaluation.finalTotalScore) : "");
    setOverrideReason("");
    setExaminerComments(row.evaluation?.examinerComments || "");
    setResultsPublished(row.evaluation?.resultsPublished ?? true);
  };

  const reevaluateSubmission = async (submissionId: string) => {
    setBusy(true);
    setError("");
    try {
      await api.post(`/admin/prompt-evaluations/${submissionId}/reevaluate`);
      showSuccessAlert("Submission reevaluated with Groq.");
      await loadAll();
      setSelectedSubmission(null);
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to reevaluate submission"));
    } finally {
      setBusy(false);
    }
  };

  const submitOverride = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedSubmission) return;
    setBusy(true);
    setError("");
    try {
      await api.patch(`/admin/prompt-evaluations/${selectedSubmission.id}/override`, {
        finalTotalScore: Number(overrideScore),
        reason: overrideReason,
        examinerComments,
        resultsPublished
      });
      showSuccessAlert("Marks updated and audit log recorded.");
      setSelectedSubmission(null);
      await loadAll();
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to override marks"));
    } finally {
      setBusy(false);
    }
  };

  const filteredSubmissions = submissions.filter((row) => {
    if (evalFilterAssessment && row.attempt.assessment.id !== evalFilterAssessment) return false;
    if (evalFilterStatus && (row.evaluation?.status || "PENDING") !== evalFilterStatus) return false;
    if (evalSearch.trim()) {
      const q = evalSearch.trim().toLowerCase();
      const name = row.attempt.profile.user.fullName.toLowerCase();
      const email = row.attempt.profile.user.email.toLowerCase();
      if (!name.includes(q) && !email.includes(q)) return false;
    }
    return true;
  });

  const exportEvaluationsExcel = async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Prompt Evaluations");
    sheet.columns = [
      { header: "Student", key: "student", width: 24 },
      { header: "Email", key: "email", width: 28 },
      { header: "Assessment", key: "assessment", width: 28 },
      { header: "Scenario", key: "scenario", width: 28 },
      { header: "Category", key: "category", width: 18 },
      { header: "AI Score", key: "aiScore", width: 12 },
      { header: "Final Score", key: "finalScore", width: 12 },
      { header: "Grade", key: "grade", width: 10 },
      { header: "Status", key: "status", width: 14 },
      { header: "Submitted At", key: "submittedAt", width: 22 }
    ];
    sheet.addRows(
      filteredSubmissions.map((s) => ({
        student: s.attempt.profile.user.fullName,
        email: s.attempt.profile.user.email,
        assessment: s.attempt.assessment.title,
        scenario: s.attempt.scenario.title,
        category: s.attempt.scenario.category,
        aiScore: s.evaluation?.aiTotalScore ?? "",
        finalScore: s.evaluation?.finalTotalScore ?? "",
        grade: s.evaluation?.overallGrade ?? "",
        status: s.evaluation?.status ?? "PENDING",
        submittedAt: new Date(s.submittedAt).toLocaleString()
      }))
    );
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `prompt-assessments-${new Date().toISOString().slice(0, 10)}.xlsx`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell>
      <PageTransition>
        <div className="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#070d1f] via-[#12223d] to-[#1e1b4b] px-6 py-7 text-white shadow-xl ring-1 ring-white/10 sm:px-8">
          <div className="relative flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[.18em] text-cyan-300">
                <Sparkles size={13} /> Groq AI Assessment Engine
              </p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                AI Prompt Engineering Assessment
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
                Create real-world scenarios, dynamically assign them per student, and evaluate prompts across 6 rubric dimensions.
              </p>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/10 px-4 py-2 text-xs font-semibold">
              <ShieldCheck size={15} className={overview?.groqConfigured ? "text-emerald-300" : "text-amber-300"} />
              {overview?.groqConfigured ? `Groq Ready (${overview.groqModel})` : "Set GROQ_API_KEY in server env"}
            </div>
          </div>

          <nav className="relative mt-6 flex flex-wrap gap-2" aria-label="Prompt assessment sections">
            {(
              [
                ["overview", "Assessment Overview", BarChart3],
                ["scenarios", "Scenario Management", Layers3],
                ["generator", "AI Scenario Generator", Wand2],
                ["assessments", "Assessments & Publish", Rocket],
                ["evaluations", "Evaluations & Oversight", FileText]
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  tab === key
                    ? "bg-white text-[#0b1739] shadow-sm"
                    : "bg-white/10 text-slate-200 hover:bg-white/20"
                }`}
              >
                <Icon size={14} />
                {label}
              </button>
            ))}
          </nav>
        </div>

        {error && (
          <div role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="mt-8 grid min-h-48 place-items-center text-sm text-slate-500">
            <span className="inline-flex items-center gap-2"><LoaderCircle size={18} className="animate-spin" /> Loading module...</span>
          </div>
        ) : (
          <div className="mt-6">
            {/* TAB A: OVERVIEW */}
            {tab === "overview" && overview && (
              <div className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <Kpi label="Total assessments" value={overview.totalAssessments} sub={`${overview.publishedAssessments} published · ${overview.draftAssessments} draft`} />
                  <Kpi label="Scenario bank" value={overview.totalScenarios} sub={`${overview.publishedScenarios} approved scenarios`} />
                  <Kpi label="Student attempts" value={overview.totalAttempts} sub={`${overview.completedEvaluations} evaluated · ${overview.pendingEvaluations} pending`} />
                  <Kpi label="Average score" value={overview.averageScore} suffix="/100" sub={`High: ${overview.highestScore} · Low: ${overview.lowestScore}`} />
                </div>

                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="card p-5 sm:p-6">
                    <h2 className="text-base font-bold text-[#12223d] dark:text-white">Performance by evaluation dimension</h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Average percentage across the 6 rubric dimensions</p>
                    <div className="mt-4 h-72">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={overview.dimensionAverages} layout="vertical" margin={{ left: 10, right: 20 }}>
                          <CartesianGrid stroke="#e2e8f0" strokeOpacity={0.3} horizontal={false} />
                          <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
                          <YAxis type="category" dataKey="name" width={155} tick={{ fontSize: 11 }} />
                          <Tooltip formatter={(v) => [`${v}%`, "Avg Mastery"]} />
                          <Bar dataKey="percentage" fill="#4f46e5" radius={[0, 6, 6, 0]} barSize={16} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="card p-5 sm:p-6">
                    <h2 className="text-base font-bold text-[#12223d] dark:text-white">Student score distribution</h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Distribution of evaluated submissions</p>
                    <div className="mt-4 h-72">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={overview.scoreDistribution}>
                          <CartesianGrid stroke="#e2e8f0" strokeOpacity={0.3} vertical={false} />
                          <XAxis dataKey="range" tick={{ fontSize: 11 }} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Bar dataKey="count" fill="#06b6d4" radius={[6, 6, 0, 0]} barSize={28} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB B: SCENARIO MANAGEMENT */}
            {tab === "scenarios" && (
              <div className="card p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-[#12223d] dark:text-white">Scenario Bank</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400">Create, edit, preview, approve, or archive real-world prompt scenarios.</p>
                  </div>
                  <button type="button" onClick={openCreateScenario} className="button-primary !rounded-xl !px-4 !py-2.5 text-xs">
                    <Plus size={15} /> Create scenario
                  </button>
                </div>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setScenarioCategoryFilter("ALL")}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      scenarioCategoryFilter === "ALL"
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    All ({scenarios.length})
                  </button>
                  {CATEGORIES.filter((cat) => scenarios.some((s) => s.category === cat)).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setScenarioCategoryFilter(cat)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                        scenarioCategoryFilter === cat
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="mt-5 grid gap-4 md:grid-cols-2">
                  {scenarios
                    .filter((sc) => scenarioCategoryFilter === "ALL" || sc.category === scenarioCategoryFilter)
                    .map((sc) => (
                    <article key={sc.id} className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap gap-1.5">
                          <StatusPill tone="indigo">{sc.category}</StatusPill>
                          <StatusPill tone="neutral">{sc.difficulty}</StatusPill>
                          <StatusPill tone={sc.status === "PUBLISHED" ? "emerald" : sc.status === "ARCHIVED" ? "amber" : "cyan"}>
                            {sc.status}
                          </StatusPill>
                          {sc.aiGenerated && <StatusPill tone="cyan">AI</StatusPill>}
                        </div>
                        <div className="flex gap-1">
                          <button type="button" onClick={() => setPreviewScenario(sc)} aria-label="Preview scenario" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><Eye size={15} /></button>
                          <button type="button" onClick={() => openEditScenario(sc)} aria-label="Edit scenario" className="rounded-lg p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-slate-800"><Pencil size={15} /></button>
                          <button type="button" onClick={() => void deleteScenario(sc)} aria-label="Delete scenario" className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-slate-800"><Trash2 size={15} /></button>
                        </div>
                      </div>
                      <h3 className="mt-3 font-bold text-[#12223d] dark:text-white">{sc.title}</h3>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-slate-600 dark:text-slate-300">{sc.problemDescription}</p>
                      <p className="mt-2 text-[11px] text-slate-400">Created {new Date(sc.createdAt).toLocaleDateString()}</p>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {sc.status !== "PUBLISHED" && (
                          <button type="button" disabled={busy} onClick={() => void updateScenarioStatus(sc, "PUBLISHED")} className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300">
                            Approve &amp; Publish
                          </button>
                        )}
                        {sc.status !== "ARCHIVED" && (
                          <button type="button" disabled={busy} onClick={() => void updateScenarioStatus(sc, "ARCHIVED")} className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300">
                            Archive
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                  {scenarios.length === 0 && (
                    <p className="col-span-full py-8 text-center text-sm text-slate-500">No scenarios created yet.</p>
                  )}
                </div>
              </div>
            )}

            {/* TAB C: AI SCENARIO GENERATOR */}
            {tab === "generator" && (
              <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
                <form onSubmit={generateScenario} className="card space-y-4 p-5 sm:p-6">
                  <div>
                    <h2 className="text-lg font-bold text-[#12223d] dark:text-white">AI Scenario Generator (Groq)</h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Generated scenarios are saved as Drafts until you review and approve them.</p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold">Category</label>
                      <select className="input" value={genForm.category} onChange={(e) => setGenForm({ ...genForm, category: e.target.value })}>
                        {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold">Difficulty</label>
                      <select className="input" value={genForm.difficulty} onChange={(e) => setGenForm({ ...genForm, difficulty: e.target.value as Scenario["difficulty"] })}>
                        <option value="BEGINNER">Beginner</option>
                        <option value="INTERMEDIATE">Intermediate</option>
                        <option value="ADVANCED">Advanced</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold">Target student level</label>
                      <input className="input" value={genForm.targetStudentLevel} onChange={(e) => setGenForm({ ...genForm, targetStudentLevel: e.target.value })} required />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold">Duration (minutes)</label>
                      <input className="input" type="number" min={10} max={180} value={genForm.durationMinutes} onChange={(e) => setGenForm({ ...genForm, durationMinutes: Number(e.target.value) })} required />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold">Scenario complexity</label>
                    <input className="input" value={genForm.complexity} onChange={(e) => setGenForm({ ...genForm, complexity: e.target.value })} required />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold">Learning objectives</label>
                    <textarea className="input min-h-24" value={genForm.learningObjectives} onChange={(e) => setGenForm({ ...genForm, learningObjectives: e.target.value })} required />
                  </div>
                  <button type="submit" disabled={busy} className="button-primary w-full">
                    {busy ? <><LoaderCircle size={16} className="animate-spin" /> Generating...</> : <><Wand2 size={16} /> Generate scenario</>}
                  </button>
                </form>

                <div className="card p-5 sm:p-6">
                  <h3 className="text-base font-bold text-[#12223d] dark:text-white">Latest Generated Draft</h3>
                  {generatedDraft ? (
                    <div className="mt-4 space-y-3 text-sm">
                      <div className="flex flex-wrap gap-2">
                        <StatusPill tone="indigo">{generatedDraft.category}</StatusPill>
                        <StatusPill tone="neutral">{generatedDraft.difficulty}</StatusPill>
                        <StatusPill tone="cyan">DRAFT</StatusPill>
                      </div>
                      <p className="text-base font-bold text-[#12223d] dark:text-white">{generatedDraft.title}</p>
                      <p className="text-xs leading-6 text-slate-600 dark:text-slate-300">{generatedDraft.problemDescription}</p>
                      <div className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-900">
                        <p className="font-semibold">Constraints:</p>
                        <p className="mt-1 text-slate-600 dark:text-slate-300">{generatedDraft.constraints}</p>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-2">
                        <button type="button" onClick={() => openEditScenario(generatedDraft)} className="button-secondary !px-3 !py-2 text-xs">
                          <Pencil size={14} /> Edit draft
                        </button>
                        <button type="button" disabled={busy} onClick={() => void updateScenarioStatus(generatedDraft, "PUBLISHED")} className="button-primary !px-3 !py-2 text-xs">
                          <CheckCircle2 size={14} /> Approve &amp; Publish
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-8 text-center text-sm text-slate-500">Generate a scenario on the left to review and approve it here.</p>
                  )}
                </div>
              </div>
            )}

            {/* TAB D: ASSESSMENTS & PUBLISH */}
            {tab === "assessments" && (
              <div className="card p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-[#12223d] dark:text-white">Assessment Management</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400">Configure scenario pools and dynamic random assignment at test start.</p>
                  </div>
                  <button type="button" onClick={openCreateAssessment} className="button-primary !rounded-xl !px-4 !py-2.5 text-xs">
                    <Plus size={15} /> Create assessment
                  </button>
                </div>

                <div className="mt-5 space-y-3">
                  {assessments.map((a) => (
                    <div key={a.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-[#12223d] dark:text-white">{a.title}</h3>
                          <StatusPill tone={a.status === "PUBLISHED" || a.status === "ACTIVE" ? "emerald" : "neutral"}>{a.status}</StatusPill>
                          <StatusPill tone="indigo">{a.assignmentStrategy.replace("_", " ")}</StatusPill>
                        </div>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {a.durationMinutes} min · {a.totalMarks} marks · {a.scenarioPool.length} scenarios in pool · {a._count.attempts} attempts
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => openEditAssessment(a)} className="button-secondary !rounded-lg !px-3 !py-2 text-xs">
                          Edit
                        </button>
                        {a.status === "DRAFT" && (
                          <button type="button" onClick={() => setPublishCandidate(a)} className="button-primary !rounded-lg !px-3 !py-2 text-xs">
                            <Rocket size={14} /> Publish
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {assessments.length === 0 && (
                    <p className="py-8 text-center text-sm text-slate-500">No prompt assessments created yet.</p>
                  )}
                </div>
              </div>
            )}

            {/* TAB E: EVALUATIONS & OVERSIGHT */}
            {tab === "evaluations" && (
              <div className="card p-5 sm:p-6">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-[#12223d] dark:text-white">Student Submissions &amp; Evaluations</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400">Inspect AI evidence, reevaluate with Groq, override marks with audit logs, and export.</p>
                  </div>
                  <button type="button" disabled={!filteredSubmissions.length} onClick={() => void exportEvaluationsExcel()} className="button-primary !rounded-xl !px-4 !py-2.5 text-xs">
                    <Download size={14} /> Export Excel
                  </button>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <div className="relative">
                    <Search size={14} className="absolute left-3.5 top-3.5 text-slate-400" />
                    <input className="input pl-9" placeholder="Search student name or email..." value={evalSearch} onChange={(e) => setEvalSearch(e.target.value)} />
                  </div>
                  <select className="input" value={evalFilterAssessment} onChange={(e) => setEvalFilterAssessment(e.target.value)}>
                    <option value="">All assessments</option>
                    {assessments.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
                  </select>
                  <select className="input" value={evalFilterStatus} onChange={(e) => setEvalFilterStatus(e.target.value)}>
                    <option value="">All evaluation statuses</option>
                    <option value="COMPLETED">Completed</option>
                    <option value="FAILED">Failed</option>
                    <option value="PENDING">Pending</option>
                  </select>
                </div>

                <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full min-w-[900px] border-collapse text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 dark:bg-slate-900">
                      <tr>
                        <th className="px-3 py-3">Student</th>
                        <th className="px-3 py-3">Assessment</th>
                        <th className="px-3 py-3">Assigned Scenario</th>
                        <th className="px-3 py-3">AI Score</th>
                        <th className="px-3 py-3">Final Score</th>
                        <th className="px-3 py-3">Status</th>
                        <th className="px-3 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredSubmissions.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/50">
                          <td className="px-3 py-3">
                            <p className="font-semibold text-slate-900 dark:text-white">{row.attempt.profile.user.fullName}</p>
                            <p className="text-[11px] text-slate-500">{row.attempt.profile.user.email}</p>
                          </td>
                          <td className="px-3 py-3">{row.attempt.assessment.title}</td>
                          <td className="px-3 py-3">{row.attempt.scenario.title}</td>
                          <td className="px-3 py-3 font-semibold">{row.evaluation?.aiTotalScore ?? "—"}</td>
                          <td className="px-3 py-3 font-bold text-indigo-600 dark:text-indigo-400">
                            {row.evaluation?.finalTotalScore !== null && row.evaluation?.finalTotalScore !== undefined
                              ? `${row.evaluation.finalTotalScore}/100 (${row.evaluation.overallGrade})`
                              : "—"}
                          </td>
                          <td className="px-3 py-3">
                            <StatusPill tone={row.evaluation?.status === "COMPLETED" ? "emerald" : row.evaluation?.status === "FAILED" ? "red" : "amber"}>
                              {row.evaluation?.status || "PENDING"}
                            </StatusPill>
                          </td>
                          <td className="px-3 py-3">
                            <button type="button" onClick={() => openSubmissionReport(row)} className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400">
                              Review / Override
                            </button>
                          </td>
                        </tr>
                      ))}
                      {filteredSubmissions.length === 0 && (
                        <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">No matching submissions found.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* SCENARIO CREATE/EDIT MODAL */}
        {scenarioModalOpen && (
          <ModalShell title={editingScenarioId ? "Edit Scenario" : "Create Scenario"} onClose={() => !busy && setScenarioModalOpen(false)}>
            <form onSubmit={saveScenario} className="space-y-3 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <div><label className="mb-1 block text-xs font-semibold">Title</label><input className="input" value={scenarioForm.title} onChange={(e) => setScenarioForm({ ...scenarioForm, title: e.target.value })} required /></div>
                <div><label className="mb-1 block text-xs font-semibold">Category</label><select className="input" value={scenarioForm.category} onChange={(e) => setScenarioForm({ ...scenarioForm, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
                <div><label className="mb-1 block text-xs font-semibold">Difficulty</label><select className="input" value={scenarioForm.difficulty} onChange={(e) => setScenarioForm({ ...scenarioForm, difficulty: e.target.value as Scenario["difficulty"] })}><option value="BEGINNER">Beginner</option><option value="INTERMEDIATE">Intermediate</option><option value="ADVANCED">Advanced</option></select></div>
                <div><label className="mb-1 block text-xs font-semibold">Status</label><select className="input" value={scenarioForm.status} onChange={(e) => setScenarioForm({ ...scenarioForm, status: e.target.value as Scenario["status"] })}><option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option><option value="ARCHIVED">Archived</option></select></div>
              </div>
              <div><label className="mb-1 block text-xs font-semibold">Problem Description</label><textarea className="input min-h-20" value={scenarioForm.problemDescription} onChange={(e) => setScenarioForm({ ...scenarioForm, problemDescription: e.target.value })} required /></div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div><label className="mb-1 block text-xs font-semibold">Background Information</label><textarea className="input min-h-16" value={scenarioForm.backgroundInfo} onChange={(e) => setScenarioForm({ ...scenarioForm, backgroundInfo: e.target.value })} /></div>
                <div><label className="mb-1 block text-xs font-semibold">Real-World Context</label><textarea className="input min-h-16" value={scenarioForm.realWorldContext} onChange={(e) => setScenarioForm({ ...scenarioForm, realWorldContext: e.target.value })} /></div>
                <div><label className="mb-1 block text-xs font-semibold">Stakeholders</label><textarea className="input min-h-16" value={scenarioForm.stakeholders} onChange={(e) => setScenarioForm({ ...scenarioForm, stakeholders: e.target.value })} /></div>
                <div><label className="mb-1 block text-xs font-semibold">Available Data</label><textarea className="input min-h-16" value={scenarioForm.availableData} onChange={(e) => setScenarioForm({ ...scenarioForm, availableData: e.target.value })} /></div>
              </div>
              <div><label className="mb-1 block text-xs font-semibold">Constraints</label><textarea className="input min-h-16" value={scenarioForm.constraints} onChange={(e) => setScenarioForm({ ...scenarioForm, constraints: e.target.value })} /></div>
              <div><label className="mb-1 block text-xs font-semibold">Admin-Only Evaluation Expectations (hidden from students)</label><textarea className="input min-h-16" value={scenarioForm.evaluationExpectations} onChange={(e) => setScenarioForm({ ...scenarioForm, evaluationExpectations: e.target.value })} /></div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setScenarioModalOpen(false)} className="button-secondary !py-2">Cancel</button>
                <button type="submit" disabled={busy} className="button-primary !py-2">{busy ? "Saving..." : "Save scenario"}</button>
              </div>
            </form>
          </ModalShell>
        )}

        {/* SCENARIO PREVIEW MODAL */}
        {previewScenario && (
          <ModalShell title={previewScenario.title} onClose={() => setPreviewScenario(null)}>
            <div className="space-y-3 text-xs leading-6">
              <div className="flex gap-2"><StatusPill tone="indigo">{previewScenario.category}</StatusPill><StatusPill tone="neutral">{previewScenario.difficulty}</StatusPill></div>
              <p className="text-sm text-slate-800 dark:text-slate-100">{previewScenario.problemDescription}</p>
              {previewScenario.backgroundInfo && <p><strong>Background:</strong> {previewScenario.backgroundInfo}</p>}
              {previewScenario.stakeholders && <p><strong>Stakeholders:</strong> {previewScenario.stakeholders}</p>}
              {previewScenario.constraints && <p><strong>Constraints:</strong> {previewScenario.constraints}</p>}
              {previewScenario.evaluationExpectations && (
                <div className="rounded-xl bg-amber-50 p-3 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
                  <strong>Hidden Admin Expectations:</strong> {previewScenario.evaluationExpectations}
                </div>
              )}
            </div>
          </ModalShell>
        )}

        {/* ASSESSMENT CREATE/EDIT 6-STEP WIZARD MODAL */}
        {assessmentModalOpen && (
          <ModalShell title={editingAssessmentId ? "Edit Prompt Assessment" : "Assessment Creation Wizard"} onClose={() => !busy && setAssessmentModalOpen(false)}>
            <div className="mb-4 flex flex-wrap gap-1.5 border-b border-slate-100 pb-3 dark:border-slate-800">
              {["1. Info", "2. Scenarios", "3. Config", "4. Rubric", "5. Preview", "6. Save / Publish"].map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setWizardStep(idx + 1)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    wizardStep === idx + 1
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <form onSubmit={saveAssessment} className="space-y-4 text-sm">
              {wizardStep === 1 && (
                <div className="space-y-3">
                  <div><label className="mb-1 block text-xs font-semibold">Assessment Title</label><input className="input" value={assessmentForm.title} onChange={(e) => setAssessmentForm({ ...assessmentForm, title: e.target.value })} required placeholder="e.g. Prompt Engineering Midterm Assessment" /></div>
                  <div><label className="mb-1 block text-xs font-semibold">Description</label><textarea className="input min-h-20" value={assessmentForm.description} onChange={(e) => setAssessmentForm({ ...assessmentForm, description: e.target.value })} /></div>
                  <div><label className="mb-1 block text-xs font-semibold">Instructions</label><textarea className="input min-h-20" value={assessmentForm.instructions} onChange={(e) => setAssessmentForm({ ...assessmentForm, instructions: e.target.value })} /></div>
                </div>
              )}

              {wizardStep === 2 && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold">Select Approved Scenario Pool ({assessmentForm.scenarioIds.length} selected)</label>
                  <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                    {scenarios.filter((s) => s.status === "PUBLISHED").map((sc) => (
                      <label key={sc.id} className="flex items-center gap-2 rounded-lg p-1.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-900">
                        <input
                          type="checkbox"
                          checked={assessmentForm.scenarioIds.includes(sc.id)}
                          onChange={(e) => {
                            setAssessmentForm((prev) => ({
                              ...prev,
                              scenarioIds: e.target.checked
                                ? [...prev.scenarioIds, sc.id]
                                : prev.scenarioIds.filter((id) => id !== sc.id)
                            }));
                          }}
                        />
                        <span className="font-medium">{sc.title}</span>
                        <span className="text-slate-400">({sc.category} · {sc.difficulty})</span>
                      </label>
                    ))}
                    {scenarios.filter((s) => s.status === "PUBLISHED").length === 0 && (
                      <p className="text-xs text-amber-600">Approve &amp; publish at least one scenario first.</p>
                    )}
                  </div>
                </div>
              )}

              {wizardStep === 3 && (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div><label className="mb-1 block text-xs font-semibold">Duration (min)</label><input className="input" type="number" min={5} max={240} value={assessmentForm.durationMinutes} onChange={(e) => setAssessmentForm({ ...assessmentForm, durationMinutes: Number(e.target.value) })} required /></div>
                    <div><label className="mb-1 block text-xs font-semibold">Total Marks</label><input className="input" type="number" value={assessmentForm.totalMarks} onChange={(e) => setAssessmentForm({ ...assessmentForm, totalMarks: Number(e.target.value) })} required /></div>
                    <div><label className="mb-1 block text-xs font-semibold">Max Attempts</label><input className="input" type="number" min={1} max={10} value={assessmentForm.maxAttempts} onChange={(e) => setAssessmentForm({ ...assessmentForm, maxAttempts: Number(e.target.value) })} required /></div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div><label className="mb-1 block text-xs font-semibold">Assignment Strategy</label><select className="input" value={assessmentForm.assignmentStrategy} onChange={(e) => setAssessmentForm({ ...assessmentForm, assignmentStrategy: e.target.value as Assessment["assignmentStrategy"] })}><option value="RANDOM">Random per student</option><option value="CATEGORY_BALANCED">Category-balanced random</option><option value="DIFFICULTY_BALANCED">Difficulty-balanced random</option></select></div>
                    <div><label className="mb-1 block text-xs font-semibold">Result Visibility</label><select className="input" value={assessmentForm.resultVisibility} onChange={(e) => setAssessmentForm({ ...assessmentForm, resultVisibility: e.target.value as "IMMEDIATE" | "AFTER_REVIEW" })}><option value="IMMEDIATE">Immediate after evaluation</option><option value="AFTER_REVIEW">After admin review</option></select></div>
                  </div>
                </div>
              )}

              {wizardStep === 4 && (
                <div className="space-y-2 rounded-xl border border-slate-200 p-4 text-xs dark:border-slate-800">
                  <p className="font-bold text-slate-900 dark:text-white">Active 6-Dimension Rubric (100 Marks)</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {[
                      ["1. Context & Memory", "15 marks"],
                      ["2. Clear Requirements", "20 marks"],
                      ["3. Tools Selection & Usage", "15 marks"],
                      ["4. Model Selection & Justification", "15 marks"],
                      ["5. Problem-Solving Approach", "20 marks"],
                      ["6. Fewer Tokens, Better Output", "15 marks"]
                    ].map(([dim, marks]) => (
                      <div key={dim} className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-900">
                        <span>{dim}</span><strong className="text-indigo-600 dark:text-indigo-400">{marks}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {wizardStep === 5 && (
                <div className="space-y-2 rounded-xl border border-slate-200 p-4 text-xs dark:border-slate-800">
                  <p><strong>Title:</strong> {assessmentForm.title || "Untitled"}</p>
                  <p><strong>Duration:</strong> {assessmentForm.durationMinutes} min · <strong>Total Marks:</strong> {assessmentForm.totalMarks}</p>
                  <p><strong>Scenario Pool:</strong> {assessmentForm.scenarioIds.length} approved scenarios ({assessmentForm.assignmentStrategy})</p>
                  <p><strong>Max Attempts:</strong> {assessmentForm.maxAttempts} · <strong>Visibility:</strong> {assessmentForm.resultVisibility}</p>
                </div>
              )}

              {wizardStep === 6 && (
                <div className="rounded-xl bg-indigo-50/80 p-4 text-xs leading-6 text-indigo-950 dark:bg-indigo-500/10 dark:text-indigo-200">
                  Save this assessment as a Draft first, then click <strong>Publish</strong> in the Assessment Management list to validate Groq readiness and make it live for students.
                </div>
              )}

              <div className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <div className="flex gap-2">
                  <button type="button" onClick={() => setAssessmentModalOpen(false)} className="button-secondary !py-2 text-xs">Cancel</button>
                  {wizardStep > 1 && (
                    <button type="button" onClick={() => setWizardStep((s) => s - 1)} className="button-secondary !py-2 text-xs">Previous</button>
                  )}
                </div>
                <div className="flex gap-2">
                  {wizardStep < 6 ? (
                    <button type="button" onClick={() => setWizardStep((s) => s + 1)} className="button-primary !py-2 text-xs">Next</button>
                  ) : (
                    <button type="submit" disabled={busy || !assessmentForm.title.trim()} className="button-primary !py-2 text-xs">{busy ? "Saving..." : "Save assessment"}</button>
                  )}
                </div>
              </div>
            </form>
          </ModalShell>
        )}

        {/* PUBLISH CONFIRMATION MODAL */}
        <ConfirmModal
          open={Boolean(publishCandidate)}
          title={`Publish "${publishCandidate?.title || ""}"?`}
          description={`This validates that the scenario pool (${publishCandidate?.scenarioPool.length || 0} scenarios), 100-mark rubric, and Groq API are ready, and makes the assessment visible to students.`}
          confirmLabel="Publish Assessment"
          busy={busy}
          onConfirm={() => void confirmPublishAssessment()}
          onCancel={() => setPublishCandidate(null)}
        />

        {/* SUBMISSION EVALUATION REPORT & OVERRIDE MODAL */}
        {selectedSubmission && (
          <ModalShell title={`Evaluation: ${selectedSubmission.attempt.profile.user.fullName}`} onClose={() => !busy && setSelectedSubmission(null)}>
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-900 dark:text-white">{selectedSubmission.attempt.assessment.title}</p>
                  <p className="text-slate-500">Scenario: {selectedSubmission.attempt.scenario.title}</p>
                </div>
                <button type="button" disabled={busy} onClick={() => void reevaluateSubmission(selectedSubmission.id)} className="button-secondary !px-3 !py-1.5 text-xs">
                  <RefreshCw size={13} /> Reevaluate with Groq
                </button>
              </div>

              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900">
                <p className="mb-1 font-bold uppercase tracking-wider text-slate-400">Submitted Prompt ({selectedSubmission.wordCount} words · ~{selectedSubmission.tokenEstimate} tokens)</p>
                <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-5 text-slate-700 dark:text-slate-200">{selectedSubmission.promptText}</pre>
              </div>

              {selectedSubmission.evaluation?.errorMessage && (
                <div className="rounded-xl bg-red-50 p-3 text-red-700 dark:bg-red-500/15 dark:text-red-300">
                  <strong>Evaluation Error:</strong> {selectedSubmission.evaluation.errorMessage}
                </div>
              )}

              {Array.isArray(selectedSubmission.evaluation?.dimensions) && (
                <div className="space-y-2">
                  {selectedSubmission.evaluation.dimensions.map((d) => (
                    <div key={d.name} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                      <div className="flex justify-between font-bold">
                        <span>{d.name}</span>
                        <span>{d.awarded_marks}/{d.maximum_marks} ({d.performance_level})</span>
                      </div>
                      {d.evidence.length > 0 && (
                        <p className="mt-1 text-slate-500">Evidence: &ldquo;{d.evidence[0].quote}&rdquo;</p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={submitOverride} className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                <p className="font-bold text-slate-800 dark:text-white">Admin Mark Override &amp; Examiner Comments</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-semibold">Final Score (0–100)</label>
                    <input className="input" type="number" step="0.5" min={0} max={100} value={overrideScore} onChange={(e) => setOverrideScore(e.target.value)} required />
                  </div>
                  <div className="flex items-end pb-2">
                    <label className="flex items-center gap-2 font-semibold">
                      <input type="checkbox" checked={resultsPublished} onChange={(e) => setResultsPublished(e.target.checked)} />
                      Results visible to student
                    </label>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Mandatory Reason for Override</label>
                  <input className="input" value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} minLength={5} required placeholder="Explain why the score was adjusted..." />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Examiner Comments (optional)</label>
                  <textarea className="input min-h-16" value={examinerComments} onChange={(e) => setExaminerComments(e.target.value)} />
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setSelectedSubmission(null)} className="button-secondary !py-2">Close</button>
                  <button type="submit" disabled={busy} className="button-primary !py-2">Save Override</button>
                </div>
              </form>

              {selectedSubmission.evaluation?.auditLogs && selectedSubmission.evaluation.auditLogs.length > 0 && (
                <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                  <p className="mb-2 font-bold">Audit Log</p>
                  <ul className="space-y-1 text-[11px] text-slate-500">
                    {selectedSubmission.evaluation.auditLogs.map((log) => (
                      <li key={log.id}>
                        {new Date(log.createdAt).toLocaleString()} · {log.action} ({log.previousFinalScore ?? "—"} → {log.newFinalScore ?? "—"}) — {log.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </ModalShell>
        )}
      </PageTransition>
    </AppShell>
  );
}

function Kpi({ label, value, suffix = "", sub }: { label: string; value: number; suffix?: string; sub: string }) {
  return (
    <div className="card-interactive p-5">
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-2 text-2xl font-bold text-[#12223d] dark:text-white"><AnimatedNumber value={value} suffix={suffix} /></p>
      <p className="mt-1 text-[11px] text-slate-400">{sub}</p>
    </div>
  );
}

function ModalShell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/65 p-4 backdrop-blur-sm">
      <section role="dialog" aria-modal="true" className="mx-auto my-6 w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-[#0d1428]">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-[#12223d] dark:text-white">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X size={18} /></button>
        </div>
        {children}
      </section>
    </div>
  );
}
