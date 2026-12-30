import { useEffect, useState } from "react";
import { ArrowLeft, Download, FileSpreadsheet, LoaderCircle, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { AppShell } from "../components/Shell";
import { PageTransition } from "../components/ui";
import { confirmAction, showSuccessAlert } from "../feedback";

type ExaminationResult = {
  id: string;
  resultType?: "EXAM" | "QUIZ";
  studentName: string;
  email: string;
  registrationNumber: string | null;
  department: string;
  semester: number | null;
  university: string;
  examination: string;
  score: number | null;
  status: "SUBMITTED" | "EXPIRED";
  submittedAt: string | null;
};

type StudentOverview = {
  id: string;
  studentName: string;
  email: string;
  registrationNumber: string | null;
  department: string;
  semester: number | null;
  university: string;
  completedQuizzes: number;
  averageQuizScore: number | null;
  completedMocks: number;
  bestExamScore: number | null;
  passwordless: boolean;
  createdAt: string;
};

export function AdminResultsPage() {
  const [results, setResults] = useState<ExaminationResult[]>([]);
  const [students, setStudents] = useState<StudentOverview[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get<ExaminationResult[]>("/admin/examination-results"),
      api.get<StudentOverview[]>("/admin/students")
        .then((res) => (Array.isArray(res?.data) ? res.data : []))
        .catch(() => [] as StudentOverview[])
    ])
      .then(([examRes, studentRows]) => {
        if (!active) return;
        setResults(examRes.data);
        setStudents(studentRows);
      })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError, "Unable to load examination results")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const deleteResult = async (result: ExaminationResult) => {
    const confirmed = await confirmAction(
      "Delete student result?",
      `Remove ${result.studentName}'s result for "${result.examination}"? This cannot be undone.`,
      "Delete result"
    );
    if (!confirmed) return;
    setDeletingId(result.id);
    setError("");
    try {
      const typeParam = result.resultType ? `?type=${result.resultType}` : "";
      await api.delete(`/admin/examination-results/${result.id}${typeParam}`);
      setResults((current) => current.filter((item) => item.id !== result.id));
      showSuccessAlert("Student result deleted.");
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, "Unable to delete student result"));
    } finally {
      setDeletingId(null);
    }
  };

  const exportWorkbook = async () => {
    setExporting(true);
    setError("");
    try {
      const blob = await buildExaminationWorkbook(results, students);
      const url = URL.createObjectURL(blob);
      const download = document.createElement("a");
      download.href = url;
      download.download = `student-performance-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(download);
      download.click();
      download.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      showSuccessAlert("Student performance exported.");
    } catch (exportError) {
      setError(getErrorMessage(exportError, "Unable to export student performance"));
    } finally {
      setExporting(false);
    }
  };

  return <AppShell>
    <PageTransition>
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><Link to="/admin" className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-indigo-700 hover:text-indigo-900 dark:text-indigo-400 dark:hover:text-indigo-300"><ArrowLeft size={15} /> Administration</Link><p className="text-xs font-bold uppercase tracking-[.16em] text-indigo-600 dark:text-indigo-400">Assessment results</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-[#12223d] dark:text-white sm:text-4xl">Student examination performance</h1><p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Results from submitted mock examinations, practice quizzes, and imported students.</p></div>
      <button type="button" disabled={(!results.length && !students.length) || loading || exporting} onClick={() => void exportWorkbook()} className="button-primary !rounded-lg !px-4 !py-2.5 disabled:cursor-not-allowed disabled:opacity-50"><Download size={16} />{exporting ? "Preparing Excel file..." : "Export Excel"}</button>
    </div>
    {error && <div role="alert" className="mt-5 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
    <section className="card mt-6 p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3"><div><h2 className="text-base font-bold text-[#12223d]">All student results</h2><p className="mt-1 text-sm text-slate-500">{results.length} examination attempts</p></div><FileSpreadsheet className="text-emerald-600" size={20} /></div>
      {loading ? <div className="grid min-h-40 place-items-center text-sm text-slate-500"><span className="inline-flex items-center gap-2"><LoaderCircle size={16} className="animate-spin" />Loading examination results...</span></div> : results.length ? <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[1100px] border-collapse text-left text-xs">
          <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr>
            <th className="px-3 py-3 font-semibold">Student</th><th className="px-3 py-3 font-semibold">Email</th><th className="px-3 py-3 font-semibold">Registration no.</th><th className="px-3 py-3 font-semibold">Department / programme</th><th className="px-3 py-3 font-semibold">University</th><th className="px-3 py-3 font-semibold">Semester</th><th className="px-3 py-3 font-semibold">Examination</th><th className="px-3 py-3 font-semibold">Score</th><th className="px-3 py-3 font-semibold">Status</th><th className="px-3 py-3 font-semibold">Submitted</th><th className="px-3 py-3 font-semibold">Actions</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-100">{results.map((result) => <tr key={result.id} className="text-slate-600 hover:bg-slate-50/70">
            <td className="whitespace-nowrap px-3 py-3 font-semibold text-[#12223d]">{result.studentName}</td><td className="whitespace-nowrap px-3 py-3">{result.email}</td><td className="whitespace-nowrap px-3 py-3">{result.registrationNumber || "—"}</td><td className="px-3 py-3">{result.department || "—"}</td><td className="px-3 py-3">{result.university || "—"}</td><td className="whitespace-nowrap px-3 py-3">{result.semester ? `Semester ${result.semester}` : "—"}</td><td className="px-3 py-3 font-medium text-slate-700">{result.examination}</td><td className="whitespace-nowrap px-3 py-3 font-semibold text-[#12223d]">{result.score === null ? "—" : `${result.score.toFixed(1)}%`}</td><td className="whitespace-nowrap px-3 py-3"><StatusBadge status={result.status} /></td><td className="whitespace-nowrap px-3 py-3">{result.submittedAt ? new Date(result.submittedAt).toLocaleString() : "—"}</td>
            <td className="whitespace-nowrap px-3 py-3">
              <button
                type="button"
                disabled={deletingId === result.id}
                onClick={() => void deleteResult(result)}
                aria-label={`Delete result for ${result.studentName}`}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
              >
                <Trash2 size={13} /> Delete
              </button>
            </td>
          </tr>)}</tbody>
        </table>
      </div> : <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-5 py-8 text-center text-sm text-slate-500">No student examination results have been submitted yet.</div>}
    </section>

    <section className="card mt-6 p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3"><div><h2 className="text-base font-bold text-[#12223d]">Imported &amp; registered students</h2><p className="mt-1 text-sm text-slate-500">{students.length} students</p></div><FileSpreadsheet className="text-indigo-600" size={20} /></div>
      {loading ? <div className="grid min-h-32 place-items-center text-sm text-slate-500"><span className="inline-flex items-center gap-2"><LoaderCircle size={16} className="animate-spin" />Loading students...</span></div> : students.length ? <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[1000px] border-collapse text-left text-xs">
          <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr>
            <th className="px-3 py-3 font-semibold">Student</th><th className="px-3 py-3 font-semibold">Email</th><th className="px-3 py-3 font-semibold">Registration no.</th><th className="px-3 py-3 font-semibold">Department / programme</th><th className="px-3 py-3 font-semibold">Semester</th><th className="px-3 py-3 font-semibold">Practice quizzes</th><th className="px-3 py-3 font-semibold">Avg practice score</th><th className="px-3 py-3 font-semibold">Mock exams</th><th className="px-3 py-3 font-semibold">Best exam score</th><th className="px-3 py-3 font-semibold">Sign-in mode</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-100">{students.map((student) => <tr key={student.id} className="text-slate-600 hover:bg-slate-50/70">
            <td className="whitespace-nowrap px-3 py-3 font-semibold text-[#12223d]">{student.studentName}</td>
            <td className="whitespace-nowrap px-3 py-3">{student.email}</td>
            <td className="whitespace-nowrap px-3 py-3">{student.registrationNumber || "—"}</td>
            <td className="px-3 py-3">{student.department || "—"}</td>
            <td className="whitespace-nowrap px-3 py-3">{student.semester ? `Semester ${student.semester}` : "—"}</td>
            <td className="whitespace-nowrap px-3 py-3">{student.completedQuizzes}</td>
            <td className="whitespace-nowrap px-3 py-3 font-semibold text-[#12223d]">{student.averageQuizScore === null ? "—" : `${student.averageQuizScore.toFixed(1)}%`}</td>
            <td className="whitespace-nowrap px-3 py-3">{student.completedMocks}</td>
            <td className="whitespace-nowrap px-3 py-3 font-semibold text-[#12223d]">{student.bestExamScore === null ? "—" : `${student.bestExamScore.toFixed(1)}%`}</td>
            <td className="whitespace-nowrap px-3 py-3"><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${student.passwordless ? "bg-indigo-50 text-indigo-700" : "bg-slate-100 text-slate-600"}`}>{student.passwordless ? "Email only" : "Password"}</span></td>
          </tr>)}</tbody>
        </table>
      </div> : <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-5 py-8 text-center text-sm text-slate-500">No students have been imported or registered yet.</div>}
    </section>
    </PageTransition>
  </AppShell>;
}

export async function buildExaminationWorkbook(results: ExaminationResult[], students: StudentOverview[] = []) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "NSCT PRO";
  const worksheet = workbook.addWorksheet("Exam Performance");
  worksheet.columns = [
    { header: "Student name", key: "studentName", width: 26 },
    { header: "Email", key: "email", width: 32 },
    { header: "Registration number", key: "registrationNumber", width: 22 },
    { header: "Department / programme", key: "department", width: 30 },
    { header: "University", key: "university", width: 36 },
    { header: "Semester", key: "semester", width: 14 },
    { header: "Examination", key: "examination", width: 30 },
    { header: "Score (%)", key: "score", width: 14, style: { numFmt: "0.0" } },
    { header: "Status", key: "status", width: 16 },
    { header: "Submitted at", key: "submittedAt", width: 24, style: { numFmt: "yyyy-mm-dd hh:mm" } }
  ];
  worksheet.addRows(results.map((result) => ({
    studentName: safeSpreadsheetText(result.studentName),
    email: safeSpreadsheetText(result.email),
    registrationNumber: safeSpreadsheetText(result.registrationNumber || ""),
    department: safeSpreadsheetText(result.department),
    university: safeSpreadsheetText(result.university),
    semester: result.semester,
    examination: safeSpreadsheetText(result.examination),
    score: result.score,
    status: result.status,
    submittedAt: result.submittedAt ? new Date(result.submittedAt) : null
  })));
  worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  worksheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF243B68" } };
  worksheet.views = [{ state: "frozen", ySplit: 1 }];
  worksheet.autoFilter = { from: "A1", to: "J1" };

  if (students.length > 0) {
    const studentSheet = workbook.addWorksheet("Students & Practice");
    studentSheet.columns = [
      { header: "Student name", key: "studentName", width: 26 },
      { header: "Email", key: "email", width: 32 },
      { header: "Registration number", key: "registrationNumber", width: 22 },
      { header: "Department / programme", key: "department", width: 30 },
      { header: "Semester", key: "semester", width: 14 },
      { header: "Practice quizzes", key: "completedQuizzes", width: 18 },
      { header: "Avg practice score (%)", key: "averageQuizScore", width: 22, style: { numFmt: "0.0" } },
      { header: "Mock exams", key: "completedMocks", width: 14 },
      { header: "Best exam score (%)", key: "bestExamScore", width: 20, style: { numFmt: "0.0" } },
      { header: "Sign-in mode", key: "signInMode", width: 16 }
    ];
    studentSheet.addRows(students.map((student) => ({
      studentName: safeSpreadsheetText(student.studentName),
      email: safeSpreadsheetText(student.email),
      registrationNumber: safeSpreadsheetText(student.registrationNumber || ""),
      department: safeSpreadsheetText(student.department),
      semester: student.semester,
      completedQuizzes: student.completedQuizzes,
      averageQuizScore: student.averageQuizScore,
      completedMocks: student.completedMocks,
      bestExamScore: student.bestExamScore,
      signInMode: student.passwordless ? "Email only" : "Password"
    })));
    studentSheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    studentSheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF243B68" } };
    studentSheet.views = [{ state: "frozen", ySplit: 1 }];
    studentSheet.autoFilter = { from: "A1", to: "J1" };
  }

  const fileContents = await workbook.xlsx.writeBuffer();
  return new Blob([fileContents], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

function StatusBadge({ status }: { status: string }) {
  return <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${status === "EXPIRED" ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>{status}</span>;
}

function safeSpreadsheetText(value: string) {
  return /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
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
