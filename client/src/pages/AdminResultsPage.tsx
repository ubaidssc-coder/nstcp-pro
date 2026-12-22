import { useEffect, useState } from "react";
import { ArrowLeft, Download, FileSpreadsheet, LoaderCircle } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { AppShell } from "../components/Shell";
import { showSuccessAlert } from "../feedback";

type ExaminationResult = {
  id: string;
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

export function AdminResultsPage() {
  const [results, setResults] = useState<ExaminationResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.get<ExaminationResult[]>("/admin/examination-results")
      .then(({ data }) => { if (active) setResults(data); })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError, "Unable to load examination results")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const exportWorkbook = async () => {
    setExporting(true);
    setError("");
    try {
      const blob = await buildExaminationWorkbook(results);
      const url = URL.createObjectURL(blob);
      const download = document.createElement("a");
      download.href = url;
      download.download = `student-examination-performance-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(download);
      download.click();
      download.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      showSuccessAlert("Examination results exported.");
    } catch (exportError) {
      setError(getErrorMessage(exportError, "Unable to export examination results"));
    } finally {
      setExporting(false);
    }
  };

  return <AppShell>
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><Link to="/admin" className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-indigo-700 hover:text-indigo-900"><ArrowLeft size={15} /> Administration</Link><p className="text-xs font-bold uppercase tracking-[.16em] text-indigo-600">Assessment results</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-[#12223d] sm:text-4xl">Student examination performance</h1><p className="mt-2 text-sm text-slate-500">Results from submitted and timed-out mock examination attempts.</p></div>
      <button type="button" disabled={!results.length || loading || exporting} onClick={() => void exportWorkbook()} className="button-primary !rounded-lg !px-4 !py-2.5 disabled:cursor-not-allowed disabled:opacity-50"><Download size={16} />{exporting ? "Preparing Excel file..." : "Export Excel"}</button>
    </div>
    {error && <div role="alert" className="mt-5 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
    <section className="card mt-6 p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3"><div><h2 className="text-base font-bold text-[#12223d]">All student results</h2><p className="mt-1 text-sm text-slate-500">{results.length} examination attempts</p></div><FileSpreadsheet className="text-emerald-600" size={20} /></div>
      {loading ? <div className="grid min-h-40 place-items-center text-sm text-slate-500"><span className="inline-flex items-center gap-2"><LoaderCircle size={16} className="animate-spin" />Loading examination results...</span></div> : results.length ? <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[1100px] border-collapse text-left text-xs">
          <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr>
            <th className="px-3 py-3 font-semibold">Student</th><th className="px-3 py-3 font-semibold">Email</th><th className="px-3 py-3 font-semibold">Registration no.</th><th className="px-3 py-3 font-semibold">Department / programme</th><th className="px-3 py-3 font-semibold">University</th><th className="px-3 py-3 font-semibold">Semester</th><th className="px-3 py-3 font-semibold">Examination</th><th className="px-3 py-3 font-semibold">Score</th><th className="px-3 py-3 font-semibold">Status</th><th className="px-3 py-3 font-semibold">Submitted</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-100">{results.map((result) => <tr key={result.id} className="text-slate-600 hover:bg-slate-50/70">
            <td className="whitespace-nowrap px-3 py-3 font-semibold text-[#12223d]">{result.studentName}</td><td className="whitespace-nowrap px-3 py-3">{result.email}</td><td className="whitespace-nowrap px-3 py-3">{result.registrationNumber || "—"}</td><td className="px-3 py-3">{result.department || "—"}</td><td className="px-3 py-3">{result.university || "—"}</td><td className="whitespace-nowrap px-3 py-3">{result.semester ? `Semester ${result.semester}` : "—"}</td><td className="px-3 py-3 font-medium text-slate-700">{result.examination}</td><td className="whitespace-nowrap px-3 py-3 font-semibold text-[#12223d]">{result.score === null ? "—" : `${result.score.toFixed(1)}%`}</td><td className="whitespace-nowrap px-3 py-3"><StatusBadge status={result.status} /></td><td className="whitespace-nowrap px-3 py-3">{result.submittedAt ? new Date(result.submittedAt).toLocaleString() : "—"}</td>
          </tr>)}</tbody>
        </table>
      </div> : <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-5 py-8 text-center text-sm text-slate-500">No student examination results have been submitted yet.</div>}
    </section>
  </AppShell>;
}

export async function buildExaminationWorkbook(results: ExaminationResult[]) {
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
