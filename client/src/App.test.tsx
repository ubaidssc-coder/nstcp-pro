import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import App from "./App";
import { api } from "./api";
import { confirmAssessmentStart } from "./assessmentGuard";
import { showSuccessAlert } from "./feedback";
import { buildExaminationWorkbook } from "./pages/AdminResultsPage";

vi.mock("./feedback", () => ({ showSuccessAlert: vi.fn(), confirmAction: vi.fn().mockResolvedValue(true) }));
vi.mock("./assessmentGuard", () => ({
  confirmAssessmentStart: vi.fn().mockResolvedValue(true),
  requestAssessmentFullscreen: vi.fn(),
  useAssessmentGuard: vi.fn()
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  localStorage.removeItem("nsct_user");
  localStorage.removeItem("nsct_token");
});

it("renders the public landing page", () => {
  render(<MemoryRouter><App /></MemoryRouter>);
  expect(screen.getByRole("heading", { level: 1, name: /Your next skill milestone starts with practice/i })).toBeInTheDocument();
});

it("toggles password visibility on the sign-in page", () => {
  render(<MemoryRouter initialEntries={["/login"]}><App /></MemoryRouter>);
  const password = screen.getByLabelText("Password");

  expect(password).toHaveAttribute("type", "password");
  fireEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(password).toHaveAttribute("type", "text");
  expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
});

it("redirects unauthenticated admin routes to the dedicated admin sign-in page", async () => {
  render(<MemoryRouter initialEntries={["/admin"]}><App /></MemoryRouter>);

  expect(await screen.findByRole("heading", { name: "Administrator sign in" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sign in to admin dashboard" })).toBeInTheDocument();
});

it("does not authenticate a non-admin account through admin sign-in", async () => {
  const post = vi.spyOn(api, "post").mockResolvedValue({ data: {
    token: "student-token",
    user: { id: "student-1", fullName: "Student", email: "student@example.test", role: "STUDENT" }
  } } as never);
  render(<MemoryRouter initialEntries={["/admin/login"]}><App /></MemoryRouter>);

  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "student@example.test" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "StudentPass123" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in to admin dashboard" }));

  expect(await screen.findByText("This account does not have administrator access.")).toBeInTheDocument();
  expect(post).toHaveBeenCalledWith("/auth/login", { email: "student@example.test", password: "StudentPass123" });
  expect(localStorage.getItem("nsct_token")).toBeNull();
  expect(localStorage.getItem("nsct_user")).toBeNull();
});

it("sends an authenticated admin from admin sign-in to the admin dashboard", async () => {
  vi.spyOn(api, "post").mockResolvedValue({ data: {
    token: "admin-token",
    user: { id: "admin-1", fullName: "Admin", email: "ubaid.ssc@stmu.edu.pk", role: "SUPER_ADMIN" }
  } } as never);
  vi.spyOn(api, "get").mockImplementation(async (path) => ({
    data: path === "/admin/analytics"
      ? { students: 0, studentsByDepartment: [], studentsBySemester: [], questions: 0, subjects: 0, quizzes: 0, mocks: 0, averageAccuracy: 0 }
      : { sections: [], subjects: [], examinations: [] }
  } as never));
  render(<MemoryRouter initialEntries={["/admin/login"]}><App /></MemoryRouter>);

  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ubaid.ssc@stmu.edu.pk" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "AdminPass123!" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in to admin dashboard" }));

  expect(await screen.findByRole("heading", { name: "Administration" })).toBeInTheDocument();
  expect(localStorage.getItem("nsct_token")).toBe("admin-token");
  expect(JSON.parse(localStorage.getItem("nsct_user") || "{}").role).toBe("SUPER_ADMIN");
});

it("submits the admin recovery code and returns to the admin sign-in page", async () => {
  const post = vi.spyOn(api, "post").mockResolvedValue({ data: { message: "Admin password reset." } } as never);
  render(<MemoryRouter initialEntries={["/admin/reset-password"]}><App /></MemoryRouter>);

  fireEvent.change(screen.getByLabelText("Admin email"), { target: { value: "admin@example.test" } });
  fireEvent.change(screen.getByLabelText("One-time recovery code"), { target: { value: "ab".repeat(32) } });
  fireEvent.change(screen.getByLabelText("New password"), { target: { value: "A-new-secure-password-123" } });
  fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "A-new-secure-password-123" } });
  fireEvent.click(screen.getByRole("button", { name: "Reset password" }));

  expect(await screen.findByRole("heading", { name: "Administrator sign in" })).toBeInTheDocument();
  expect(post).toHaveBeenCalledWith("/auth/admin/reset-password", {
    email: "admin@example.test",
    recoveryCode: "ab".repeat(32),
    newPassword: "A-new-secure-password-123"
  });
  expect(showSuccessAlert).toHaveBeenCalledWith("Your password has been reset. Sign in with your new password.");
});

it("returns to sign-in after account creation without authenticating", async () => {
  const post = vi.spyOn(api, "post").mockResolvedValue({ data: { token: "new-token", user: { id: "student-1" } } } as never);
  const { container } = render(<MemoryRouter initialEntries={["/register"]}><App /></MemoryRouter>);
  const inputs = container.querySelectorAll("input");
  fireEvent.change(inputs[0], { target: { value: "New Student" } });
  fireEvent.change(inputs[1], { target: { value: "newstudent@example.test" } });
  fireEvent.change(inputs[2], { target: { value: "SecurePass123" } });
  fireEvent.change(screen.getByLabelText("Degree programme"), { target: { value: "Software Engineering" } });
  fireEvent.change(screen.getByLabelText("Current semester"), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText("Graduation year"), { target: { value: "2027" } });
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));

  expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
  expect(post).toHaveBeenCalledWith("/auth/register", expect.objectContaining({ email: "newstudent@example.test" }));
  expect(localStorage.getItem("nsct_token")).toBeNull();
  expect(localStorage.getItem("nsct_user")).toBeNull();
  expect(showSuccessAlert).toHaveBeenCalledWith("Your account has been created.");
});

it("shows published mock examinations on the student dashboard", async () => {
  localStorage.setItem("nsct_user", JSON.stringify({ id: "student-1", fullName: "Student", email: "student@example.test", role: "STUDENT" }));
  vi.spyOn(api, "get").mockResolvedValue({ data: {
    totalAttempted: 0,
    correctAnswers: 0,
    incorrectAnswers: 0,
    accuracy: 0,
    completedQuizzes: 0,
    completedMocks: 0,
    practiceTimeSeconds: 0,
    availableExaminations: [{
      id: "mock-1",
      title: "Computer Science Mock",
      description: "A sample mock examination.",
      durationSeconds: 3600,
      createdAt: "2026-12-10T00:00:00.000Z"
    }],
    subjectProgress: [],
    topicProgress: [],
    weakTopics: []
  } } as never);

  render(<MemoryRouter initialEntries={["/dashboard"]}><App /></MemoryRouter>);

  expect(await screen.findByRole("heading", { name: "Published mock examinations" })).toBeInTheDocument();
  expect(screen.getByText("Computer Science Mock")).toBeInTheDocument();
  expect(screen.getByText("60 min")).toBeInTheDocument();
});

it("routes administrators to enrollment analytics instead of the student dashboard", async () => {
  localStorage.setItem("nsct_user", JSON.stringify({ id: "admin-1", fullName: "Admin", email: "ubaid.ssc@stmu.edu.pk", role: "ADMINISTRATOR" }));
  vi.spyOn(api, "get")
    .mockResolvedValueOnce({ data: {
      students: 5,
      studentsByDepartment: [
        { department: "BS Software Engineering", count: 2 },
        { department: "BS Computer Science", count: 1 },
        { department: "BS Artificial Intelligence", count: 1 },
        { department: "BS Cyber Security", count: 1 },
        { department: "Other / not specified", count: 0 }
      ],
      studentsBySemester: Array.from({ length: 12 }, (_, index) => ({ semester: index + 1, count: index === 4 ? 5 : 0 })),
      questions: 20,
      subjects: 10,
      quizzes: 4,
      mocks: 2,
      averageAccuracy: 72
    } } as never)
    .mockResolvedValueOnce({ data: { sections: [], subjects: [], examinations: [] } } as never);

  render(<MemoryRouter initialEntries={["/dashboard"]}><App /></MemoryRouter>);

  expect(await screen.findByRole("heading", { name: "Administration" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Students by department" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Students by semester" })).toBeInTheDocument();
  expect(screen.getByText("BS Software Engineering")).toBeInTheDocument();
  expect(screen.queryByText("Student profile not found")).not.toBeInTheDocument();
  expect(api.get).toHaveBeenNthCalledWith(1, "/admin/analytics");
});

it("publishes validated MCQs directly from the import form", async () => {
  localStorage.setItem("nsct_user", JSON.stringify({ id: "admin-1", fullName: "Admin", email: "ubaid.ssc@stmu.edu.pk", role: "ADMINISTRATOR" }));
  vi.spyOn(api, "get").mockImplementation(async (path) => ({
    data: path === "/admin/analytics"
      ? { students: 0, studentsByDepartment: [], studentsBySemester: [], questions: 0, subjects: 1, quizzes: 0, mocks: 0, averageAccuracy: 0 }
      : { sections: [], subjects: [{ id: "subject-1", name: "Computer Science", topics: [], publishedQuestionCount: 0 }], examinations: [] }
  } as never));
  const post = vi.spyOn(api, "post").mockResolvedValue({ data: { importedCount: 1, status: "PUBLISHED" } } as never);

  render(<MemoryRouter initialEntries={["/admin"]}><App /></MemoryRouter>);
  fireEvent.click((await screen.findAllByRole("button", { name: "Import MCQs" }))[0]);
  fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "subject-1" } });
  fireEvent.change(screen.getByLabelText("Question file content"), { target: { value: "Q1. Which option is the correct answer?\nA) First option\nB) Second option @\nC) Third option\nD) Fourth option" } });
  fireEvent.click(screen.getByRole("button", { name: "Publish MCQs" }));

  await waitFor(() => expect(showSuccessAlert).toHaveBeenCalledWith("1 question imported and published."));
  expect(post).toHaveBeenCalledWith("/admin/questions/import", expect.objectContaining({
    subjectId: "subject-1",
    publish: true,
    content: expect.stringContaining("Q1.")
  }));
});

it("lets a student start and submit a published examination", async () => {
  vi.mocked(confirmAssessmentStart).mockResolvedValue(true);
  localStorage.setItem("nsct_user", JSON.stringify({ id: "student-1", fullName: "Student", email: "student@example.test", role: "STUDENT" }));
  vi.spyOn(api, "get").mockResolvedValue({ data: {
    id: "mock-1",
    title: "Computer Science Mock",
    description: "Test your knowledge.",
    durationSeconds: 3600,
    subjects: [{ name: "Computer Networks", questionCount: 1 }]
  } } as never);
  vi.spyOn(api, "post")
    .mockResolvedValueOnce({ data: {
      attemptId: "attempt-1",
      title: "Computer Science Mock",
      durationSeconds: 3600,
      startedAt: new Date().toISOString(),
      questions: [{
        id: "question-1",
        subject: "Computer Networks",
        difficulty: "INTERMEDIATE",
        cognitiveLevel: "UNDERSTANDING",
        statement: "Which layer routes packets?",
        options: [{ id: "option-1", label: "A", text: "Network layer" }]
      }]
    } } as never)
    .mockResolvedValueOnce({ data: { score: 100, correctCount: 1, totalCount: 1, status: "SUBMITTED" } } as never);

  render(<MemoryRouter initialEntries={["/examinations/mock-1"]}><App /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Start examination" }));
  fireEvent.click(await screen.findByRole("button", { name: /Network layer/ }));
  fireEvent.click(screen.getByRole("button", { name: "Submit examination" }));

  expect(await screen.findByRole("heading", { name: "Examination submitted" })).toBeInTheDocument();
  expect(screen.getByText("You answered 1 of 1 questions correctly.")).toBeInTheDocument();
});

it("renders student examination results in the admin navigation page", async () => {
  localStorage.setItem("nsct_user", JSON.stringify({ id: "admin-1", fullName: "Admin", email: "ubaid.ssc@stmu.edu.pk", role: "ADMINISTRATOR" }));
  vi.spyOn(api, "get")
    .mockResolvedValueOnce({ data: [{
      id: "attempt-1",
      studentName: "Student Example",
      email: "student@example.test",
      registrationNumber: "REG-01",
      department: "Computer Science",
      semester: 5,
      university: "Example University",
      examination: "Computer Science Mock",
      score: 85,
      status: "SUBMITTED",
      submittedAt: "2026-12-10T12:00:00.000Z"
    }] } as never);

  render(<MemoryRouter initialEntries={["/admin/results"]}><App /></MemoryRouter>);

  expect(await screen.findByRole("heading", { name: "Student examination performance" })).toBeInTheDocument();
  expect(await screen.findByText("Student Example")).toBeInTheDocument();
  expect(screen.getByText("Semester 5")).toBeInTheDocument();
  expect(screen.getAllByRole("link", { name: "Student performance" })).toHaveLength(2);
  expect(screen.getByRole("button", { name: /Export Excel/ })).toBeEnabled();

  const secondResult = {
    id: "attempt-2",
    studentName: "Second Student",
    email: "second@example.test",
    registrationNumber: null,
    department: "Computer Science",
    semester: 2,
    university: "Example University",
    examination: "Computer Science Mock",
    score: 72,
    status: "SUBMITTED" as const,
    submittedAt: "2026-12-10T13:00:00.000Z"
  };
  const workbookBlob = await buildExaminationWorkbook([
    {
      id: "attempt-1",
      studentName: "Student Example",
      email: "student@example.test",
      registrationNumber: "REG-01",
      department: "Computer Science",
      semester: 5,
      university: "Example University",
      examination: "Computer Science Mock",
      score: 85,
      status: "SUBMITTED",
      submittedAt: "2026-12-10T12:00:00.000Z"
    },
    secondResult
  ]);
  expect(workbookBlob.type).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await workbookBlob.arrayBuffer());
  const sheet = workbook.getWorksheet("Exam Performance");
  expect(sheet?.rowCount).toBe(3);
  expect(sheet?.getCell("A3").value).toBe("Second Student");
});
