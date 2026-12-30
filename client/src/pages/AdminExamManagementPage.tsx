import { useEffect, useState } from "react";
import ExcelJS from "exceljs";
import {
  Activity, BarChart3, Calendar as CalendarIcon, CheckCircle2, Clock3, Copy, Download,
  FileText, History, LoaderCircle, Plus, RefreshCw, Rocket, ShieldAlert, ShieldCheck, Users, X
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, getApiErrorMessage } from "../api";
import { AppShell } from "../components/Shell";
import { AnimatedNumber, ConfirmModal, PageTransition, StatusPill } from "../components/ui";
import { showSuccessAlert } from "../feedback";

type SubTab = "overview" | "schedule" | "calendar" | "monitor" | "evaluations" | "audit";

const DISCIPLINES = [
  "Computer Science", "Software Engineering", "Information Technology", "Data Science",
  "Computer Engineering", "Cyber Security", "Artificial Intelligence", "Bioinformatics",
  "Information Systems", "Multimedia and Gaming"
];

type NsctExam = {
  id: string;
  title: string;
  code: string;
  description: string;
  academicYear: number;
  sittingType: "JANUARY_MAIN" | "SECOND_SITTING";
  academicSession: string;
  instructions: string;
  scheduledDate: string;
  reportingStart: string;
  checkInDeadline: string;
  startTime: string;
  endTime: string;
  timezone: string;
  partADurationMin: number;
  partBDurationMin: number;
  totalDurationMin: number;
  paperFormVersion: string;
  status: string;
  scenarioPool: Array<{ scenario: { id: string; title: string; category: string; difficulty: string; status: string } }>;
  _count: { registrations: number; attempts: number };
};

type OverviewStats = {
  totalExaminations: number;
  upcomingExaminations: number;
  publishedExaminations: number;
  draftExaminations: number;
  totalStudents: number;
  eligibleStudents: number;
  registeredStudents: number;
  startedAttempts: number;
  completedAttempts: number;
  absentCount: number;
  evaluationsPending: number;
  resultsPublished: number;
  averageScore: number;
  highestScore: number;
  lowestScore: number;
  bandDistribution: Array<{ band: string; count: number }>;
  criterionAverages: Array<{ code: string; average: number; weight: number; percentage: number }>;
  recentAuditLogs: Array<{
    id: string;
    action: string;
    reason: string;
    createdAt: string;
    actor: { fullName: string; email: string } | null;
    examination: { title: string; code: string };
  }>;
  groqConfigured: boolean;
};

type PromptScenario = {
  id: string;
  title: string;
  category: string;
  difficulty: string;
  status: string;
};

type MonitorAttempt = {
  id: string;
  status: string;
  startedAt: string;
  partADeadlineAt: string;
  partBDeadlineAt: string | null;
  extraTimeMinutes: number;
  partAScore: number | null;
  submittedPrompt: string | null;
  wordCount: number;
  profile: {
    user: { fullName: string; email: string };
    degreeProgram: { name: string } | null;
    university: { name: string } | null;
  };
  assignedScenario: { title: string; category: string } | null;
  evaluation: {
    evaluationStatus: string;
    aiTotalScore: number | null;
    finalTotalScore: number | null;
    performanceBand: string | null;
    copiedContentPercent: number | null;
    evaluationFlags: string[] | null;
    criteriaScores: Array<{ code: string; name: string; weight: number; level: number; marks: number; feedback: string }> | null;
    errorMessage: string | null;
  } | null;
};

export function AdminExamManagementPage() {
  const [tab, setTab] = useState<SubTab>("overview");
  const [overview, setOverview] = useState<OverviewStats | null>(null);
  const [exams, setExams] = useState<NsctExam[]>([]);
  const [scenarios, setScenarios] = useState<PromptScenario[]>([]);
  const [subjects, setSubjects] = useState<Array<{ id: string; name: string; publishedQuestionCount: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Wizard state
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);
  const [eligibilityPreviewCount, setEligibilityPreviewCount] = useState<number | null>(null);
  const [form, setForm] = useState({
    title: "NSCT 2027 January Main Sitting",
    code: "",
    description: "Official National Skill Competency Test — Part A (120m MCQ) & Part B (30m Prompt Engineering).",
    academicYear: 2027,
    sittingType: "JANUARY_MAIN" as "JANUARY_MAIN" | "SECOND_SITTING",
    academicSession: "2026-2027",
    instructions: "Complete Part A within 120 minutes, followed immediately by Part B (30 minutes) in one continuous sitting.",
    examDate: "2027-01-18",
    reportingTime: "08:30",
    checkInDeadlineTime: "09:15",
    startTime: "09:30",
    timezone: "Asia/Karachi",
    partADurationMin: 120,
    partBDurationMin: 30,
    durationOverrideReason: "",
    paperFormVersion: "Form-A",
    semesters: [7, 8] as number[],
    disciplines: [] as string[],
    scenarioIds: [] as string[],
    partASubjects: [] as Array<{ subjectId: string; questionCount: number }>
  });

  // Publish / Cancel / Monitor / Evaluation states
  const [publishTarget, setPublishTarget] = useState<NsctExam | null>(null);
  const [cancelTarget, setCancelTarget] = useState<NsctExam | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [selectedExamId, setSelectedExamId] = useState("");
  const [monitorData, setMonitorData] = useState<{ registrations: any[]; attempts: MonitorAttempt[] } | null>(null);
  const [evalAttempts, setEvalAttempts] = useState<MonitorAttempt[]>([]);
  const [extendTarget, setExtendTarget] = useState<MonitorAttempt | null>(null);
  const [extendMinutes, setExtendMinutes] = useState(15);
  const [extendReason, setExtendReason] = useState("");
  const [moderateTarget, setModerateTarget] = useState<MonitorAttempt | null>(null);
  const [moderateScore, setModerateScore] = useState("");
  const [moderateReason, setModerateReason] = useState("");

  const loadAll = async () => {
    setError("");
    try {
      const [ov, ex, sc, cat] = await Promise.all([
        api.get<OverviewStats>("/admin/nsct-examinations/overview"),
        api.get<NsctExam[]>("/admin/nsct-examinations"),
        api.get<PromptScenario[]>("/admin/prompt-scenarios"),
        api.get<{ subjects: Array<{ id: string; name: string; publishedQuestionCount: number }> }>("/admin/catalog")
      ]);
      setOverview(ov.data);
      setExams(ex.data);
      setScenarios(sc.data.filter((s) => s.status === "PUBLISHED"));
      setSubjects(cat.data.subjects.filter((s) => s.publishedQuestionCount > 0));
      if (!selectedExamId && ex.data.length) {
        setSelectedExamId(ex.data[0].id);
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to load NSCT Examination Management"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    if (!selectedExamId) return;
    if (tab === "monitor") {
      api.get(`/admin/nsct-examinations/${selectedExamId}/monitor`).then(({ data }) => setMonitorData(data)).catch(() => {});
    }
    if (tab === "evaluations") {
      api.get(`/admin/nsct-examinations/${selectedExamId}/evaluations`).then(({ data }) => setEvalAttempts(data)).catch(() => {});
    }
  }, [selectedExamId, tab]);

  const previewEligibility = async () => {
    try {
      const { data } = await api.post("/admin/nsct-examinations/preview-eligibility", {
        mode: form.disciplines.length ? "FILTERED" : "ALL_ELIGIBLE",
        semesters: form.semesters,
        disciplines: form.disciplines
      });
      setEligibilityPreviewCount(data.eligibleCount);
    } catch {
      setEligibilityPreviewCount(null);
    }
  };

  const openWizard = () => {
    setWizardStep(1);
    setError("");
    setForm((prev) => ({
      ...prev,
      code: "",
      scenarioIds: scenarios.map((s) => s.id)
    }));
    setWizardOpen(true);
    void previewEligibility();
  };

  const submitExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const toIso = (date: string, time: string) => new Date(`${date}T${time}:00+05:00`).toISOString();
      const { data } = await api.post("/admin/nsct-examinations", {
        title: form.title,
        code: form.code || undefined,
        description: form.description,
        academicYear: form.academicYear,
        sittingType: form.sittingType,
        academicSession: form.academicSession,
        instructions: form.instructions,
        scheduledDate: toIso(form.examDate, form.startTime),
        reportingStart: toIso(form.examDate, form.reportingTime),
        checkInDeadline: toIso(form.examDate, form.checkInDeadlineTime),
        startTime: toIso(form.examDate, form.startTime),
        timezone: form.timezone,
        partADurationMin: form.partADurationMin,
        partBDurationMin: form.partBDurationMin,
        durationOverrideReason: form.durationOverrideReason || undefined,
        paperFormVersion: form.paperFormVersion,
        partABlueprint: { subjects: form.partASubjects },
        eligibilityRules: {
          mode: form.disciplines.length ? "FILTERED" : "ALL_ELIGIBLE",
          semesters: form.semesters,
          disciplines: form.disciplines,
          universities: [],
          emails: []
        },
        scenarioIds: form.scenarioIds
      });
      setWizardOpen(false);
      showSuccessAlert(
        data.conflictWarning
          ? `Exam scheduled (${data.conflictWarning})`
          : "NSCT Examination created as draft."
      );
      await loadAll();
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to create NSCT examination"));
    } finally {
      setBusy(false);
    }
  };

  const publishExam = async () => {
    if (!publishTarget) return;
    setBusy(true);
    setError("");
    try {
      await api.post(`/admin/nsct-examinations/${publishTarget.id}/publish`);
      setPublishTarget(null);
      showSuccessAlert("NSCT Examination published and eligible students notified.");
      await loadAll();
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to publish examination"));
      setPublishTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const duplicateExam = async (exam: NsctExam) => {
    setBusy(true);
    try {
      await api.post(`/admin/nsct-examinations/${exam.id}/duplicate`);
      showSuccessAlert("Examination duplicated as a parallel Form-B draft.");
      await loadAll();
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to duplicate examination"));
    } finally {
      setBusy(false);
    }
  };

  const cancelExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setBusy(true);
    try {
      await api.post(`/admin/nsct-examinations/${cancelTarget.id}/cancel`, { reason: cancelReason });
      setCancelTarget(null);
      setCancelReason("");
      showSuccessAlert("Examination cancelled and students notified.");
      await loadAll();
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to cancel examination"));
    } finally {
      setBusy(false);
    }
  };

  const submitExtendTime = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extendTarget) return;
    setBusy(true);
    try {
      await api.post(`/admin/nsct-examinations/attempts/${extendTarget.id}/extend-time`, {
        extraMinutes: extendMinutes,
        reason: extendReason
      });
      setExtendTarget(null);
      setExtendReason("");
      showSuccessAlert("Time extension granted and recorded in audit logs.");
      const { data } = await api.get(`/admin/nsct-examinations/${selectedExamId}/monitor`);
      setMonitorData(data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to extend time"));
    } finally {
      setBusy(false);
    }
  };

  const triggerGroqEval = async (attemptId: string) => {
    setBusy(true);
    try {
      await api.post(`/admin/nsct-examinations/attempts/${attemptId}/evaluate`);
      showSuccessAlert("Groq 5-criterion evaluation completed.");
      const { data } = await api.get(`/admin/nsct-examinations/${selectedExamId}/evaluations`);
      setEvalAttempts(data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Groq evaluation failed"));
    } finally {
      setBusy(false);
    }
  };

  const submitModeration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moderateTarget) return;
    setBusy(true);
    try {
      await api.post(`/admin/nsct-examinations/attempts/${moderateTarget.id}/moderate`, {
        finalTotalScore: Number(moderateScore),
        reason: moderateReason,
        approve: true
      });
      setModerateTarget(null);
      setModerateReason("");
      showSuccessAlert("Moderation saved and approved.");
      const { data } = await api.get(`/admin/nsct-examinations/${selectedExamId}/evaluations`);
      setEvalAttempts(data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to save moderation"));
    } finally {
      setBusy(false);
    }
  };

  const publishResults = async () => {
    if (!selectedExamId) return;
    setBusy(true);
    try {
      await api.post(`/admin/nsct-examinations/${selectedExamId}/publish-results`);
      showSuccessAlert("NSCT results published to students.");
      await loadAll();
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to publish results"));
    } finally {
      setBusy(false);
    }
  };

  const exportResultsExcel = async () => {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("NSCT Results");
    sheet.columns = [
      { header: "Student", key: "name", width: 24 },
      { header: "Email", key: "email", width: 28 },
      { header: "Programme", key: "prog", width: 24 },
      { header: "Part A Score (%)", key: "partA", width: 16 },
      { header: "Part B Score (/100)", key: "partB", width: 18 },
      { header: "Performance Band", key: "band", width: 20 },
      { header: "Status", key: "status", width: 18 }
    ];
    sheet.addRows(
      evalAttempts.map((a) => ({
        name: a.profile.user.fullName,
        email: a.profile.user.email,
        prog: a.profile.degreeProgram?.name || "",
        partA: a.partAScore ?? "N/A",
        partB: a.evaluation?.finalTotalScore ?? "Pending",
        band: a.evaluation?.performanceBand ?? "",
        status: a.evaluation?.evaluationStatus ?? "PENDING"
      }))
    );
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nsct-results-${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalMinutes = form.partADurationMin + form.partBDurationMin;
  const nonOfficialDuration = form.partADurationMin !== 120 || form.partBDurationMin !== 30;

  return (
    <AppShell>
      <PageTransition>
        <div className="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#070d1f] via-[#12223d] to-[#1e1b4b] px-6 py-7 text-white shadow-xl ring-1 ring-white/10 sm:px-8">
          <div className="relative flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[.18em] text-cyan-300">
                <CalendarIcon size={13} /> NSCT 2027 Examination Engine
              </p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Examination Management</h1>
              <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
                Schedule continuous 150-minute sittings (Part A 120m + Part B 30m), manage eligibility, monitor live sittings, and moderate Groq evaluations.
              </p>
            </div>
            <button type="button" onClick={openWizard} className="button-primary !rounded-xl !px-4 !py-2.5 text-xs">
              <Plus size={15} /> Schedule NSCT Exam
            </button>
          </div>

          <nav className="relative mt-6 flex flex-wrap gap-2">
            {(
              [
                ["overview", "Overview", BarChart3],
                ["schedule", "Test Scheduling & Sittings", Rocket],
                ["calendar", "Calendar", CalendarIcon],
                ["monitor", "Live Monitoring", Activity],
                ["evaluations", "Evaluation & Moderation", FileText],
                ["audit", "Audit Logs", History]
              ] as const
            ).map(([k, label, Icon]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  tab === k ? "bg-white text-[#0b1739] shadow-sm" : "bg-white/10 text-slate-200 hover:bg-white/20"
                }`}
              >
                <Icon size={14} /> {label}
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
            <span className="inline-flex items-center gap-2"><LoaderCircle size={18} className="animate-spin" /> Loading Examination Management...</span>
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            {tab === "overview" && overview && (
              <>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <StatCard label="Total Examinations" value={overview.totalExaminations} sub={`${overview.upcomingExaminations} upcoming · ${overview.publishedExaminations} published · ${overview.draftExaminations} draft`} />
                  <StatCard label="Eligible & Registered" value={overview.eligibleStudents} sub={`${overview.registeredStudents} registered of ${overview.totalStudents} students`} />
                  <StatCard label="Sitting Participation" value={overview.startedAttempts} sub={`${overview.completedAttempts} completed · ${overview.absentCount} absent`} />
                  <StatCard label="Part B Avg Score" value={overview.averageScore} suffix="/100" sub={`${overview.evaluationsPending} pending · ${overview.resultsPublished} published`} />
                </div>

                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="card p-5 sm:p-6">
                    <h2 className="text-base font-bold text-[#12223d] dark:text-white">NSCT 5-Criterion Performance (C1–C5)</h2>
                    <div className="mt-4 h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={overview.criterionAverages}>
                          <CartesianGrid stroke="#e2e8f0" strokeOpacity={0.3} vertical={false} />
                          <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                          <Tooltip formatter={(v) => [`${v}%`, "Avg Attainment"]} />
                          <Bar dataKey="percentage" fill="#4f46e5" radius={[6, 6, 0, 0]} barSize={32} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                  <div className="card p-5 sm:p-6">
                    <h2 className="text-base font-bold text-[#12223d] dark:text-white">Performance Band Distribution</h2>
                    <div className="mt-4 h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={overview.bandDistribution}>
                          <CartesianGrid stroke="#e2e8f0" strokeOpacity={0.3} vertical={false} />
                          <XAxis dataKey="band" tick={{ fontSize: 11 }} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Bar dataKey="count" fill="#06b6d4" radius={[6, 6, 0, 0]} barSize={32} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              </>
            )}

            {(tab === "schedule" || tab === "calendar") && (
              <div className="card p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-[#12223d] dark:text-white">
                      {tab === "calendar" ? "Examination Calendar & Timeline" : "Scheduled Examinations & Sittings"}
                    </h2>
                    <p className="text-xs text-slate-500">All dates displayed in configured sitting timezone (default Asia/Karachi).</p>
                  </div>
                  <button type="button" onClick={openWizard} className="button-primary !rounded-xl !px-4 !py-2 text-xs">
                    <Plus size={14} /> New Sitting
                  </button>
                </div>

                <div className="mt-5 space-y-3">
                  {exams.map((ex) => (
                    <article key={ex.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-[#12223d] dark:text-white">{ex.title}</h3>
                          <StatusPill tone="indigo">{ex.code}</StatusPill>
                          <StatusPill tone={ex.status === "CANCELLED" ? "red" : ex.status === "RESULTS_PUBLISHED" || ex.status === "PUBLISHED" || ex.status === "SCHEDULED" ? "emerald" : "neutral"}>
                            {ex.status}
                          </StatusPill>
                          <StatusPill tone="cyan">{ex.sittingType === "JANUARY_MAIN" ? "January Main" : "Second Sitting"} · {ex.paperFormVersion}</StatusPill>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                          {new Date(ex.startTime).toLocaleString()} ({ex.timezone}) · {ex.totalDurationMin} min (Part A {ex.partADurationMin}m + Part B {ex.partBDurationMin}m) · {ex._count.registrations} eligible · {ex.scenarioPool.length} scenarios
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {ex.status === "DRAFT" && (
                          <button type="button" onClick={() => setPublishTarget(ex)} className="button-primary !rounded-lg !px-3 !py-1.5 text-xs">
                            <Rocket size={13} /> Publish
                          </button>
                        )}
                        <button type="button" onClick={() => void duplicateExam(ex)} className="button-secondary !rounded-lg !px-3 !py-1.5 text-xs">
                          <Copy size={13} /> Duplicate Form-B
                        </button>
                        {ex.status !== "CANCELLED" && (
                          <button type="button" onClick={() => setCancelTarget(ex)} className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 dark:bg-red-500/15 dark:text-red-300">
                            Cancel
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                  {exams.length === 0 && <p className="py-8 text-center text-sm text-slate-500">No NSCT examinations scheduled yet.</p>}
                </div>
              </div>
            )}

            {(tab === "monitor" || tab === "evaluations") && (
              <div className="card space-y-4 p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <label className="text-xs font-semibold">Examination:</label>
                    <select className="input !w-auto !py-2 text-xs" value={selectedExamId} onChange={(e) => setSelectedExamId(e.target.value)}>
                      {exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.title} ({ex.code})</option>)}
                    </select>
                  </div>
                  {tab === "evaluations" && (
                    <div className="flex gap-2">
                      <button type="button" onClick={() => void exportResultsExcel()} className="button-secondary !rounded-xl !px-3 !py-2 text-xs">
                        <Download size={14} /> Export Excel
                      </button>
                      <button type="button" disabled={busy || !evalAttempts.length} onClick={() => void publishResults()} className="button-primary !rounded-xl !px-4 !py-2 text-xs">
                        <CheckCircle2 size={14} /> Approve &amp; Publish Results
                      </button>
                    </div>
                  )}
                </div>

                {tab === "monitor" && monitorData && (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full min-w-[800px] border-collapse text-left text-xs">
                      <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-900">
                        <tr>
                          <th className="px-3 py-3">Candidate</th>
                          <th className="px-3 py-3">Status</th>
                          <th className="px-3 py-3">Assigned Scenario</th>
                          <th className="px-3 py-3">Extra Time</th>
                          <th className="px-3 py-3">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {monitorData.attempts.map((a) => (
                          <tr key={a.id}>
                            <td className="px-3 py-3 font-semibold">{a.profile.user.fullName} ({a.profile.user.email})</td>
                            <td className="px-3 py-3"><StatusPill tone="indigo">{a.status}</StatusPill></td>
                            <td className="px-3 py-3">{a.assignedScenario?.title || "Pending Part B"}</td>
                            <td className="px-3 py-3">+{a.extraTimeMinutes} min</td>
                            <td className="px-3 py-3">
                              {["PART_A_IN_PROGRESS", "PART_B_IN_PROGRESS"].includes(a.status) && (
                                <button type="button" onClick={() => setExtendTarget(a)} className="font-semibold text-indigo-600 hover:underline">
                                  Extend Time
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                        {monitorData.attempts.length === 0 && (
                          <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">No candidates have started this sitting yet.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {tab === "evaluations" && (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full min-w-[900px] border-collapse text-left text-xs">
                      <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-900">
                        <tr>
                          <th className="px-3 py-3">Candidate</th>
                          <th className="px-3 py-3">Part A</th>
                          <th className="px-3 py-3">Part B Score</th>
                          <th className="px-3 py-3">Band</th>
                          <th className="px-3 py-3">Flags</th>
                          <th className="px-3 py-3">Status</th>
                          <th className="px-3 py-3">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {evalAttempts.map((a) => (
                          <tr key={a.id}>
                            <td className="px-3 py-3 font-semibold">{a.profile.user.fullName}</td>
                            <td className="px-3 py-3">{a.partAScore !== null ? `${a.partAScore}%` : "—"}</td>
                            <td className="px-3 py-3 font-bold text-indigo-600">{a.evaluation?.finalTotalScore ?? "—"}</td>
                            <td className="px-3 py-3">{a.evaluation?.performanceBand || "—"}</td>
                            <td className="px-3 py-3">
                              {(a.evaluation?.evaluationFlags || []).map((f) => (
                                <span key={f} className="mr-1 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">{f}</span>
                              ))}
                            </td>
                            <td className="px-3 py-3"><StatusPill tone={a.evaluation?.evaluationStatus === "PUBLISHED" ? "emerald" : a.evaluation?.evaluationStatus === "FAILED" ? "red" : "amber"}>{a.evaluation?.evaluationStatus || "PENDING"}</StatusPill></td>
                            <td className="flex gap-2 px-3 py-3">
                              <button type="button" onClick={() => void triggerGroqEval(a.id)} className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline">
                                <RefreshCw size={12} /> Evaluate
                              </button>
                              {a.evaluation && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModerateTarget(a);
                                    setModerateScore(String(a.evaluation?.finalTotalScore ?? 0));
                                  }}
                                  className="font-semibold text-emerald-600 hover:underline"
                                >
                                  Moderate
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                        {evalAttempts.length === 0 && (
                          <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">No submitted sittings for this examination yet.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {tab === "audit" && overview && (
              <div className="card p-5 sm:p-6">
                <h2 className="text-lg font-bold text-[#12223d] dark:text-white">Examination Audit Logs</h2>
                <ul className="mt-4 space-y-2 text-xs">
                  {overview.recentAuditLogs.map((log) => (
                    <li key={log.id} className="flex flex-wrap justify-between gap-2 rounded-xl border border-slate-100 p-3 dark:border-slate-800">
                      <span><strong>{log.action}</strong> · {log.examination.title} ({log.examination.code}) — {log.reason}</span>
                      <span className="text-slate-400">{new Date(log.createdAt).toLocaleString()}</span>
                    </li>
                  ))}
                  {overview.recentAuditLogs.length === 0 && <p className="py-6 text-center text-slate-500">No audit events recorded yet.</p>}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* 6-STEP CREATE EXAMINATION WIZARD */}
        {wizardOpen && (
          <div role="presentation" className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/65 p-4 backdrop-blur-sm">
            <section role="dialog" aria-modal="true" className="mx-auto my-4 w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-[#0d1428]">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <h2 className="text-lg font-bold text-[#12223d] dark:text-white">Create NSCT Examination (Step {wizardStep} of 6)</h2>
                <button type="button" onClick={() => setWizardOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
              </div>

              <div className="my-4 flex flex-wrap gap-1.5">
                {["1. Basic Info", "2. Schedule", "3. Structure", "4. Eligibility", "5. Scenarios & Form", "6. Review"].map((lbl, idx) => (
                  <button key={lbl} type="button" onClick={() => setWizardStep(idx + 1)} className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${wizardStep === idx + 1 ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>
                    {lbl}
                  </button>
                ))}
              </div>

              <form onSubmit={submitExam} className="space-y-4 text-xs">
                {wizardStep === 1 && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div><label className="mb-1 block font-semibold">Examination Title</label><input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></div>
                    <div><label className="mb-1 block font-semibold">Examination Code (auto if blank)</label><input className="input" placeholder="NSCT-2027-JAN-..." value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></div>
                    <div><label className="mb-1 block font-semibold">Sitting Type</label><select className="input" value={form.sittingType} onChange={(e) => setForm({ ...form, sittingType: e.target.value as "JANUARY_MAIN" | "SECOND_SITTING" })}><option value="JANUARY_MAIN">January Main Sitting (7th/8th Sem)</option><option value="SECOND_SITTING">Second Sitting (Improvement)</option></select></div>
                    <div><label className="mb-1 block font-semibold">Academic Year</label><input className="input" type="number" value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: Number(e.target.value) })} /></div>
                    <div className="sm:col-span-2"><label className="mb-1 block font-semibold">Instructions</label><textarea className="input min-h-20" value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} /></div>
                  </div>
                )}

                {wizardStep === 2 && (
                  <div className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div><label className="mb-1 block font-semibold">Examination Date</label><input className="input" type="date" value={form.examDate} onChange={(e) => setForm({ ...form, examDate: e.target.value })} required /></div>
                      <div><label className="mb-1 block font-semibold">Timezone</label><input className="input" value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} /></div>
                      <div><label className="mb-1 block font-semibold">Reporting / Check-in Start</label><input className="input" type="time" value={form.reportingTime} onChange={(e) => setForm({ ...form, reportingTime: e.target.value })} required /></div>
                      <div><label className="mb-1 block font-semibold">Check-in Deadline</label><input className="input" type="time" value={form.checkInDeadlineTime} onChange={(e) => setForm({ ...form, checkInDeadlineTime: e.target.value })} required /></div>
                      <div><label className="mb-1 block font-semibold">Exam Start Time</label><input className="input" type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} required /></div>
                      <div><label className="mb-1 block font-semibold">Calculated Total Duration</label><input className="input" disabled value={`${totalMinutes} minutes (continuous sitting)`} /></div>
                    </div>
                  </div>
                )}

                {wizardStep === 3 && (
                  <div className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                        <p className="font-bold">Part A — MCQ Examination</p>
                        <p className="mt-1 text-slate-500">Computing Core &amp; Domain Core · 4 options · No negative marking</p>
                        <label className="mt-2 block font-semibold">Duration (default 120 min)</label>
                        <input className="input mt-1" type="number" min={10} max={240} value={form.partADurationMin} onChange={(e) => setForm({ ...form, partADurationMin: Number(e.target.value) })} />
                      </div>
                      <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                        <p className="font-bold">Part B — Prompt-Writing Assessment</p>
                        <p className="mt-1 text-slate-500">1 realistic scenario · Plain text · Soft limit 300–600 words</p>
                        <label className="mt-2 block font-semibold">Duration (default 30 min)</label>
                        <input className="input mt-1" type="number" min={10} max={120} value={form.partBDurationMin} onChange={(e) => setForm({ ...form, partBDurationMin: Number(e.target.value) })} />
                      </div>
                    </div>
                    {nonOfficialDuration && (
                      <div className="rounded-xl bg-amber-50 p-3 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
                        <p className="font-bold"><ShieldAlert size={13} className="mr-1 inline" /> Official NSCT duration (120m + 30m = 150m) modified.</p>
                        <input className="input mt-2" placeholder="Policy authorization reason..." value={form.durationOverrideReason} onChange={(e) => setForm({ ...form, durationOverrideReason: e.target.value })} />
                      </div>
                    )}
                  </div>
                )}

                {wizardStep === 4 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="font-semibold">Eligible Semesters (Default: 7th &amp; 8th)</p>
                      <button type="button" onClick={() => void previewEligibility()} className="font-semibold text-indigo-600 hover:underline">
                        Refresh Eligible Count ({eligibilityPreviewCount ?? "—"})
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                        <label key={sem} className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5">
                          <input
                            type="checkbox"
                            checked={form.semesters.includes(sem)}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                semesters: e.target.checked ? [...prev.semesters, sem] : prev.semesters.filter((s) => s !== sem)
                              }))
                            }
                          />
                          Sem {sem}
                        </label>
                      ))}
                    </div>
                    <p className="font-semibold">Computing Disciplines (leave unchecked for all approved programmes)</p>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {DISCIPLINES.map((d) => (
                        <label key={d} className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={form.disciplines.includes(d)}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                disciplines: e.target.checked ? [...prev.disciplines, d] : prev.disciplines.filter((x) => x !== d)
                              }))
                            }
                          />
                          {d}
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {wizardStep === 5 && (
                  <div className="space-y-3">
                    <div><label className="mb-1 block font-semibold">Paper Form Version</label><input className="input" value={form.paperFormVersion} onChange={(e) => setForm({ ...form, paperFormVersion: e.target.value })} /></div>
                    <div>
                      <p className="mb-1 font-semibold">Part B Approved Scenario Pool ({form.scenarioIds.length} selected)</p>
                      <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border p-2.5 dark:border-slate-800">
                        {scenarios.map((s) => (
                          <label key={s.id} className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={form.scenarioIds.includes(s.id)}
                              onChange={(e) =>
                                setForm((prev) => ({
                                  ...prev,
                                  scenarioIds: e.target.checked ? [...prev.scenarioIds, s.id] : prev.scenarioIds.filter((id) => id !== s.id)
                                }))
                              }
                            />
                            <span>{s.title} ({s.category} · {s.difficulty})</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    <div>
                      <p className="mb-1 font-semibold">Part A MCQ Subject Allocation (Optional)</p>
                      <div className="max-h-32 space-y-1 overflow-y-auto rounded-xl border p-2.5 dark:border-slate-800">
                        {subjects.map((sub) => {
                          const existing = form.partASubjects.find((x) => x.subjectId === sub.id);
                          return (
                            <label key={sub.id} className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={Boolean(existing)}
                                  onChange={(e) =>
                                    setForm((prev) => ({
                                      ...prev,
                                      partASubjects: e.target.checked
                                        ? [...prev.partASubjects, { subjectId: sub.id, questionCount: Math.min(10, sub.publishedQuestionCount) }]
                                        : prev.partASubjects.filter((x) => x.subjectId !== sub.id)
                                    }))
                                  }
                                />
                                {sub.name} ({sub.publishedQuestionCount} avail)
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {wizardStep === 6 && (
                  <div className="space-y-2 rounded-xl border p-4 dark:border-slate-800">
                    <p><strong>Title:</strong> {form.title}</p>
                    <p><strong>Sitting:</strong> {form.sittingType} · <strong>Form:</strong> {form.paperFormVersion}</p>
                    <p><strong>Schedule:</strong> {form.examDate} at {form.startTime} ({form.timezone}) · Total {totalMinutes} min</p>
                    <p><strong>Part B Scenarios:</strong> {form.scenarioIds.length} approved · <strong>Part A Subjects:</strong> {form.partASubjects.length}</p>
                  </div>
                )}

                <div className="flex justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setWizardOpen(false)} className="button-secondary !py-2">Cancel</button>
                    {wizardStep > 1 && <button type="button" onClick={() => setWizardStep((s) => s - 1)} className="button-secondary !py-2">Previous</button>}
                  </div>
                  {wizardStep < 6 ? (
                    <button type="button" onClick={() => setWizardStep((s) => s + 1)} className="button-primary !py-2">Next</button>
                  ) : (
                    <button type="submit" disabled={busy} className="button-primary !py-2">{busy ? "Saving..." : "Save Examination Draft"}</button>
                  )}
                </div>
              </form>
            </section>
          </div>
        )}

        <ConfirmModal
          open={Boolean(publishTarget)}
          title={`Publish "${publishTarget?.title || ""}"?`}
          description="This validates the schedule, scenario pool, and Groq integration, and notifies all eligible students."
          confirmLabel="Publish Examination"
          busy={busy}
          onConfirm={() => void publishExam()}
          onCancel={() => setPublishTarget(null)}
        />

        {cancelTarget && (
          <div role="presentation" className="fixed inset-0 z-50 grid place-items-center bg-slate-950/65 p-4">
            <form onSubmit={cancelExam} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 dark:bg-[#0d1428]">
              <h3 className="text-base font-bold">Cancel "{cancelTarget.title}"</h3>
              <input className="input" placeholder="Mandatory cancellation reason..." value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} minLength={5} required />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCancelTarget(null)} className="button-secondary !py-2">Close</button>
                <button type="submit" disabled={busy} className="button-primary !py-2">Confirm Cancel</button>
              </div>
            </form>
          </div>
        )}

        {extendTarget && (
          <div role="presentation" className="fixed inset-0 z-50 grid place-items-center bg-slate-950/65 p-4">
            <form onSubmit={submitExtendTime} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 dark:bg-[#0d1428]">
              <h3 className="text-base font-bold">Extend Time: {extendTarget.profile.user.fullName}</h3>
              <input className="input" type="number" min={1} max={120} value={extendMinutes} onChange={(e) => setExtendMinutes(Number(e.target.value))} required />
              <input className="input" placeholder="Mandatory audit reason..." value={extendReason} onChange={(e) => setExtendReason(e.target.value)} minLength={5} required />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setExtendTarget(null)} className="button-secondary !py-2">Close</button>
                <button type="submit" disabled={busy} className="button-primary !py-2">Grant Extension</button>
              </div>
            </form>
          </div>
        )}

        {moderateTarget && (
          <div role="presentation" className="fixed inset-0 z-50 grid place-items-center bg-slate-950/65 p-4">
            <form onSubmit={submitModeration} className="w-full max-w-lg space-y-3 rounded-2xl bg-white p-6 text-xs dark:bg-[#0d1428]">
              <h3 className="text-base font-bold">Moderate Part B: {moderateTarget.profile.user.fullName}</h3>
              <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl bg-slate-50 p-3 dark:bg-slate-900">
                {(moderateTarget.evaluation?.criteriaScores || []).map((c) => (
                  <p key={c.code}><strong>{c.code} ({c.marks}/{c.weight}):</strong> {c.feedback}</p>
                ))}
              </div>
              <input className="input" type="number" step="0.5" min={0} max={100} value={moderateScore} onChange={(e) => setModerateScore(e.target.value)} required />
              <input className="input" placeholder="Mandatory moderation reason..." value={moderateReason} onChange={(e) => setModerateReason(e.target.value)} minLength={5} required />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setModerateTarget(null)} className="button-secondary !py-2">Close</button>
                <button type="submit" disabled={busy} className="button-primary !py-2">Approve Moderation</button>
              </div>
            </form>
          </div>
        )}
      </PageTransition>
    </AppShell>
  );
}

function StatCard({ label, value, suffix = "", sub }: { label: string; value: number; suffix?: string; sub: string }) {
  return (
    <div className="card-interactive p-5">
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-2 text-2xl font-bold text-[#12223d] dark:text-white"><AnimatedNumber value={value} suffix={suffix} /></p>
      <p className="mt-1 text-[11px] text-slate-400">{sub}</p>
    </div>
  );
}
