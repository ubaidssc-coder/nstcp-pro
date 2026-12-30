import { useEffect, useState } from "react";
import ExcelJS from "exceljs";
import { motion } from "framer-motion";
import {
  ArrowUpRight, Check, FileQuestion, GraduationCap, Layers3, LoaderCircle, Pencil, Plus, ShieldCheck,
  Trash2, Upload, Users, X
} from "lucide-react";
import { api } from "../api";
import { AppShell, PartnerLogos } from "../components/Shell";
import { AnimatedNumber, PageTransition } from "../components/ui";
import { confirmAction, showSuccessAlert } from "../feedback";

type AdminAction = "subject" | "topic" | "manage" | "import" | "students" | "review" | "blueprint" | "publish" | "manage-exams";
type Section = { id: string; name: string };
type Subject = {
  id: string;
  name: string;
  topics: Array<{ id: string; name: string; objective: string }>;
  publishedQuestionCount: number;
};
type Examination = {
  id: string;
  title: string;
  description: string;
  durationSeconds: number;
  published: boolean;
};
type ReviewQuestion = {
  id: string;
  statement: string;
  verificationStatus: "DRAFT" | "IN_REVIEW" | "VERIFIED";
  subject: { id: string; name: string };
  topic: { id: string; name: string } | null;
  options: Array<{ id: string; label: string; text: string; isCorrect: boolean }>;
};
type ManagedQuestion = {
  id: string;
  statement: string;
  explanation: string;
  learningObjective: string;
  sourceReference: string;
  topicId: string | null;
  topic: { id: string; name: string } | null;
  difficulty: string;
  cognitiveLevel: string;
  verificationStatus: string;
  options: Array<{ id: string; label: string; text: string; isCorrect: boolean }>;
};
type QuestionDraft = {
  statement: string;
  explanation: string;
  learningObjective: string;
  sourceReference: string;
  topicId: string;
  difficulty: string;
  cognitiveLevel: string;
  options: string[];
  correctOption: string;
};
type Catalog = { sections: Section[]; subjects: Subject[]; examinations: Examination[] };
type Analytics = {
  students: number;
  studentsByDepartment: Array<{ department: string; count: number }>;
  studentsBySemester: Array<{ semester: number | null; count: number }>;
  questions: number;
  subjects: number;
  quizzes: number;
  mocks: number;
  averageAccuracy: number;
};
type BlueprintRow = { subjectId: string; questionCount: string };
type BatchImportItem = { fileName: string; content: string; subjectId: string };
type StudentImportRow = {
  fullName: string;
  email: string;
  university?: string;
  degreeProgramme?: string;
  currentSemester?: number;
  graduationYear?: number;
  registrationNumber?: string;
};

const operationItems: Array<{ action: AdminAction; label: string }> = [
  { action: "subject", label: "Create subject" },
  { action: "topic", label: "Add topic" },
  { action: "manage", label: "Manage subject MCQs" },
  { action: "import", label: "Import MCQs" },
  { action: "students", label: "Import students" },
  { action: "review", label: "Review questions" },
  { action: "blueprint", label: "Configure blueprint" },
  { action: "publish", label: "Publish examination" },
  { action: "manage-exams", label: "Manage published exams" }
];

const actionDetails: Record<AdminAction, { title: string; description: string }> = {
  subject: { title: "Create a subject", description: "Add a subject to the active syllabus." },
  topic: { title: "Add a topic", description: "Organize practice content within a subject." },
  manage: { title: "Manage subject MCQs", description: "Create, edit, delete, or import questions for a subject." },
  import: { title: "Import MCQs", description: "Import questions as drafts so they can be reviewed before publication." },
  students: { title: "Import students", description: "Upload an Excel (.xlsx) file to create passwordless student accounts for email-only sign-in." },
  review: { title: "Review questions", description: "Verify question quality and publish approved questions to practice." },
  blueprint: { title: "Configure examination blueprint", description: "Choose the subjects and question counts for a timed mock examination." },
  publish: { title: "Publish examination", description: "Make a configured mock examination available to the platform." },
  "manage-exams": { title: "Manage published exams", description: "Review and delete published mock examinations so they are removed from student dashboards." }
};

export function AdminPage() {
  const [data, setData] = useState<Analytics | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [pageError, setPageError] = useState("");
  const [action, setAction] = useState<AdminAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");
  const [managerSubjectId, setManagerSubjectId] = useState("");
  const [managerQuestions, setManagerQuestions] = useState<ManagedQuestion[]>([]);
  const [managerLoading, setManagerLoading] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [questionDraft, setQuestionDraft] = useState<QuestionDraft>(emptyQuestionDraft);

  const [subjectName, setSubjectName] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [subjectOverview, setSubjectOverview] = useState("");
  const [topicSubjectId, setTopicSubjectId] = useState("");
  const [topicName, setTopicName] = useState("");
  const [topicObjective, setTopicObjective] = useState("");
  const [topicDescription, setTopicDescription] = useState("");
  const [importSubjectId, setImportSubjectId] = useState("");
  const [importTopicId, setImportTopicId] = useState("");
  const [importContent, setImportContent] = useState("");
  const [importFileName, setImportFileName] = useState("");
  const [importBatch, setImportBatch] = useState<BatchImportItem[]>([]);
  const [studentImportRows, setStudentImportRows] = useState<StudentImportRow[]>([]);
  const [studentImportFileName, setStudentImportFileName] = useState("");
  const [studentDepartment, setStudentDepartment] = useState("");
  const [studentSemester, setStudentSemester] = useState("");
  const [difficulty, setDifficulty] = useState("INTERMEDIATE");
  const [cognitiveLevel, setCognitiveLevel] = useState("UNDERSTANDING");
  const [reviewQuestions, setReviewQuestions] = useState<ReviewQuestion[]>([]);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewComment, setReviewComment] = useState("");
  const [examinationTitle, setExaminationTitle] = useState("");
  const [examinationDescription, setExaminationDescription] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("60");
  const [blueprintRows, setBlueprintRows] = useState<BlueprintRow[]>([{ subjectId: "", questionCount: "10" }]);
  const [examinationId, setExaminationId] = useState("");

  const loadData = async () => {
    setPageError("");
    try {
      const [analytics, content] = await Promise.all([api.get("/admin/analytics"), api.get("/admin/catalog")]);
      setData(analytics.data);
      setCatalog(content.data);
    } catch (error) {
      setPageError(getErrorMessage(error, "Unable to load administration data"));
    }
  };

  useEffect(() => { void loadData(); }, []);

  const loadManagedQuestions = async (subjectId: string) => {
    setManagerSubjectId(subjectId);
    setManagerQuestions([]);
    if (!subjectId) return;
    setManagerLoading(true);
    setModalError("");
    try {
      const { data: questions } = await api.get<ManagedQuestion[]>(`/admin/subjects/${subjectId}/questions`);
      setManagerQuestions(questions);
    } catch (error) {
      setModalError(getErrorMessage(error, "Unable to load subject questions"));
    } finally {
      setManagerLoading(false);
    }
  };

  const openAction = async (nextAction: AdminAction) => {
    setAction(nextAction);
    setModalError("");
    setReviewComment("");
    if (nextAction === "manage") {
      setEditingQuestionId(null);
      await loadManagedQuestions(catalog?.subjects[0]?.id || "");
    }
    if (nextAction === "import") {
      setImportSubjectId("");
      setImportTopicId("");
      setImportBatch([]);
    }
    if (nextAction === "students") {
      setStudentImportRows([]);
      setStudentImportFileName("");
      setStudentDepartment("");
      setStudentSemester("");
    }
    if (nextAction === "review") {
      setReviewLoading(true);
      try {
        const { data: questions } = await api.get<ReviewQuestion[]>("/admin/questions/review");
        setReviewQuestions(questions);
      } catch (error) {
        setModalError(getErrorMessage(error, "Unable to load questions for review"));
      } finally {
        setReviewLoading(false);
      }
    }
    if (nextAction === "blueprint") {
      const availableSubjects = catalog?.subjects.filter((subject) => subject.publishedQuestionCount > 0) || [];
      setBlueprintRows(
        availableSubjects.length
          ? availableSubjects.map((subject) => ({
              subjectId: subject.id,
              questionCount: String(Math.min(10, subject.publishedQuestionCount))
            }))
          : [{ subjectId: "", questionCount: "1" }]
      );
    }
    if (nextAction === "publish") {
      setExaminationId(catalog?.examinations.find((exam) => !exam.published)?.id || "");
    }
  };

  const finish = async (message: string) => {
    setAction(null);
    setModalError("");
    showSuccessAlert(message);
    await loadData();
  };

  const submitSubject = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!sectionId) return setModalError("Choose a syllabus section first.");
    setBusy(true);
    setModalError("");
    try {
      await api.post("/admin/subjects", { name: subjectName, slug: slugify(subjectName), overview: subjectOverview, sectionId });
      await finish("Subject created.");
    } catch (error) {
      setModalError(getErrorMessage(error, "Unable to create subject"));
    } finally { setBusy(false); }
  };

  const submitTopic = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setModalError("");
    try {
      await api.post("/admin/topics", { subjectId: topicSubjectId, name: topicName, objective: topicObjective, description: topicDescription });
      await finish("Topic added.");
    } catch (error) {
      setModalError(getErrorMessage(error, "Unable to add topic"));
    } finally { setBusy(false); }
  };

  const importQuestions = async (publish: boolean) => {
    if (busy) return;
    if (importBatch.length > 0) {
      if (importBatch.some((item) => !item.subjectId)) {
        setModalError("Select a subject for every uploaded file.");
        return;
      }
      setBusy(true);
      setModalError("");
      try {
        let totalImported = 0;
        for (const item of importBatch) {
          const { data: result } = await api.post("/admin/questions/import", {
            subjectId: item.subjectId,
            difficulty,
            cognitiveLevel,
            sourceReference: item.fileName,
            content: item.content,
            publish
          });
          totalImported += result.importedCount;
        }
        const outcome = publish ? "published" : "saved as drafts";
        await finish(`${totalImported} questions imported across ${importBatch.length} subjects and ${outcome}.`);
        setImportBatch([]);
        setImportContent("");
        setImportFileName("");
      } catch (error) {
        setModalError(getErrorMessage(error, "Unable to import questions"));
      } finally { setBusy(false); }
      return;
    }

    if (!importSubjectId) {
      setModalError("Choose a subject first.");
      return;
    }
    setBusy(true);
    setModalError("");
    try {
      const { data: result } = await api.post("/admin/questions/import", {
        subjectId: importSubjectId,
        topicId: importTopicId || undefined,
        difficulty,
        cognitiveLevel,
        sourceReference: importFileName,
        content: importContent,
        publish
      });
      const count = result.importedCount;
      const outcome = publish ? "published" : "saved as drafts";
      await finish(`${count} question${count === 1 ? "" : "s"} imported and ${outcome}.`);
      setImportContent("");
      setImportFileName("");
    } catch (error) {
      setModalError(getErrorMessage(error, "Unable to import questions"));
    } finally { setBusy(false); }
  };

  const submitImport = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void importQuestions(false);
  };

  const openQuestionEditor = (question?: ManagedQuestion) => {
    setModalError("");
    setEditingQuestionId(question?.id || "new");
    setQuestionDraft(question ? {
      statement: question.statement,
      explanation: question.explanation,
      learningObjective: question.learningObjective,
      sourceReference: question.sourceReference,
      topicId: question.topicId || "",
      difficulty: question.difficulty,
      cognitiveLevel: question.cognitiveLevel,
      options: ["A", "B", "C", "D"].map((label) => question.options.find((option) => option.label === label)?.text || ""),
      correctOption: question.options.find((option) => option.isCorrect)?.label || "A"
    } : emptyQuestionDraft());
  };

  const submitManagedQuestion = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!managerSubjectId) return setModalError("Choose a subject first.");
    setBusy(true);
    setModalError("");
    try {
      const payload = {
        subjectId: managerSubjectId,
        topicId: questionDraft.topicId || undefined,
        difficulty: questionDraft.difficulty,
        cognitiveLevel: questionDraft.cognitiveLevel,
        statement: questionDraft.statement,
        explanation: questionDraft.explanation,
        learningObjective: questionDraft.learningObjective,
        sourceReference: questionDraft.sourceReference,
        options: ["A", "B", "C", "D"].map((label, index) => ({
          label,
          text: questionDraft.options[index],
          isCorrect: questionDraft.correctOption === label
        }))
      };
      if (editingQuestionId && editingQuestionId !== "new") {
        await api.patch(`/admin/questions/${editingQuestionId}`, payload);
        showSuccessAlert("MCQ updated and returned to draft review.");
      } else {
        await api.post("/admin/questions", payload);
        showSuccessAlert("MCQ created as a draft.");
      }
      setEditingQuestionId(null);
      await loadManagedQuestions(managerSubjectId);
    } catch (error) {
      setModalError(getErrorMessage(error, "Unable to save MCQ"));
    } finally {
      setBusy(false);
    }
  };

  const deleteManagedQuestion = async (question: ManagedQuestion) => {
    const confirmed = await confirmAction(
      "Delete this MCQ?",
      "This action cannot be undone.",
      "Delete MCQ"
    );
    if (!confirmed) return;
    setBusy(true);
    setModalError("");
    try {
      await api.delete(`/admin/questions/${question.id}`);
      showSuccessAlert("MCQ deleted.");
      await loadManagedQuestions(managerSubjectId);
    } catch (error) {
      setModalError(getErrorMessage(error, "Unable to delete MCQ"));
    } finally {
      setBusy(false);
    }
  };

  const startSubjectImport = () => {
    setImportSubjectId(managerSubjectId);
    setImportTopicId("");
    setImportBatch([]);
    setImportContent("");
    setImportFileName("");
    setModalError("");
    setAction("import");
  };

  const submitBlueprint = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setModalError("");
    try {
      await api.post("/admin/examinations", {
        title: examinationTitle,
        description: examinationDescription,
        durationMinutes: Number(durationMinutes),
        subjects: blueprintRows.map((row) => ({ subjectId: row.subjectId, questionCount: Number(row.questionCount) }))
      });
      await finish("Examination blueprint saved as an unpublished draft.");
    } catch (error) {
      setModalError(getErrorMessage(error, "Unable to save examination blueprint"));
    } finally { setBusy(false); }
  };

  const reviewQuestion = async (question: ReviewQuestion, decision: "VERIFIED" | "REJECTED") => {
    setBusy(true);
    setModalError("");
    try {
      await api.post(`/admin/questions/${question.id}/review`, { decision, comments: reviewComment });
      setReviewQuestions((current) => decision === "REJECTED"
        ? current.filter((item) => item.id !== question.id)
        : current.map((item) => item.id === question.id ? { ...item, verificationStatus: decision } : item));
      setReviewComment("");
      showSuccessAlert(decision === "VERIFIED" ? "Question verified. Publish it when it is ready." : "Question rejected.");
    } catch (error) {
      setModalError(getErrorMessage(error, "Unable to update question review"));
    } finally { setBusy(false); }
  };

  const publishQuestion = async (question: ReviewQuestion) => {
    setBusy(true);
    setModalError("");
    try {
      await api.post(`/admin/questions/${question.id}/publish`);
      setReviewQuestions((current) => current.filter((item) => item.id !== question.id));
      showSuccessAlert("Question published and available for practice.");
    } catch (error) {
      setModalError(getErrorMessage(error, "Unable to publish question"));
    } finally { setBusy(false); }
  };

  const submitPublish = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setModalError("");
    try {
      await api.post(`/admin/examinations/${examinationId}/publish`);
      await finish("Examination published.");
    } catch (error) {
      setModalError(getErrorMessage(error, "Unable to publish examination"));
    } finally { setBusy(false); }
  };

  const readStudentsExcel = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setModalError("");
    try {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(await file.arrayBuffer());
      const sheet = workbook.worksheets[0];
      if (!sheet) {
        setModalError("The selected Excel workbook has no worksheets.");
        return;
      }
      const cellText = (row: ExcelJS.Row, col: number) => {
        if (col < 1) return "";
        const val = row.getCell(col).value;
        if (val && typeof val === "object" && "text" in val) return String(val.text || "").trim();
        return String(row.getCell(col).text || val || "").trim();
      };

      let headerRowNumber = -1;
      let headers: string[] = [];
      const bannerTexts: string[] = [file.name];
      const maxScanRow = Math.min(sheet.rowCount, 15);
      for (let r = 1; r <= maxScanRow; r++) {
        const row = sheet.getRow(r);
        const rowHeaders: string[] = [];
        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          const text = cellText(row, colNumber);
          rowHeaders[colNumber] = text.toLowerCase();
          if (text) bannerTexts.push(text);
        });
        if (rowHeaders.some((h) => h === "email" || h === "e-mail" || h.includes("email"))) {
          headerRowNumber = r;
          headers = rowHeaders;
          break;
        }
      }

      const findCol = (aliases: string[]) => headers.findIndex((h) => h && aliases.some((a) => h === a || h.includes(a)));
      const emailCol = findCol(["email", "e-mail"]);
      if (headerRowNumber < 1 || emailCol < 1) {
        setModalError("Excel file must include an 'Email' column in the header row.");
        return;
      }
      const nameCol = findCol(["full name", "fullname", "student name", "name"]);
      const universityCol = findCol(["university", "institute"]);
      const programmeCol = findCol(["degree programme", "degree program", "programme", "program", "department"]);
      const semesterCol = findCol(["current semester", "semester"]);
      const gradCol = findCol(["graduation year", "graduation", "batch"]);
      const regCol = findCol(["registration number", "reg. no", "reg no", "registration", "roll no", "roll number"]);

      const rows: StudentImportRow[] = [];
      for (let r = headerRowNumber + 1; r <= sheet.rowCount; r++) {
        const row = sheet.getRow(r);
        const email = cellText(row, emailCol).toLowerCase();
        if (!email || !email.includes("@")) continue;
        const rawName = cellText(row, nameCol);
        const fullName = rawName || email.split("@")[0];
        const semesterNum = Number(cellText(row, semesterCol));
        const gradNum = Number(cellText(row, gradCol));
        rows.push({
          email,
          fullName,
          university: cellText(row, universityCol) || undefined,
          degreeProgramme: cellText(row, programmeCol) || undefined,
          currentSemester: Number.isInteger(semesterNum) && semesterNum >= 1 && semesterNum <= 12 ? semesterNum : undefined,
          graduationYear: Number.isInteger(gradNum) && gradNum >= 2024 && gradNum <= 2040 ? gradNum : undefined,
          registrationNumber: cellText(row, regCol) || undefined
        });
      }
      if (!rows.length) {
        setModalError("No valid student email rows were found in the workbook.");
        return;
      }
      const contextText = bannerTexts.join(" ").toUpperCase();
      if (!studentDepartment) {
        if (contextText.includes("BSSE") || /\bSE[_\s-]/i.test(file.name)) setStudentDepartment("BS Software Engineering");
        else if (contextText.includes("BSCS")) setStudentDepartment("BS Computer Science");
        else if (contextText.includes("BSAI")) setStudentDepartment("BS Artificial Intelligence");
        else if (contextText.includes("BSCY") || contextText.includes("CYBER")) setStudentDepartment("BS Cyber Security");
      }
      if (!studentSemester) {
        const semMatch = /(?:^|[^0-9])([1-9]|1[0-2])(?:ST|ND|RD|TH)?\s*SEM/i.exec(contextText)
          || /[_\s-]([1-9]|1[0-2])(?:[_\s-]|$)/.exec(file.name);
        if (semMatch) setStudentSemester(semMatch[1]);
      }
      setStudentImportFileName(file.name);
      setStudentImportRows(rows);
      showSuccessAlert(`${rows.length} student${rows.length === 1 ? "" : "s"} ready to import.`);
    } catch {
      setModalError("Unable to read Excel file. Upload a valid .xlsx workbook.");
    }
  };

  const submitStudentImport = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!studentImportRows.length) return setModalError("Choose an Excel file with student records first.");
    setBusy(true);
    setModalError("");
    try {
      const selectedSemester = studentSemester ? Number(studentSemester) : undefined;
      const students = studentImportRows.map((student) => ({
        ...student,
        degreeProgramme: student.degreeProgramme || studentDepartment || undefined,
        currentSemester: student.currentSemester ?? selectedSemester
      }));
      const { data: result } = await api.post("/admin/students/import", { students });
      setStudentImportRows([]);
      setStudentImportFileName("");
      setStudentDepartment("");
      setStudentSemester("");
      await finish(`${result.importedCount} student${result.importedCount === 1 ? "" : "s"} imported for email-only login.`);
    } catch (error) {
      setModalError(getErrorMessage(error, "Unable to import students"));
    } finally { setBusy(false); }
  };

  const readImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    const oversized = files.find((file) => file.size > 900_000);
    if (oversized) {
      setModalError(`${oversized.name} exceeds 900 KB. Choose smaller text files.`);
      return;
    }
    try {
      if (files.length === 1) {
        const file = files[0];
        const content = await file.text();
        setImportBatch([]);
        setImportFileName(file.name);
        setImportContent(content);
        if (!importSubjectId) {
          const matchedId = matchSubjectForFileName(file.name, catalog?.subjects || []);
          if (matchedId) setImportSubjectId(matchedId);
        }
        setModalError("");
        showSuccessAlert(`${file.name} is ready to import.`);
      } else {
        const items = await Promise.all(
          files.map(async (file) => ({
            fileName: file.name,
            content: await file.text(),
            subjectId: matchSubjectForFileName(file.name, catalog?.subjects || [])
          }))
        );
        setImportBatch(items);
        setImportFileName(`${items.length} files selected`);
        setImportContent("");
        setModalError("");
        showSuccessAlert(`${items.length} files are ready to import.`);
      }
    } catch {
      setModalError("Unable to read one or more files. Choose UTF-8 text files.");
    }
  };

  const updateBlueprintRow = (index: number, patch: Partial<BlueprintRow>) => {
    setBlueprintRows((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row));
  };

  const addBlueprintRow = () => {
    const usedIds = new Set(blueprintRows.map((row) => row.subjectId));
    const next = catalog?.subjects.find((subject) => subject.publishedQuestionCount > 0 && !usedIds.has(subject.id));
    if (next) setBlueprintRows((rows) => [...rows, { subjectId: next.id, questionCount: String(Math.min(10, next.publishedQuestionCount)) }]);
  };

  const deletePublishedExam = async (exam: Examination) => {
    const confirmed = await confirmAction(
      `Delete "${exam.title}"?`,
      "This removes the published examination from student dashboards and deletes its attempt records.",
      "Delete exam"
    );
    if (!confirmed) return;
    setBusy(true);
    setModalError("");
    try {
      await api.delete(`/admin/examinations/${exam.id}`);
      showSuccessAlert("Published examination deleted.");
      await loadData();
    } catch (error) {
      setModalError(getErrorMessage(error, "Unable to delete published examination"));
    } finally {
      setBusy(false);
    }
  };

  const unpublishedExaminations = catalog?.examinations.filter((exam) => !exam.published) || [];
  const publishedExaminations = catalog?.examinations.filter((exam) => exam.published) || [];
  const dialogTitle = action ? actionDetails[action].title : "";
  const dialogDescription = action ? actionDetails[action].description : "";
  const maxDepartmentCount = Math.max(1, ...(data?.studentsByDepartment || []).map(({ count }) => count));
  const maxSemesterCount = Math.max(1, ...(data?.studentsBySemester || []).filter(({ semester }) => semester !== null).map(({ count }) => count));

  return (
    <AppShell>
      <div className="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#12223d] via-[#172b4d] to-indigo-950 px-6 py-7 text-white shadow-xl shadow-indigo-950/10 sm:px-8 sm:py-9">
        <div className="pointer-events-none absolute -right-12 -top-24 h-72 w-72 rounded-full bg-indigo-400/15 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div><p className="text-xs font-bold uppercase tracking-[.18em] text-indigo-200">Platform overview</p><h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Administration</h1><p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">A live view of student enrollment, learning activity, and content operations.</p></div>
          <span className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white/90 backdrop-blur"><ShieldCheck size={16} className="text-emerald-300" /> Admin workspace</span>
        </div>
        <div className="relative mt-5 border-t border-white/10 pt-4">
          <PartnerLogos inverse />
        </div>
      </div>
      {pageError && <div role="alert" className="mt-5 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">{pageError}</div>}
      {data && <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminMetric icon={<Users />} label="Registered students" value={data.students} />
        <AdminMetric icon={<FileQuestion />} label="Question bank" value={data.questions} />
        <AdminMetric icon={<Layers3 />} label="Subjects" value={data.subjects} />
        <AdminMetric icon={<GraduationCap />} label="Average accuracy" value={`${Math.round(data.averageAccuracy)}%`} />
      </div>}
      {data && <section aria-label="Student enrollment overview" className="mt-6 grid gap-5 xl:grid-cols-[1fr_1.2fr]">
        <div className="card overflow-hidden p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div><p className="text-xs font-bold uppercase tracking-[.14em] text-indigo-600">Enrollment mix</p><h2 className="mt-1 text-lg font-bold tracking-tight text-[#12223d]">Students by department</h2><p className="mt-1 text-sm text-slate-500">Registered students across the four departments</p></div>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Users size={19} /></span>
          </div>
          <div className="mt-5 space-y-4">
            {data.studentsByDepartment.map(({ department, count }) => <div key={department}>
              <div className="mb-1.5 flex items-center justify-between gap-3"><span className="text-sm font-medium text-slate-700">{department}</span><span className="text-sm font-bold tabular-nums text-[#12223d]">{count}</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all" style={{ width: `${(count / maxDepartmentCount) * 100}%` }} /></div>
            </div>)}
          </div>
          <p className="mt-4 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">Total registered students <strong className="ml-1 text-slate-800">{data.students}</strong>. “Other / not specified” captures unmatched department or missing profile data.</p>
        </div>
        <div className="card p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div><p className="text-xs font-bold uppercase tracking-[.14em] text-indigo-600">Semester snapshot</p><h2 className="mt-1 text-lg font-bold tracking-tight text-[#12223d]">Students by semester</h2><p className="mt-1 text-sm text-slate-500">Current enrollment across semesters 1–12</p></div>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><GraduationCap size={19} /></span>
          </div>
          <div role="img" aria-label="Bar chart showing registered students by current semester" className="mt-6 grid h-44 grid-cols-12 items-end gap-2 border-b border-slate-100 px-1">
            {data.studentsBySemester.filter(({ semester }) => semester !== null).map(({ semester, count }) => <div key={semester} title={`Semester ${semester}: ${count} students`} className="flex h-full flex-col items-center justify-end gap-2">
              <span className="h-3 text-[10px] font-semibold tabular-nums text-slate-500">{count}</span>
              <div className="w-full min-w-2 rounded-t-md bg-gradient-to-t from-indigo-600 to-violet-400 transition-all" style={{ height: `${count ? Math.max(8, (count / maxSemesterCount) * 88) : 3}px` }} />
              <span className="text-[10px] font-medium text-slate-400">{semester}</span>
            </div>)}
          </div>
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-500">Semester</span>
            {data.studentsBySemester.filter(({ semester }) => semester === null).map(({ count }) => <span key="unspecified" className="rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">{count} not specified</span>)}
          </div>
        </div>
      </section>}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="card p-5 sm:p-6">
          <div className="flex items-center justify-between"><div><h2 className="text-base font-bold text-[#12223d]">Content operations</h2><p className="mt-1 text-sm text-slate-500">Manage the materials that power preparation.</p></div><span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Layers3 size={19} /></span></div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {operationItems.map(({ action: nextAction, label }) => <button key={nextAction} type="button" onClick={() => void openAction(nextAction)} className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white px-4 py-3.5 text-left text-sm font-semibold text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50/50 hover:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2">{label}<ArrowUpRight size={15} className="text-slate-400" /></button>)}
          </div>
        </div>
        <div className="card p-5 sm:p-6">
          <div className="flex items-center justify-between"><div><h2 className="text-base font-bold text-[#12223d]">Platform status</h2><p className="mt-1 text-sm text-slate-500">Current platform activity and configuration.</p></div><span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><ShieldCheck size={19} /></span></div>
          <div className="mt-5 space-y-3">
            <StatusRow label="Practice quizzes" value={data?.quizzes ?? 0} />
            <StatusRow label="Mock examinations" value={data?.mocks ?? 0} />
            <StatusRow label="Question review" value="Independent verification required" />
            <StatusRow label="Database" value="PostgreSQL" />
          </div>
        </div>
      </div>

      {action && <Dialog title={dialogTitle} description={dialogDescription} onClose={() => !busy && setAction(null)}>
        {modalError && <div role="alert" className="mb-4 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{modalError}</div>}
        {action === "subject" && <form onSubmit={submitSubject} className="space-y-4">
          <FormField id="subject-name" label="Subject name"><input id="subject-name" className="input" value={subjectName} onChange={(event) => setSubjectName(event.target.value)} minLength={2} maxLength={100} required autoFocus /></FormField>
          <FormField id="subject-section" label="Syllabus section"><select id="subject-section" className="input" value={sectionId} onChange={(event) => setSectionId(event.target.value)} required><option value="">Select a section</option>{catalog?.sections.map((section) => <option key={section.id} value={section.id}>{section.name}</option>)}</select>{!catalog?.sections.length && <FieldHint>No sections were found in the active syllabus.</FieldHint>}</FormField>
          <FormField id="subject-overview" label="Overview (optional)"><textarea id="subject-overview" className="input min-h-24 resize-y" value={subjectOverview} onChange={(event) => setSubjectOverview(event.target.value)} maxLength={500} placeholder="What will students learn in this subject?" /></FormField>
          <DialogActions busy={busy} submitLabel="Create subject" disabled={!catalog?.sections.length} onCancel={() => setAction(null)} />
        </form>}

        {action === "topic" && <form onSubmit={submitTopic} className="space-y-4">
          <FormField id="topic-subject" label="Subject"><select id="topic-subject" className="input" value={topicSubjectId} onChange={(event) => setTopicSubjectId(event.target.value)} required><option value="">Select a subject</option>{catalog?.subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></FormField>
          <FormField id="topic-name" label="Topic name"><input id="topic-name" className="input" value={topicName} onChange={(event) => setTopicName(event.target.value)} minLength={2} maxLength={100} required autoFocus /></FormField>
          <FormField id="topic-objective" label="Learning objective (optional)"><textarea id="topic-objective" className="input min-h-20 resize-y" value={topicObjective} onChange={(event) => setTopicObjective(event.target.value)} maxLength={500} placeholder="What should learners understand or be able to do?" /></FormField>
          <FormField id="topic-description" label="Description (optional)"><textarea id="topic-description" className="input min-h-20 resize-y" value={topicDescription} onChange={(event) => setTopicDescription(event.target.value)} maxLength={500} /></FormField>
          <DialogActions busy={busy} submitLabel="Add topic" disabled={!catalog?.subjects.length} onCancel={() => setAction(null)} />
        </form>}

        {action === "manage" && <div className="space-y-4">
          <FormField id="manage-subject" label="Subject"><select id="manage-subject" className="input" value={managerSubjectId} onChange={(event) => { setEditingQuestionId(null); void loadManagedQuestions(event.target.value); }} required><option value="">Select a subject</option>{catalog?.subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></FormField>
          {editingQuestionId ? <form onSubmit={submitManagedQuestion} className="space-y-4">
            <div className="flex items-center justify-between"><h3 className="font-semibold text-[#12223d]">{editingQuestionId === "new" ? "Create an MCQ" : "Edit MCQ"}</h3><button type="button" onClick={() => setEditingQuestionId(null)} className="text-sm font-medium text-slate-500 hover:text-slate-800">Cancel</button></div>
            <FormField id="mcq-statement" label="Question"><textarea id="mcq-statement" className="input min-h-20 resize-y" value={questionDraft.statement} onChange={(event) => setQuestionDraft((draft) => ({ ...draft, statement: event.target.value }))} minLength={10} required autoFocus /></FormField>
            <FormField id="mcq-topic" label="Topic (optional)"><select id="mcq-topic" className="input" value={questionDraft.topicId} onChange={(event) => setQuestionDraft((draft) => ({ ...draft, topicId: event.target.value }))}><option value="">No specific topic</option>{catalog?.subjects.find((subject) => subject.id === managerSubjectId)?.topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField id="mcq-difficulty" label="Difficulty"><select id="mcq-difficulty" className="input" value={questionDraft.difficulty} onChange={(event) => setQuestionDraft((draft) => ({ ...draft, difficulty: event.target.value }))}><option value="INTERMEDIATE">Intermediate</option><option value="ADVANCED">Advanced</option><option value="EXPERT">Expert</option></select></FormField>
              <FormField id="mcq-cognitive-level" label="Cognitive level"><select id="mcq-cognitive-level" className="input" value={questionDraft.cognitiveLevel} onChange={(event) => setQuestionDraft((draft) => ({ ...draft, cognitiveLevel: event.target.value }))}><option value="UNDERSTANDING">Understanding</option><option value="APPLICATION">Application</option><option value="ANALYSIS">Analysis</option></select></FormField>
            </div>
            <fieldset className="space-y-2"><legend className="mb-2 text-sm font-medium text-slate-700">Answer options (select the correct answer)</legend>{["A", "B", "C", "D"].map((label, index) => <div key={label} className="flex items-center gap-2"><label className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-slate-600"><input type="radio" name="correct-option" value={label} checked={questionDraft.correctOption === label} onChange={() => setQuestionDraft((draft) => ({ ...draft, correctOption: label }))} aria-label={`Mark option ${label} correct`} />{label}</label><input className="input !px-3 !py-2.5" value={questionDraft.options[index]} onChange={(event) => setQuestionDraft((draft) => ({ ...draft, options: draft.options.map((option, optionIndex) => optionIndex === index ? event.target.value : option) }))} aria-label={`Option ${label}`} required /></div>)}</fieldset>
            <FormField id="mcq-explanation" label="Explanation"><textarea id="mcq-explanation" className="input min-h-20 resize-y" value={questionDraft.explanation} onChange={(event) => setQuestionDraft((draft) => ({ ...draft, explanation: event.target.value }))} minLength={10} required /></FormField>
            <FormField id="mcq-objective" label="Learning objective"><input id="mcq-objective" className="input" value={questionDraft.learningObjective} onChange={(event) => setQuestionDraft((draft) => ({ ...draft, learningObjective: event.target.value }))} minLength={3} required /></FormField>
            <FormField id="mcq-source" label="Source reference (optional)"><input id="mcq-source" className="input" value={questionDraft.sourceReference} onChange={(event) => setQuestionDraft((draft) => ({ ...draft, sourceReference: event.target.value }))} maxLength={200} /></FormField>
            {editingQuestionId !== "new" && <FieldHint>Saving changes returns this question to draft review.</FieldHint>}
            <DialogActions busy={busy} submitLabel={editingQuestionId === "new" ? "Create MCQ" : "Save changes"} disabled={!managerSubjectId} onCancel={() => setEditingQuestionId(null)} />
          </form> : <>
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-slate-500">{managerQuestions.length} MCQs{managerQuestions.length === 500 ? " (showing latest 500)" : ""}</p><div className="flex gap-2"><button type="button" disabled={!managerSubjectId || busy} onClick={startSubjectImport} className="button-secondary !rounded-lg !px-3 !py-2 text-xs"><Upload size={14} /> Import</button><button type="button" disabled={!managerSubjectId || busy} onClick={() => openQuestionEditor()} className="button-primary !rounded-lg !px-3 !py-2 text-xs"><Plus size={14} /> Create MCQ</button></div></div>
            {managerLoading ? <LoadingState text="Loading subject MCQs..." /> : managerQuestions.length ? <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1">{managerQuestions.map((question) => <article key={question.id} className="rounded-xl border border-slate-200 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2"><div className="flex flex-wrap items-center gap-2"><span className="text-xs font-semibold text-indigo-700">{question.topic?.name || "General"}</span><StatusBadge status={question.verificationStatus} /></div><div className="flex gap-1"><button type="button" disabled={busy} onClick={() => openQuestionEditor(question)} aria-label="Edit MCQ" className="rounded-lg p-2 text-slate-500 hover:bg-indigo-50 hover:text-indigo-700"><Pencil size={15} /></button><button type="button" disabled={busy} onClick={() => void deleteManagedQuestion(question)} aria-label="Delete MCQ" className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-700"><Trash2 size={15} /></button></div></div>
              <p className="mt-2 text-sm font-semibold leading-6 text-slate-800">{question.statement}</p><ul className="mt-2 grid gap-1 sm:grid-cols-2">{question.options.map((option) => <li key={option.id} className={`rounded-lg px-3 py-2 text-xs ${option.isCorrect ? "bg-emerald-50 font-semibold text-emerald-800" : "bg-slate-50 text-slate-600"}`}><span className="mr-2 font-bold">{option.label}.</span>{option.text}</li>)}</ul>
            </article>)}</div> : <EmptyState text="No MCQs for this subject yet. Create one or import a question file." />}
          </>}
          {!editingQuestionId && <div className="flex justify-end"><button type="button" onClick={() => setAction(null)} className="button-secondary">Close</button></div>}
        </div>}

        {action === "import" && <form onSubmit={submitImport} className="space-y-4">
          {importBatch.length === 0 && <>
            <FormField id="import-subject" label="Subject"><select id="import-subject" className="input" value={importSubjectId} onChange={(event) => { setImportSubjectId(event.target.value); setImportTopicId(""); }} required><option value="">Select a subject</option>{catalog?.subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></FormField>
            {catalog?.subjects.find((subject) => subject.id === importSubjectId)?.topics.length ? <FormField id="import-topic" label="Topic (optional)"><select id="import-topic" className="input" value={importTopicId} onChange={(event) => setImportTopicId(event.target.value)}><option value="">No specific topic</option>{catalog.subjects.find((subject) => subject.id === importSubjectId)?.topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></FormField> : null}
          </>}
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="import-difficulty" label="Difficulty"><select id="import-difficulty" className="input" value={difficulty} onChange={(event) => setDifficulty(event.target.value)}><option value="INTERMEDIATE">Intermediate</option><option value="ADVANCED">Advanced</option><option value="EXPERT">Expert</option></select></FormField>
            <FormField id="import-cognitive-level" label="Cognitive level"><select id="import-cognitive-level" className="input" value={cognitiveLevel} onChange={(event) => setCognitiveLevel(event.target.value)}><option value="UNDERSTANDING">Understanding</option><option value="APPLICATION">Application</option><option value="ANALYSIS">Analysis</option></select></FormField>
          </div>
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50/50"><Upload size={17} className="text-indigo-600" />{importFileName || "Choose one or more .txt files"}<input type="file" accept=".txt,text/plain" multiple className="sr-only" onChange={(event) => void readImportFile(event)} /></label>
          {importBatch.length > 0 ? <div className="max-h-60 space-y-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>{importBatch.length} subject files queued</span>
              <button type="button" onClick={() => { setImportBatch([]); setImportFileName(""); }} className="text-indigo-600 hover:text-indigo-800">Clear files</button>
            </div>
            {importBatch.map((item, index) => <div key={item.fileName} className="grid items-center gap-2 rounded-lg bg-white p-2.5 sm:grid-cols-[1fr_1.1fr]">
              <span className="truncate text-xs font-medium text-slate-700" title={item.fileName}>{item.fileName}</span>
              <select className="input !px-3 !py-2 text-xs" value={item.subjectId} onChange={(event) => setImportBatch((current) => current.map((entry, idx) => idx === index ? { ...entry, subjectId: event.target.value } : entry))} aria-label={`Subject for ${item.fileName}`}>
                <option value="">Select a subject</option>
                {catalog?.subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
              </select>
            </div>)}
          </div> : <FormField id="import-content" label="Question file content"><textarea id="import-content" className="input min-h-40 resize-y font-mono text-xs leading-5" value={importContent} onChange={(event) => setImportContent(event.target.value)} required placeholder={"Q1. Which option is correct?\nA) Option one\nB) Option two @\nC) Option three\nD) Option four\nExplanation: Optional explanation."} /></FormField>}
          <FieldHint>Use one Qn. question followed by options A)–D); mark the correct option with @. Select multiple .txt files to import across subjects at once.</FieldHint>
          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
            <button type="button" disabled={busy} onClick={() => setAction(null)} className="button-secondary !rounded-lg !px-4 !py-2.5">Cancel</button>
            <button type="submit" disabled={busy || !catalog?.subjects.length || (!importContent.trim() && importBatch.length === 0)} className="button-secondary !rounded-lg !px-4 !py-2.5 disabled:cursor-not-allowed disabled:opacity-60">{busy && <LoaderCircle size={15} className="animate-spin" />}Import as drafts</button>
            <button type="button" disabled={busy || !catalog?.subjects.length || (!importContent.trim() && importBatch.length === 0)} onClick={() => void importQuestions(true)} className="button-primary !rounded-lg !px-4 !py-2.5 disabled:cursor-not-allowed disabled:opacity-60">{busy && <LoaderCircle size={15} className="animate-spin" />}Publish MCQs</button>
          </div>
        </form>}

        {action === "students" && <form onSubmit={submitStudentImport} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="student-import-department" label="Department">
              <select id="student-import-department" className="input" value={studentDepartment} onChange={(event) => setStudentDepartment(event.target.value)}>
                <option value="">Select department (optional)</option>
                <option value="BS Software Engineering">BS Software Engineering</option>
                <option value="BS Computer Science">BS Computer Science</option>
                <option value="BS Artificial Intelligence">BS Artificial Intelligence</option>
                <option value="BS Cyber Security">BS Cyber Security</option>
              </select>
            </FormField>
            <FormField id="student-import-semester" label="Semester">
              <select id="student-import-semester" className="input" value={studentSemester} onChange={(event) => setStudentSemester(event.target.value)}>
                <option value="">Select semester (optional)</option>
                {Array.from({ length: 12 }, (_, index) => index + 1).map((sem) => (
                  <option key={sem} value={String(sem)}>Semester {sem}</option>
                ))}
              </select>
            </FormField>
          </div>
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50/50">
            <Upload size={17} className="text-indigo-600" />
            {studentImportFileName || "Choose an Excel (.xlsx) file"}
            <input type="file" accept=".xlsx" className="sr-only" onChange={(event) => void readStudentsExcel(event)} />
          </label>
          <FieldHint>Supports sheets with banner rows (e.g. Reg. No., Student Name, Email). Selected Department and Semester apply to imported students.</FieldHint>
          {studentImportRows.length > 0 && <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
            <p className="mb-2 font-semibold text-slate-700">{studentImportRows.length} students parsed</p>
            <ul className="space-y-1 text-slate-600">
              {studentImportRows.slice(0, 8).map((student) => (
                <li key={student.email} className="flex justify-between gap-2 rounded bg-white px-2.5 py-1.5">
                  <span className="truncate font-medium text-slate-800">{student.fullName}{student.registrationNumber ? ` (${student.registrationNumber})` : ""}</span>
                  <span className="truncate text-slate-500">{student.email}</span>
                </li>
              ))}
              {studentImportRows.length > 8 && <li className="pt-1 text-center text-slate-400">+{studentImportRows.length - 8} more</li>}
            </ul>
          </div>}
          <DialogActions busy={busy} submitLabel="Import students" disabled={studentImportRows.length === 0} onCancel={() => setAction(null)} />
        </form>}

        {action === "review" && <div>
          <FormField id="review-comment" label="Reviewer comment (optional)"><textarea id="review-comment" className="input min-h-20 resize-y" value={reviewComment} onChange={(event) => setReviewComment(event.target.value)} maxLength={1000} placeholder="Add feedback before verifying or rejecting a question." /></FormField>
          {reviewLoading ? <LoadingState text="Loading questions for review..." /> : reviewQuestions.length ? <div className="mt-4 max-h-[55vh] space-y-3 overflow-y-auto pr-1">{reviewQuestions.map((question) => <div key={question.id} className="rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold text-indigo-700">{question.subject.name}{question.topic ? ` · ${question.topic.name}` : ""}</p><StatusBadge status={question.verificationStatus} /></div>
            <p className="mt-2 text-sm font-semibold leading-6 text-slate-800">{question.statement}</p>
            <ul className="mt-3 space-y-1.5">{question.options.map((option) => <li key={option.id} className={`rounded-lg px-3 py-2 text-xs ${option.isCorrect ? "bg-emerald-50 font-semibold text-emerald-800" : "bg-slate-50 text-slate-600"}`}><span className="mr-2 font-bold">{option.label}.</span>{option.text}{option.isCorrect && <Check size={14} className="ml-2 inline" />}</li>)}</ul>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              {question.verificationStatus === "VERIFIED" ? <button type="button" disabled={busy} onClick={() => void publishQuestion(question)} className="button-primary !rounded-lg !px-3 !py-2 text-xs">{busy ? "Working..." : "Publish question"}</button> : <>
                <button type="button" disabled={busy} onClick={() => void reviewQuestion(question, "REJECTED")} className="button-secondary !rounded-lg !px-3 !py-2 text-xs">Reject</button>
                <button type="button" disabled={busy} onClick={() => void reviewQuestion(question, "VERIFIED")} className="button-primary !rounded-lg !px-3 !py-2 text-xs">{busy ? "Working..." : "Verify"}</button>
              </>}
            </div>
          </div>)}</div> : <EmptyState text="There are no questions waiting for review." />}
          <div className="mt-5 flex justify-end"><button type="button" onClick={() => setAction(null)} className="button-secondary">Close</button></div>
        </div>}

        {action === "blueprint" && <form onSubmit={submitBlueprint} className="space-y-4">
          <FormField id="exam-title" label="Examination title"><input id="exam-title" className="input" value={examinationTitle} onChange={(event) => setExaminationTitle(event.target.value)} minLength={3} maxLength={120} required autoFocus /></FormField>
          <FormField id="exam-description" label="Description (optional)"><textarea id="exam-description" className="input min-h-20 resize-y" value={examinationDescription} onChange={(event) => setExaminationDescription(event.target.value)} maxLength={1000} /></FormField>
          <FormField id="exam-duration" label="Duration (minutes)"><input id="exam-duration" className="input" type="number" min={1} max={300} value={durationMinutes} onChange={(event) => setDurationMinutes(event.target.value)} required /></FormField>
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Subject allocation{" "}
                <span className="ml-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                  {blueprintRows.reduce((sum, row) => sum + (Number(row.questionCount) || 0), 0)} total MCQs
                </span>
              </p>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={!catalog?.subjects.some((subject) => subject.publishedQuestionCount > 0)}
                  onClick={() => {
                    const availableSubjects = catalog?.subjects.filter((subject) => subject.publishedQuestionCount > 0) || [];
                    if (availableSubjects.length) {
                      setBlueprintRows(
                        availableSubjects.map((subject) => ({
                          subjectId: subject.id,
                          questionCount: String(Math.min(10, subject.publishedQuestionCount))
                        }))
                      );
                    }
                  }}
                  className="text-xs font-semibold text-slate-600 hover:text-indigo-700 disabled:text-slate-400 dark:text-slate-300 dark:hover:text-indigo-300"
                >
                  Select all subjects
                </button>
                <button type="button" disabled={!catalog?.subjects.some((subject) => subject.publishedQuestionCount > 0) || blueprintRows.length >= 30} onClick={addBlueprintRow} className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 disabled:text-slate-400 dark:text-indigo-400"><Plus size={14} /> Add subject</button>
              </div>
            </div>
            <div className="max-h-56 space-y-2 overflow-y-auto pr-1">{blueprintRows.map((row, index) => <div key={index} className="grid grid-cols-[1fr_6rem_2rem] items-center gap-2">
              <select className="input !px-3 !py-2.5 text-xs" value={row.subjectId} onChange={(event) => updateBlueprintRow(index, { subjectId: event.target.value })} required><option value="">Choose subject</option>{catalog?.subjects.filter((subject) => subject.publishedQuestionCount > 0 && (!blueprintRows.some((item, rowIndex) => rowIndex !== index && item.subjectId === subject.id) || subject.id === row.subjectId)).map((subject) => <option key={subject.id} value={subject.id}>{subject.name} ({subject.publishedQuestionCount} available)</option>)}</select>
              <input className="input !px-3 !py-2.5 text-xs" type="number" min={1} max={catalog?.subjects.find((subject) => subject.id === row.subjectId)?.publishedQuestionCount || 100} value={row.questionCount} onChange={(event) => updateBlueprintRow(index, { questionCount: event.target.value })} aria-label={`Question count for subject ${index + 1}`} required />
              <button type="button" disabled={blueprintRows.length === 1} onClick={() => setBlueprintRows((rows) => rows.filter((_, rowIndex) => rowIndex !== index))} aria-label={`Remove subject ${index + 1}`} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"><X size={16} /></button>
            </div>)}</div>
            <FieldHint>Each student receives a randomized set of MCQs from the selected subjects and counts when starting the examination.</FieldHint>
            {!catalog?.subjects.some((subject) => subject.publishedQuestionCount > 0) && <FieldHint>No subjects have published questions yet. Verify and publish questions before configuring an examination.</FieldHint>}
          </div>
          <DialogActions busy={busy} submitLabel="Save blueprint" disabled={!catalog?.subjects.some((subject) => subject.publishedQuestionCount > 0)} onCancel={() => setAction(null)} />
        </form>}

        {action === "publish" && <form onSubmit={submitPublish} className="space-y-4">
          {unpublishedExaminations.length ? <>
            <FormField id="draft-examination" label="Draft examination"><select id="draft-examination" className="input" value={examinationId} onChange={(event) => setExaminationId(event.target.value)} required><option value="">Select an examination</option>{unpublishedExaminations.map((exam) => <option key={exam.id} value={exam.id}>{exam.title} · {Math.round(exam.durationSeconds / 60)} min</option>)}</select></FormField>
            {examinationId && <p className="rounded-xl bg-indigo-50 px-4 py-3 text-sm leading-6 text-indigo-800">{unpublishedExaminations.find((exam) => exam.id === examinationId)?.description || "Publishing makes this mock examination active for the platform."}</p>}
            <FieldHint>Publishing is blocked if the blueprint no longer has enough published questions.</FieldHint>
            <DialogActions busy={busy} submitLabel="Publish examination" disabled={!examinationId} onCancel={() => setAction(null)} />
          </> : <><EmptyState text="There are no saved examination blueprints ready to publish." /><div className="flex justify-end"><button type="button" onClick={() => setAction(null)} className="button-secondary">Close</button></div></>}
        </form>}

        {action === "manage-exams" && <div className="space-y-4">
          {publishedExaminations.length ? (
            <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1">
              {publishedExaminations.map((exam) => (
                <article key={exam.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold text-[#12223d] dark:text-white">{exam.title}</h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {Math.round(exam.durationSeconds / 60)} min{exam.description ? ` · ${exam.description}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void deletePublishedExam(exam)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-50 dark:bg-red-500/15 dark:text-red-300"
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState text="No mock examinations are currently published." />
          )}
          <div className="flex justify-end">
            <button type="button" onClick={() => setAction(null)} className="button-secondary">Close</button>
          </div>
        </div>}
      </Dialog>}
    </AppShell>
  );
}

function AdminMetric({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return <div className="card-interactive p-5"><div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">{icon}</div><p className="mt-5 text-2xl font-bold tracking-tight text-[#12223d] dark:text-white">{typeof value === "number" ? <AnimatedNumber value={value} /> : value}</p><p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p></div>;
}

function StatusRow({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/60"><span className="text-sm text-slate-600 dark:text-slate-300">{label}</span><strong className="text-right text-sm text-[#12223d] dark:text-white">{value}</strong></div>;
}

function Dialog({ title, description, onClose, children }: { title: string; description: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return <div role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }} className="fixed inset-0 z-50 overflow-y-auto overscroll-y-contain bg-[#060a17]/65 p-4 backdrop-blur-sm [-webkit-overflow-scrolling:touch] sm:p-6">
    <motion.section initial={{ opacity: 0, scale: 0.97, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ duration: 0.18 }} role="dialog" aria-modal="true" aria-labelledby="admin-dialog-title" className="mx-auto my-2 w-full max-w-2xl rounded-2xl border border-slate-100 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#0d1428] sm:my-4 sm:p-7">
      <div className="mb-5 flex items-start justify-between gap-4"><div><h2 id="admin-dialog-title" className="text-xl font-bold tracking-tight text-[#12223d] dark:text-white">{title}</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{description}</p></div><button type="button" onClick={onClose} aria-label="Close dialog" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"><X size={18} /></button></div>
      {children}
    </motion.section>
  </div>;
}

function FormField({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return <div><label htmlFor={id} className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-300">{label}</label>{children}</div>;
}

function FieldHint({ children }: { children: React.ReactNode }) {
  return <p className="mt-1.5 text-xs leading-5 text-slate-500 dark:text-slate-400">{children}</p>;
}

function DialogActions({ busy, submitLabel, disabled = false, onCancel }: { busy: boolean; submitLabel: string; disabled?: boolean; onCancel: () => void }) {
  return <div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" disabled={busy} onClick={onCancel} className="button-secondary !rounded-lg !px-4 !py-2.5">Cancel</button><button type="submit" disabled={busy || disabled} className="button-primary !rounded-lg !px-4 !py-2.5 disabled:cursor-not-allowed disabled:opacity-60">{busy && <LoaderCircle size={15} className="animate-spin" />}{busy ? "Saving..." : submitLabel}</button></div>;
}

function StatusBadge({ status }: { status: string }) {
  const styles = status === "VERIFIED" || status === "PUBLISHED" ? "bg-emerald-50 text-emerald-700" : status === "IN_REVIEW" ? "bg-amber-50 text-amber-700" : status === "REJECTED" ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-600";
  return <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${styles}`}>{status.replace("_", " ")}</span>;
}

function LoadingState({ text }: { text: string }) {
  return <div className="grid min-h-32 place-items-center text-sm text-slate-500"><span className="inline-flex items-center gap-2"><LoaderCircle size={16} className="animate-spin" />{text}</span></div>;
}

function EmptyState({ text }: { text: string }) {
  return <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-5 py-8 text-center text-sm text-slate-500">{text}</div>;
}

function slugify(value: string) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

function matchSubjectForFileName(fileName: string, subjects: Subject[]): string {
  const normalized = fileName
    .replace(/\.txt$/i, "")
    .replace(/_?\d*_?mcqs$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\bai\b/gi, "artificial intelligence")
    .trim()
    .toLowerCase();
  if (!normalized) return "";
  const exact = subjects.find((subject) => subject.name.toLowerCase() === normalized);
  if (exact) return exact.id;
  const partial = subjects.find((subject) => {
    const name = subject.name.toLowerCase();
    return name.includes(normalized) || normalized.includes(name);
  });
  return partial?.id || "";
}

function emptyQuestionDraft(): QuestionDraft {
  return {
    statement: "",
    explanation: "",
    learningObjective: "",
    sourceReference: "",
    topicId: "",
    difficulty: "INTERMEDIATE",
    cognitiveLevel: "UNDERSTANDING",
    options: ["", "", "", ""],
    correctOption: "A"
  };
}

function getErrorMessage(error: unknown, fallback: string) {
  if (typeof error === "object" && error !== null && "response" in error) {
    const response = error.response;
    if (typeof response === "object" && response !== null && "data" in response) {
      const responseData = response.data;
      if (typeof responseData === "object" && responseData !== null && "error" in responseData && typeof responseData.error === "string") {
        return responseData.error;
      }
    }
  }
  return fallback;
}
