import dotenv from "dotenv";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import bcrypt from "bcryptjs";
import jwt, { JwtPayload, SignOptions } from "jsonwebtoken";
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { PrismaClient, Role } from "@prisma/client";
import { shuffle } from "./shuffle.js";
import { parseMcqText } from "./mcqImport.js";
import { createPromptAssessmentRouter } from "./routes/promptAssessment.js";
import { createNsctExaminationRouter } from "./routes/nsctExaminations.js";

const serverDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const serverEnvPath = resolve(serverDirectory, ".env");
const projectEnvPath = resolve(serverDirectory, "..", ".env");
dotenv.config({ path: existsSync(serverEnvPath) ? serverEnvPath : projectEnvPath });

if (!process.env.DATABASE_URL && process.env.POSTGRES_PRISMA_URL) {
  process.env.DATABASE_URL = process.env.POSTGRES_PRISMA_URL;
}
if (!process.env.DATABASE_URL_UNPOOLED) {
  process.env.DATABASE_URL_UNPOOLED =
    process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL;
}

if (process.env.NODE_ENV !== "test" && !process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required. Configure server/.env or the backend environment.");
}

export function resolveTrustProxyHops(env: NodeJS.ProcessEnv): number | undefined {
  const configuredHops = env.TRUST_PROXY_HOPS || (env.VERCEL ? "1" : undefined);
  if (configuredHops === undefined) return undefined;

  const parsedTrustProxyHops = Number(configuredHops);
  if (!Number.isInteger(parsedTrustProxyHops) || parsedTrustProxyHops < 1) {
    throw new Error("TRUST_PROXY_HOPS must be a positive integer.");
  }
  return parsedTrustProxyHops;
}

const app = express();
const trustProxyHops = resolveTrustProxyHops(process.env);
if (trustProxyHops !== undefined) app.set("trust proxy", trustProxyHops);
export const prisma = new PrismaClient();

const port = Number(process.env.PORT || 4000);
const jwtSecret = process.env.JWT_SECRET || (process.env.NODE_ENV === "test" ? "development-only-change-me" : "");
const allowedClientOrigins = new Set([
  "http://localhost:5173",
  "http://52.64.182.140:5173",
  ...(process.env.CLIENT_ORIGIN || "").split(",").map((origin) => origin.trim()).filter(Boolean)
]);

app.use(helmet());
app.use(cors({
  credentials: true,
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    if (allowedClientOrigins.has(origin)) return callback(null, true);
    if (/^https:\/\/([a-z0-9-]+\.)*vercel\.app$/i.test(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed"));
  }
}));
app.use(express.json({ limit: "1mb" }));
app.use("/api", rateLimit({ windowMs: 15 * 60 * 1000, limit: 300 }));
const adminPasswordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false
});

app.get("/api/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({ status: "ok", database: "connected", authConfigured: Boolean(jwtSecret) });
  } catch (error) {
    console.error("Database health check failed", error);
    res.status(503).json({ status: "error", database: "unavailable", authConfigured: Boolean(jwtSecret) });
  }
});

type AuthUser = { id: string; role: Role; email: string };
type AuthedRequest = express.Request & { user: AuthUser };
const adminRoles: Role[] = [Role.SUPER_ADMIN, Role.ADMINISTRATOR, Role.CONTENT_MANAGER];
const AUTHORIZED_ADMIN_EMAIL = "ubaid.ssc@stmu.edu.pk";

function signToken(user: AuthUser) {
  if (!jwtSecret) throw Object.assign(new Error("JWT_SECRET must be configured"), { statusCode: 500 });
  return jwt.sign(user, jwtSecret, { expiresIn: process.env.JWT_EXPIRES_IN || "7d" } as SignOptions);
}

function authenticate(req: express.Request, res: express.Response, next: express.NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return res.status(401).json({ error: "Authentication required" });
  if (!jwtSecret) return res.status(500).json({ error: "Server authentication is not configured" });
  try {
    const payload = jwt.verify(header.slice(7), jwtSecret) as JwtPayload & AuthUser;
    (req as AuthedRequest).user = { id: payload.id, role: payload.role, email: payload.email };
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired session" });
  }
}

function authorize(...roles: Role[]) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const user = (req as Partial<AuthedRequest>).user;
    if (!user || !roles.includes(user.role)) return res.status(403).json({ error: "Insufficient permissions" });
    if (adminRoles.includes(user.role) && user.email.toLowerCase() !== AUTHORIZED_ADMIN_EMAIL) {
      return res.status(403).json({ error: "Administrator access is restricted" });
    }
    next();
  };
}

const optionalIntField = (min: number, max: number) =>
  z.preprocess(
    (value) => (value === "" || value === null || value === undefined ? undefined : value),
    z.coerce.number().int().min(min).max(max).optional()
  );

const DEGREE_PROGRAM_ALIASES: Record<string, string> = {
  "software engineering": "BS Software Engineering",
  "cyber security": "BS Cyber Security",
  "computer science": "BS Computer Science",
  "artificial intelligence": "BS Artificial Intelligence"
};

const registrationSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().email().transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(72),
  university: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().default("Shifa Tameer-E-Millat University")
  ),
  degreeProgramme: z.preprocess(
    (value) => {
      if (typeof value !== "string" || value.trim() === "") return undefined;
      const trimmed = value.trim();
      return DEGREE_PROGRAM_ALIASES[trimmed.toLowerCase()] || trimmed;
    },
    z.string().trim().optional()
  ),
  currentSemester: optionalIntField(1, 8),
  graduationYear: optionalIntField(2024, 2028),
  registrationNumber: z.string().trim().max(50).optional()
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});
const studentEmailLoginSchema = z.object({
  email: z.string().email().transform((value) => value.toLowerCase())
});
const adminPasswordResetSchema = z.object({
  email: z.string().email().transform((value) => value.toLowerCase()),
  recoveryCode: z.string().regex(/^[a-f0-9]{64}$/i).transform((value) => value.toLowerCase()),
  newPassword: z.string().min(16).max(72)
}).superRefine((data, context) => {
  if (Buffer.byteLength(data.newPassword, "utf8") > 72) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["newPassword"], message: "Password is too long" });
  }
});

app.post("/api/auth/register", async (req, res, next) => {
  if (!jwtSecret) return res.status(500).json({ error: "Server authentication is not configured" });
  const parsed = registrationSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid registration data", details: parsed.error.flatten() });
  try {
    const data = parsed.data;
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) return res.status(409).json({ error: "An account already exists for this email" });
    const passwordHash = await bcrypt.hash(data.password, 12);
    const user = await prisma.$transaction(async (tx) => {
      const university = data.university
        ? await tx.university.upsert({ where: { name: data.university }, update: {}, create: { name: data.university } })
        : null;
      const degreeProgram = data.degreeProgramme
        ? await tx.degreeProgram.upsert({ where: { name: data.degreeProgramme }, update: {}, create: { name: data.degreeProgramme } })
        : null;
      const created = await tx.user.create({
        data: {
          email: data.email,
          passwordHash,
          fullName: data.fullName,
          studentProfile: {
            create: {
              universityId: university?.id,
              degreeProgramId: degreeProgram?.id,
              currentSemester: data.currentSemester,
              graduationYear: data.graduationYear,
              registrationNumber: data.registrationNumber
            }
          }
        }
      });
      await tx.auditLog.create({ data: { userId: created.id, action: "REGISTER", entityType: "User", entityId: created.id, metadata: {} } });
      return created;
    });
    res.status(201).json({ token: signToken({ id: user.id, role: user.role, email: user.email }), user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role } });
  } catch (error) { next(error); }
});

app.post("/api/auth/login", async (req, res, next) => {
  if (!jwtSecret) return res.status(500).json({ error: "Server authentication is not configured" });
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid login data" });
  try {
    const data = parsed.data;
    const user = await prisma.user.findUnique({ where: { email: data.email.toLowerCase() } });
    if (user && adminRoles.includes(user.role)) {
      return res.status(403).json({ error: "Administrator sign-in is disabled here" });
    }
    if (!user?.active || !(await bcrypt.compare(data.password, user.passwordHash))) {
      return res.status(401).json({ error: "Invalid email or password" });
    }
    res.json({ token: signToken({ id: user.id, role: user.role, email: user.email }), user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role } });
  } catch (error) { next(error); }
});

const PASSWORDLESS_STUDENT_HASH = "!PASSWORDLESS_STUDENT_ONLY!";

app.post("/api/auth/student/email-login", async (req, res, next) => {
  if (!jwtSecret) return res.status(500).json({ error: "Server authentication is not configured" });
  const parsed = studentEmailLoginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a valid email address" });
  try {
    const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    if (!user?.active || user.role !== Role.STUDENT || user.passwordHash !== PASSWORDLESS_STUDENT_HASH) {
      return res.status(401).json({ error: "Email-only sign-in is only enabled for imported student accounts" });
    }
    res.json({
      token: signToken({ id: user.id, role: user.role, email: user.email }),
      user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role }
    });
  } catch (error) { next(error); }
});

const secretAdminSchema = z.object({
  email: z.string().email().transform((value) => value.toLowerCase()),
  fullName: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().min(2).max(100).optional()
  )
});

app.post("/api/auth/admin/secret-access", adminPasswordResetLimiter, async (req, res, next) => {
  if (!jwtSecret) return res.status(500).json({ error: "Server authentication is not configured" });
  const parsed = secretAdminSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid administrator request" });
  if (parsed.data.email !== AUTHORIZED_ADMIN_EMAIL) {
    return res.status(403).json({ error: "Access denied. Only ubaid.ssc@stmu.edu.pk is authorized." });
  }
  try {
    const user = await prisma.user.upsert({
      where: { email: AUTHORIZED_ADMIN_EMAIL },
      update: {
        role: Role.SUPER_ADMIN,
        active: true,
        emailVerified: true,
        passwordHash: "!PASSWORDLESS_ADMIN_ONLY!",
        ...(parsed.data.fullName ? { fullName: parsed.data.fullName } : {})
      },
      create: {
        email: AUTHORIZED_ADMIN_EMAIL,
        fullName: parsed.data.fullName || "Ubaid",
        role: Role.SUPER_ADMIN,
        active: true,
        emailVerified: true,
        passwordHash: "!PASSWORDLESS_ADMIN_ONLY!"
      }
    });
    res.json({
      token: signToken({ id: user.id, role: user.role, email: user.email }),
      user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role }
    });
  } catch (error) { next(error); }
});

app.post("/api/auth/admin/reset-password", adminPasswordResetLimiter, async (req, res, next) => {
  if (process.env.NODE_ENV === "production" && !req.secure) {
    return res.status(426).json({ error: "Password recovery requires HTTPS." });
  }

  const parsed = adminPasswordResetSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid or expired recovery code or reset request." });
  }

  try {
    const { email, recoveryCode, newPassword } = parsed.data;
    const tokenHash = createHash("sha256").update(recoveryCode).digest("hex");
    const passwordHash = await bcrypt.hash(newPassword, 12);
    const now = new Date();

    const reset = await prisma.$transaction(async (tx) => {
      const resetToken = await tx.adminPasswordResetToken.findUnique({
        where: { tokenHash },
        include: { user: true }
      });
      if (
        !resetToken
        || resetToken.usedAt
        || resetToken.expiresAt <= now
        || resetToken.user.email !== email
        || !resetToken.user.active
        || !adminRoles.includes(resetToken.user.role)
      ) {
        return false;
      }

      const claimedToken = await tx.adminPasswordResetToken.updateMany({
        where: { id: resetToken.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now }
      });
      if (claimedToken.count !== 1) return false;

      await tx.user.update({
        where: { id: resetToken.userId },
        data: { passwordHash }
      });
      await tx.adminPasswordResetToken.deleteMany({
        where: { userId: resetToken.userId, usedAt: null }
      });
      return true;
    });

    if (!reset) {
      return res.status(400).json({ error: "Invalid or expired recovery code or reset request." });
    }
    res.json({ message: "Admin password reset. You can sign in with the new password." });
  } catch (error) { next(error); }
});

app.get("/api/subjects", async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 20)));
    const search = String(req.query.search || "").trim();
    const [items, total] = await Promise.all([
      prisma.subject.findMany({
        where: { active: true, ...(search ? { name: { contains: search, mode: "insensitive" } } : {}) },
        include: { section: true, topics: { include: { subtopics: true } }, _count: { select: { questions: true } } },
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { name: "asc" }
      }),
      prisma.subject.count({ where: { active: true, ...(search ? { name: { contains: search, mode: "insensitive" } } : {}) } })
    ]);
    res.json({ items, total, page, pageSize });
  } catch (error) { next(error); }
});

app.get("/api/subjects/:subjectId/topics", async (req, res, next) => {
  try {
    const topics = await prisma.topic.findMany({
      where: { subjectId: req.params.subjectId },
      include: { subtopics: true },
      orderBy: { name: "asc" }
    });
    res.json(topics);
  } catch (error) { next(error); }
});

const practiceSchema = z.object({
  subjectId: z.string().min(1),
  topicId: z.string().optional(),
  difficulty: z.enum(["INTERMEDIATE", "ADVANCED", "EXPERT"]).optional(),
  cognitiveLevel: z.enum(["UNDERSTANDING", "APPLICATION", "ANALYSIS"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(10)
});

app.post("/api/practice/start", authenticate, async (req, res, next) => {
  const parsed = practiceSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid practice configuration", details: parsed.error.flatten() });
  try {
    const data = parsed.data;
    const matchingQuestions = await prisma.question.findMany({
      where: {
        subjectId: data.subjectId,
        verificationStatus: "PUBLISHED",
        ...(data.topicId ? { topicId: data.topicId } : {}),
        ...(data.difficulty ? { difficulty: data.difficulty } : {}),
        ...(data.cognitiveLevel ? { cognitiveLevel: data.cognitiveLevel } : {})
      },
      select: { id: true }
    });
    const selectedQuestionIds = shuffle(matchingQuestions.map((question) => question.id)).slice(0, data.limit);
    const selectedQuestions = await prisma.question.findMany({
      where: { id: { in: selectedQuestionIds } },
      include: { subject: true, topic: true, options: { select: { id: true, label: true, text: true } } }
    });
    const questionsById = new Map(selectedQuestions.map((question) => [question.id, question]));
    const questions = selectedQuestionIds.flatMap((id) => {
      const question = questionsById.get(id);
      return question ? [question] : [];
    });
    if (!questions.length) return res.status(404).json({ error: "No published questions match this selection" });
    const token = (req as AuthedRequest).user;
    const profile = await prisma.studentProfile.findUnique({ where: { userId: token.id } });
    if (!profile) return res.status(404).json({ error: "Student profile not found" });
    const quiz = await prisma.quiz.create({ data: { title: "Practice session", timed: false, published: false, questions: { create: questions.map((question, index) => ({ questionId: question.id, sortOrder: index })) } } });
    const attempt = await prisma.quizAttempt.create({ data: { profileId: profile.id, quizId: quiz.id } });
    res.status(201).json({
      attemptId: attempt.id,
      quizId: quiz.id,
      questions: questions.map((question) => ({
        id: question.id,
        subject: question.subject.name,
        topic: question.topic?.name,
        difficulty: question.difficulty,
        cognitiveLevel: question.cognitiveLevel,
        statement: question.statement,
        options: shuffle(question.options.map((option) => ({ id: option.id, text: option.text })))
          .map((option, index) => ({ ...option, label: String.fromCharCode(65 + index) }))
      }))
    });
  } catch (error) { next(error); }
});

const answerSchema = z.object({
  attemptId: z.string().min(1),
  answers: z.array(z.object({
    questionId: z.string().min(1),
    selectedOptionId: z.string().nullable(),
    responseDurationSeconds: z.number().int().min(0).optional()
  })).min(1)
});

app.post("/api/practice/submit", authenticate, async (req, res, next) => {
  const parsed = answerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid submission", details: parsed.error.flatten() });
  try {
    const user = (req as AuthedRequest).user;
    const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id } });
    if (!profile) return res.status(404).json({ error: "Student profile not found" });
    const attempt = await prisma.quizAttempt.findFirst({ where: { id: parsed.data.attemptId, profileId: profile.id } });
    if (!attempt) return res.status(404).json({ error: "Attempt not found" });
    if (attempt.status !== "IN_PROGRESS") return res.status(409).json({ error: "Attempt has already been submitted" });

    const questionIds = parsed.data.answers.map((answer) => answer.questionId);
    const questions = await prisma.question.findMany({
      where: { id: { in: questionIds } },
      include: { topic: true, options: true }
    });
    const questionMap = new Map(questions.map((question) => [question.id, question]));
    let correctCount = 0;

    await prisma.$transaction(async (tx) => {
      for (const answer of parsed.data.answers) {
        const question = questionMap.get(answer.questionId);
        if (!question) throw Object.assign(new Error("Question not found"), { statusCode: 400 });
        const correctOption = question.options.find((option) => option.isCorrect);
        const isCorrect = Boolean(answer.selectedOptionId && answer.selectedOptionId === correctOption?.id);
        if (isCorrect) correctCount++;
        await tx.studentAnswer.create({
          data: {
            attemptId: attempt.id,
            questionId: question.id,
            selectedOptionId: answer.selectedOptionId,
            isCorrect,
            responseDurationSeconds: answer.responseDurationSeconds
          }
        });
        if (question.topicId) {
          await tx.topicProgress.upsert({
            where: { profileId_topicId: { profileId: profile.id, topicId: question.topicId } },
            update: { attempts: { increment: 1 }, correct: { increment: isCorrect ? 1 : 0 }, averageDurationSeconds: answer.responseDurationSeconds || 0 },
            create: { profileId: profile.id, topicId: question.topicId, attempts: 1, correct: isCorrect ? 1 : 0, averageDurationSeconds: answer.responseDurationSeconds || 0 }
          });
        }
      }
      await tx.quizAttempt.update({
        where: { id: attempt.id },
        data: { status: "SUBMITTED", submittedAt: new Date(), score: (correctCount / parsed.data.answers.length) * 100 }
      });
      await tx.studySession.create({ data: { profileId: profile.id, durationSeconds: 0, activityType: "PRACTICE" } });
    });

    const review = parsed.data.answers.map((answer) => {
      const question = questionMap.get(answer.questionId)!;
      const correctOption = question.options.find((option) => option.isCorrect);
      const selectedOption = question.options.find((option) => option.id === answer.selectedOptionId);
      return {
        questionId: question.id,
        selectedOptionId: answer.selectedOptionId,
        selectedAnswer: selectedOption?.text,
        correctAnswer: correctOption?.text,
        isCorrect: answer.selectedOptionId === correctOption?.id,
        explanation: question.explanation,
        distractorExplanation: question.distractorExplanation,
        relatedTopic: question.topic?.name
      };
    });
    res.json({ score: (correctCount / parsed.data.answers.length) * 100, correctCount, totalCount: parsed.data.answers.length, review });
  } catch (error) { next(error); }
});

app.get("/api/dashboard", authenticate, async (req, res, next) => {
  try {
    const user = (req as AuthedRequest).user;
    const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id } });
    if (!profile) return res.status(404).json({ error: "Student profile not found" });
    const [answers, subjectProgress, topicProgress, quizzes, recentAttempts, sessions, availableExaminations] = await Promise.all([
      prisma.studentAnswer.findMany({ where: { attempt: { profileId: profile.id } }, include: { question: { include: { subject: true, topic: true } } } }),
      prisma.subjectProgress.findMany({ where: { profileId: profile.id }, include: { subject: true } }),
      prisma.topicProgress.findMany({ where: { profileId: profile.id }, include: { topic: true } }),
      prisma.quizAttempt.count({ where: { profileId: profile.id, status: "SUBMITTED" } }),
      prisma.quizAttempt.findMany({ where: { profileId: profile.id, status: "SUBMITTED" }, orderBy: { submittedAt: "desc" }, take: 8 }),
      prisma.studySession.findMany({ where: { profileId: profile.id } }),
      prisma.mockExamination.findMany({
        where: { published: true },
        select: { id: true, title: true, description: true, durationSeconds: true, createdAt: true, updatedAt: true },
        orderBy: { createdAt: "desc" }
      })
    ]);
    const nowMs = Date.now();
    const activeExaminations = availableExaminations.filter(
      (exam) => nowMs <= exam.updatedAt.getTime() + exam.durationSeconds * 1000
    );
    const correct = answers.filter((answer) => answer.isCorrect).length;
    res.json({
      totalAttempted: answers.length,
      correctAnswers: correct,
      incorrectAnswers: answers.length - correct,
      accuracy: answers.length ? (correct / answers.length) * 100 : 0,
      completedQuizzes: quizzes,
      completedMocks: await prisma.examinationAttempt.count({ where: { profileId: profile.id, status: { in: ["SUBMITTED", "EXPIRED"] } } }),
      practiceTimeSeconds: sessions.reduce((sum, session) => sum + session.durationSeconds, 0),
      availableExaminations: activeExaminations,
      subjectProgress,
      topicProgress,
      recentAttempts,
      weakTopics: topicProgress.filter((topic) => topic.attempts > 0 && topic.correct / topic.attempts < 0.6).map((topic) => topic.topic.name)
    });
  } catch (error) { next(error); }
});

const adminOnly = authorize(...adminRoles);

const DEFAULT_MCQ_SUBJECTS = [
  { name: "Programming Fundamentals", slug: "programming-fundamentals", section: "Section I - Computing Core", sortOrder: 1, weightage: 10 },
  { name: "Object-Oriented Programming", slug: "object-oriented-programming", section: "Section I - Computing Core", sortOrder: 1, weightage: 10 },
  { name: "Database Systems", slug: "database-systems", section: "Section I - Computing Core", sortOrder: 1, weightage: 10 },
  { name: "Data Structures", slug: "data-structures", section: "Section I - Computing Core", sortOrder: 1, weightage: 10 },
  { name: "Information Security / Cyber Security", slug: "information-security-cyber-security", section: "Section I - Computing Core", sortOrder: 1, weightage: 10 },
  { name: "Artificial Intelligence and Machine Learning", slug: "artificial-intelligence-and-machine-learning", section: "Section I - Computing Core", sortOrder: 1, weightage: 10 },
  { name: "Computer Networks", slug: "computer-networks", section: "Section I - Computing Core", sortOrder: 1, weightage: 10 },
  { name: "Software Engineering", slug: "software-engineering", section: "Section I - Computing Core", sortOrder: 1, weightage: 10 },
  { name: "Operating Systems", slug: "operating-systems", section: "Section I - Computing Core", sortOrder: 1, weightage: 10 },
  { name: "Analysis of Algorithms", slug: "analysis-of-algorithms", section: "Section I - Computing Core", sortOrder: 1, weightage: 10 },
  { name: "Web Development", slug: "web-development", section: "Supporting Preparation", sortOrder: 2, weightage: 5 },
  { name: "Problem Solving and Analytical Skills", slug: "problem-solving-and-analytical-skills", section: "Supporting Preparation", sortOrder: 2, weightage: 5 }
] as const;

async function resolveSubjectForImport(subjectId: string, topicId?: string) {
  if (subjectId.startsWith("slug:")) {
    const slug = subjectId.slice(5);
    const preset = DEFAULT_MCQ_SUBJECTS.find((item) => item.slug === slug);
    if (!preset) return null;
    const syllabus = await prisma.syllabusVersion.upsert({
      where: { name_effectiveYear: { name: "NSCT 2026", effectiveYear: 2026 } },
      update: {},
      create: { name: "NSCT 2026", effectiveYear: 2026, active: true }
    });
    const section = await prisma.section.upsert({
      where: { syllabusVersionId_name: { syllabusVersionId: syllabus.id, name: preset.section } },
      update: {},
      create: { syllabusVersionId: syllabus.id, name: preset.section, sortOrder: preset.sortOrder }
    });
    return prisma.subject.upsert({
      where: { slug: preset.slug },
      update: { active: true },
      create: {
        name: preset.name,
        slug: preset.slug,
        overview: `Preparation coverage for ${preset.name}.`,
        sectionId: section.id,
        weightage: preset.weightage
      },
      include: { topics: { where: topicId ? { id: topicId } : undefined, select: { id: true, objective: true } } }
    });
  }
  return prisma.subject.findFirst({
    where: { id: subjectId, active: true },
    include: { topics: { where: topicId ? { id: topicId } : undefined, select: { id: true, objective: true } } }
  });
}

app.get("/api/admin/catalog", authenticate, adminOnly, async (_req, res, next) => {
  try {
    const [activeSyllabus, subjects, examinations, publishedCounts] = await Promise.all([
      prisma.syllabusVersion.findFirst({
        where: { active: true },
        orderBy: { effectiveYear: "desc" },
        include: { sections: { orderBy: { sortOrder: "asc" }, select: { id: true, name: true } } }
      }),
      prisma.subject.findMany({
        where: { active: true },
        orderBy: { name: "asc" },
        include: { topics: { orderBy: { name: "asc" }, select: { id: true, name: true, objective: true } } }
      }),
      prisma.mockExamination.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.question.groupBy({
        by: ["subjectId"],
        where: { verificationStatus: "PUBLISHED" },
        _count: { _all: true }
      })
    ]);
    const publishedCountBySubject = new Map(publishedCounts.map((item) => [item.subjectId, item._count._all]));
    const existingSlugs = new Set(subjects.map((subject) => subject.slug));
    const mergedSubjects = [
      ...subjects.map((subject) => ({
        ...subject,
        publishedQuestionCount: publishedCountBySubject.get(subject.id) || 0
      })),
      ...DEFAULT_MCQ_SUBJECTS
        .filter((preset) => !existingSlugs.has(preset.slug))
        .map((preset) => ({
          id: `slug:${preset.slug}`,
          name: preset.name,
          slug: preset.slug,
          topics: [],
          publishedQuestionCount: 0
        }))
    ].sort((a, b) => a.name.localeCompare(b.name));

    res.json({
      sections: activeSyllabus?.sections || [],
      subjects: mergedSubjects,
      examinations
    });
  } catch (error) { next(error); }
});

app.get("/api/admin/subjects/:subjectId/questions", authenticate, adminOnly, async (req, res, next) => {
  try {
    const subjectId = Array.isArray(req.params.subjectId) ? req.params.subjectId[0] : req.params.subjectId;
    const subject = await prisma.subject.findFirst({ where: { id: subjectId, active: true }, select: { id: true } });
    if (!subject) return res.status(404).json({ error: "Active subject not found" });
    const questions = await prisma.question.findMany({
      where: { subjectId },
      include: {
        topic: { select: { id: true, name: true } },
        options: { orderBy: { label: "asc" } }
      },
      orderBy: { updatedAt: "desc" },
      take: 500
    });
    res.json(questions);
  } catch (error) { next(error); }
});

app.post("/api/admin/subjects", authenticate, adminOnly, async (req, res, next) => {
  const schema = z.object({ name: z.string().trim().min(2), slug: z.string().trim().regex(/^[a-z0-9-]+$/), overview: z.string().optional(), sectionId: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid subject data" });
  try { res.status(201).json(await prisma.subject.create({ data: parsed.data })); } catch (error) { next(error); }
});

app.post("/api/admin/topics", authenticate, adminOnly, async (req, res, next) => {
  const schema = z.object({
    subjectId: z.string().min(1),
    name: z.string().trim().min(2).max(100),
    description: z.string().trim().max(500).optional(),
    objective: z.string().trim().max(500).optional(),
    weightage: z.coerce.number().min(0).max(100).default(0)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid topic data", details: parsed.error.flatten() });
  try {
    const subject = await prisma.subject.findFirst({ where: { id: parsed.data.subjectId, active: true }, select: { id: true } });
    if (!subject) return res.status(404).json({ error: "Active subject not found" });
    const topic = await prisma.topic.create({ data: parsed.data });
    res.status(201).json(topic);
  } catch (error) { next(error); }
});

app.post("/api/admin/questions", authenticate, authorize("SUPER_ADMIN", "ADMINISTRATOR", "CONTENT_MANAGER"), async (req, res, next) => {
  const schema = z.object({
    subjectId: z.string().min(1),
    topicId: z.string().optional(),
    subtopicName: z.string().optional(),
    difficulty: z.enum(["INTERMEDIATE", "ADVANCED", "EXPERT"]),
    cognitiveLevel: z.enum(["UNDERSTANDING", "APPLICATION", "ANALYSIS"]),
    statement: z.string().trim().min(10),
    explanation: z.string().trim().min(10),
    learningObjective: z.string().trim().min(3),
    sourceReference: z.string().optional(),
    options: z.array(z.object({ label: z.string().length(1), text: z.string().trim().min(1), isCorrect: z.boolean() })).length(4)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid question data", details: parsed.error.flatten() });
  if (parsed.data.options.filter((option) => option.isCorrect).length !== 1) return res.status(400).json({ error: "Exactly one answer option must be correct" });
  try {
    const user = (req as AuthedRequest).user;
    const question = await prisma.question.create({
      data: {
        ...parsed.data,
        authorId: user.id,
        verificationStatus: "DRAFT",
        options: { create: parsed.data.options }
      }
    });
    res.status(201).json(question);
  } catch (error) { next(error); }
});

app.patch("/api/admin/questions/:questionId", authenticate, adminOnly, async (req, res, next) => {
  const schema = z.object({
    topicId: z.string().min(1).optional(),
    difficulty: z.enum(["INTERMEDIATE", "ADVANCED", "EXPERT"]),
    cognitiveLevel: z.enum(["UNDERSTANDING", "APPLICATION", "ANALYSIS"]),
    statement: z.string().trim().min(10),
    explanation: z.string().trim().min(10),
    learningObjective: z.string().trim().min(3),
    sourceReference: z.string().trim().max(200).optional(),
    options: z.array(z.object({
      label: z.enum(["A", "B", "C", "D"]),
      text: z.string().trim().min(1),
      isCorrect: z.boolean()
    })).length(4).refine((options) => new Set(options.map((option) => option.label)).size === 4, "Option labels must be unique")
  }).refine((data) => data.options.filter((option) => option.isCorrect).length === 1, {
    message: "Exactly one answer option must be correct",
    path: ["options"]
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid question data", details: parsed.error.flatten() });
  try {
    const questionId = Array.isArray(req.params.questionId) ? req.params.questionId[0] : req.params.questionId;
    const existing = await prisma.question.findUnique({ where: { id: questionId }, select: { id: true, subjectId: true } });
    if (!existing) return res.status(404).json({ error: "Question not found" });
    if (parsed.data.topicId) {
      const topic = await prisma.topic.findFirst({
        where: { id: parsed.data.topicId, subjectId: existing.subjectId },
        select: { id: true }
      });
      if (!topic) return res.status(400).json({ error: "Selected topic does not belong to this subject" });
    }
    const { options, ...questionData } = parsed.data;
    const question = await prisma.question.update({
      where: { id: questionId },
      data: {
        ...questionData,
        topicId: parsed.data.topicId || null,
        verificationStatus: "DRAFT",
        options: {
          upsert: options.map((option) => ({
            where: { questionId_label: { questionId, label: option.label } },
            create: option,
            update: { text: option.text, isCorrect: option.isCorrect }
          }))
        }
      },
      include: { topic: { select: { id: true, name: true } }, options: { orderBy: { label: "asc" } } }
    });
    res.json(question);
  } catch (error) { next(error); }
});

app.delete("/api/admin/questions/:questionId", authenticate, adminOnly, async (req, res, next) => {
  try {
    const questionId = Array.isArray(req.params.questionId) ? req.params.questionId[0] : req.params.questionId;
    const question = await prisma.question.findUnique({
      where: { id: questionId },
      include: { _count: { select: { quizQuestions: true, studentAnswers: true, examinationAnswers: true } } }
    });
    if (!question) return res.status(404).json({ error: "Question not found" });
    const referenced = question._count.quizQuestions + question._count.studentAnswers + question._count.examinationAnswers;
    if (referenced) return res.status(409).json({ error: "This question is used in quizzes or examination attempts and cannot be deleted" });
    await prisma.question.delete({ where: { id: questionId } });
    res.status(204).end();
  } catch (error) { next(error); }
});

app.post("/api/admin/questions/import", authenticate, adminOnly, async (req, res, next) => {
  const schema = z.object({
    subjectId: z.string().min(1),
    topicId: z.string().optional(),
    difficulty: z.enum(["INTERMEDIATE", "ADVANCED", "EXPERT"]),
    cognitiveLevel: z.enum(["UNDERSTANDING", "APPLICATION", "ANALYSIS"]),
    sourceReference: z.string().trim().max(200).optional(),
    content: z.string().min(1).max(900_000),
    publish: z.boolean().optional().default(false)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid import data", details: parsed.error.flatten() });

  let questions: ReturnType<typeof parseMcqText>;
  try {
    questions = parseMcqText(parsed.data.content);
  } catch (error) {
    return res.status(400).json({ error: error instanceof Error ? error.message : "Unable to parse the question file" });
  }
  const tooShort = questions.find((question) => question.statement.length < 10);
  if (tooShort) return res.status(400).json({ error: `Question ${tooShort.questionNumber} must contain at least 10 characters` });

  try {
    const subject = await resolveSubjectForImport(parsed.data.subjectId, parsed.data.topicId);
    if (!subject) return res.status(404).json({ error: "Active subject not found" });
    const topic = parsed.data.topicId ? subject.topics[0] : undefined;
    if (parsed.data.topicId && !topic) return res.status(400).json({ error: "Selected topic does not belong to this subject" });

    const user = (req as AuthedRequest).user;
    const status = parsed.data.publish ? "PUBLISHED" : "DRAFT";
    const questionRows = questions.map((question) => {
      const id = randomUUID();
      const answer = question.options.find((option) => option.isCorrect);
      return {
        id,
        subjectId: subject.id,
        topicId: topic?.id ?? null,
        difficulty: parsed.data.difficulty,
        cognitiveLevel: parsed.data.cognitiveLevel,
        statement: question.statement,
        explanation: question.explanation || `Correct answer: ${answer?.text}`,
        learningObjective: topic?.objective || `Apply concepts in ${subject.name}.`,
        sourceReference: parsed.data.sourceReference || `MCQ import, question ${question.questionNumber}`,
        authorId: user.id,
        verificationStatus: status as "PUBLISHED" | "DRAFT"
      };
    });
    const optionRows = questions.flatMap((question, index) =>
      question.options.map((option) => ({
        questionId: questionRows[index].id,
        label: option.label,
        text: option.text,
        isCorrect: option.isCorrect
      }))
    );

    await prisma.$transaction(async (tx) => {
      await tx.question.createMany({ data: questionRows });
      await tx.questionOption.createMany({ data: optionRows });
    }, { maxWait: 10_000, timeout: 25_000 });
    res.status(201).json({ importedCount: questions.length, status });
  } catch (error) { next(error); }
});

const bulkStudentImportSchema = z.object({
  students: z.array(z.object({
    fullName: z.string().trim().min(1).max(100),
    email: z.string().email().transform((value) => value.toLowerCase()),
    university: z.string().trim().max(150).optional(),
    degreeProgramme: z.string().trim().max(150).optional(),
    currentSemester: optionalIntField(1, 12),
    graduationYear: optionalIntField(2024, 2040),
    registrationNumber: z.string().trim().max(50).optional()
  })).min(1).max(2000)
});

app.post("/api/admin/students/import", authenticate, adminOnly, async (req, res, next) => {
  const parsed = bulkStudentImportSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid student import data", details: parsed.error.flatten() });

  const uniqueStudents = Array.from(
    new Map(parsed.data.students.map((student) => [student.email, student])).values()
  );

  try {
    await prisma.$transaction(async (tx) => {
      const universityNames = [...new Set(uniqueStudents.map((s) => s.university).filter((v): v is string => Boolean(v)))];
      const programmeNames = [...new Set(uniqueStudents.map((s) => s.degreeProgramme).filter((v): v is string => Boolean(v)))];

      const universityByName = new Map<string, string>();
      for (const name of universityNames) {
        const record = await tx.university.upsert({ where: { name }, update: {}, create: { name } });
        universityByName.set(name, record.id);
      }
      const programmeByName = new Map<string, string>();
      for (const name of programmeNames) {
        const record = await tx.degreeProgram.upsert({ where: { name }, update: {}, create: { name } });
        programmeByName.set(name, record.id);
      }

      for (const student of uniqueStudents) {
        const universityId = student.university ? universityByName.get(student.university) : undefined;
        const degreeProgramId = student.degreeProgramme ? programmeByName.get(student.degreeProgramme) : undefined;
        await tx.user.upsert({
          where: { email: student.email },
          update: {
            fullName: student.fullName,
            role: Role.STUDENT,
            active: true,
            emailVerified: true,
            passwordHash: PASSWORDLESS_STUDENT_HASH,
            studentProfile: {
              upsert: {
                create: {
                  universityId,
                  degreeProgramId,
                  currentSemester: student.currentSemester,
                  graduationYear: student.graduationYear,
                  registrationNumber: student.registrationNumber
                },
                update: {
                  ...(universityId ? { universityId } : {}),
                  ...(degreeProgramId ? { degreeProgramId } : {}),
                  ...(student.currentSemester !== undefined ? { currentSemester: student.currentSemester } : {}),
                  ...(student.graduationYear !== undefined ? { graduationYear: student.graduationYear } : {}),
                  ...(student.registrationNumber ? { registrationNumber: student.registrationNumber } : {})
                }
              }
            }
          },
          create: {
            email: student.email,
            passwordHash: PASSWORDLESS_STUDENT_HASH,
            fullName: student.fullName,
            role: Role.STUDENT,
            active: true,
            emailVerified: true,
            studentProfile: {
              create: {
                universityId,
                degreeProgramId,
                currentSemester: student.currentSemester,
                graduationYear: student.graduationYear,
                registrationNumber: student.registrationNumber
              }
            }
          }
        });
      }
    }, { maxWait: 10_000, timeout: 25_000 });

    res.status(201).json({ importedCount: uniqueStudents.length });
  } catch (error) { next(error); }
});

app.get("/api/admin/questions/review", authenticate, adminOnly, async (_req, res, next) => {
  try {
    const questions = await prisma.question.findMany({
      where: { verificationStatus: { in: ["DRAFT", "IN_REVIEW", "VERIFIED"] } },
      include: {
        subject: { select: { id: true, name: true } },
        topic: { select: { id: true, name: true } },
        options: { orderBy: { label: "asc" } }
      },
      orderBy: { createdAt: "asc" },
      take: 100
    });
    res.json(questions);
  } catch (error) { next(error); }
});

app.post("/api/admin/questions/:questionId/review", authenticate, adminOnly, async (req, res, next) => {
  const schema = z.object({
    decision: z.enum(["VERIFIED", "REJECTED"]),
    comments: z.string().trim().max(1000).optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid review decision", details: parsed.error.flatten() });

  try {
    const questionId = Array.isArray(req.params.questionId) ? req.params.questionId[0] : req.params.questionId;
    const question = await prisma.question.findUnique({ where: { id: questionId }, include: { options: true } });
    if (!question) return res.status(404).json({ error: "Question not found" });
    if (!["DRAFT", "IN_REVIEW"].includes(question.verificationStatus)) {
      return res.status(409).json({ error: "Only draft or in-review questions can be reviewed" });
    }
    if (parsed.data.decision === "VERIFIED" && question.options.filter((option) => option.isCorrect).length !== 1) {
      return res.status(400).json({ error: "Question must have exactly one correct answer before verification" });
    }

    const reviewer = (req as AuthedRequest).user;
    const updated = await prisma.$transaction(async (tx) => {
      await tx.questionReview.create({
        data: {
          questionId,
          reviewerId: reviewer.id,
          decision: parsed.data.decision,
          comments: parsed.data.comments
        }
      });
      return tx.question.update({ where: { id: questionId }, data: { verificationStatus: parsed.data.decision } });
    });
    res.json(updated);
  } catch (error) { next(error); }
});

const examinationBlueprintSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().max(1000).optional(),
  durationMinutes: z.coerce.number().int().min(1).max(300),
  subjects: z.array(z.object({
    subjectId: z.string().min(1),
    questionCount: z.coerce.number().int().min(1).max(100)
  })).min(1).max(30)
}).superRefine((data, context) => {
  const subjectIds = data.subjects.map((subject) => subject.subjectId);
  if (new Set(subjectIds).size !== subjectIds.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["subjects"], message: "Each subject can only appear once" });
  }
});

app.post("/api/admin/examinations", authenticate, adminOnly, async (req, res, next) => {
  const parsed = examinationBlueprintSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid examination blueprint", details: parsed.error.flatten() });
  try {
    const subjectIds = parsed.data.subjects.map((subject) => subject.subjectId);
    const [subjects, publishedCounts] = await Promise.all([
      prisma.subject.findMany({ where: { id: { in: subjectIds }, active: true }, select: { id: true, name: true } }),
      prisma.question.groupBy({
        by: ["subjectId"],
        where: { subjectId: { in: subjectIds }, verificationStatus: "PUBLISHED" },
        _count: { _all: true }
      })
    ]);
    if (subjects.length !== subjectIds.length) return res.status(400).json({ error: "One or more selected subjects are inactive or unavailable" });
    const subjectById = new Map(subjects.map((subject) => [subject.id, subject]));
    const countBySubject = new Map(publishedCounts.map((item) => [item.subjectId, item._count._all]));
    for (const item of parsed.data.subjects) {
      const available = countBySubject.get(item.subjectId) || 0;
      if (item.questionCount > available) {
        return res.status(400).json({ error: `${subjectById.get(item.subjectId)?.name} has only ${available} published questions available` });
      }
    }
    const examination = await prisma.mockExamination.create({
      data: {
        title: parsed.data.title,
        description: parsed.data.description || "",
        durationSeconds: parsed.data.durationMinutes * 60,
        blueprint: {
          subjects: parsed.data.subjects.map((item) => ({
            ...item,
            subjectName: subjectById.get(item.subjectId)?.name
          }))
        }
      }
    });
    res.status(201).json(examination);
  } catch (error) { next(error); }
});

app.post("/api/admin/examinations/:examinationId/publish", authenticate, adminOnly, async (req, res, next) => {
  try {
    const examinationId = Array.isArray(req.params.examinationId) ? req.params.examinationId[0] : req.params.examinationId;
    const examination = await prisma.mockExamination.findUnique({ where: { id: examinationId } });
    if (!examination) return res.status(404).json({ error: "Examination not found" });
    if (examination.published) return res.status(409).json({ error: "Examination is already published" });
    const blueprint = z.object({
      subjects: z.array(z.object({
        subjectId: z.string(),
        questionCount: z.number().int().positive()
      })).min(1)
    }).safeParse(examination.blueprint);
    if (!blueprint.success) return res.status(400).json({ error: "Examination has an invalid blueprint" });

    const subjectIds = blueprint.data.subjects.map((item) => item.subjectId);
    const publishedCounts = await prisma.question.groupBy({
      by: ["subjectId"],
      where: { subjectId: { in: subjectIds }, verificationStatus: "PUBLISHED" },
      _count: { _all: true }
    });
    const countBySubject = new Map(publishedCounts.map((item) => [item.subjectId, item._count._all]));
    for (const item of blueprint.data.subjects) {
      const available = countBySubject.get(item.subjectId) || 0;
      if (item.questionCount > available) {
        return res.status(409).json({ error: `The blueprint needs ${item.questionCount} questions but only ${available} are currently published for a subject` });
      }
    }
    const published = await prisma.mockExamination.update({ where: { id: examination.id }, data: { published: true } });
    res.json(published);
  } catch (error) { next(error); }
});

app.delete("/api/admin/examinations/:examinationId", authenticate, adminOnly, async (req, res, next) => {
  try {
    const examinationId = Array.isArray(req.params.examinationId) ? req.params.examinationId[0] : req.params.examinationId;
    const examination = await prisma.mockExamination.findUnique({ where: { id: examinationId }, select: { id: true } });
    if (!examination) return res.status(404).json({ error: "Examination not found" });
    await prisma.mockExamination.delete({ where: { id: examinationId } });
    res.status(204).end();
  } catch (error) { next(error); }
});

app.get("/api/examinations/:examinationId", authenticate, authorize("STUDENT"), async (req, res, next) => {
  try {
    const examinationId = Array.isArray(req.params.examinationId) ? req.params.examinationId[0] : req.params.examinationId;
    const examination = await prisma.mockExamination.findFirst({
      where: { id: examinationId, published: true },
      select: { id: true, title: true, description: true, durationSeconds: true, blueprint: true, updatedAt: true }
    });
    if (!examination) return res.status(404).json({ error: "Published examination not found" });
    if (Date.now() > examination.updatedAt.getTime() + examination.durationSeconds * 1000) {
      return res.status(410).json({ error: "This examination's scheduled time window has ended" });
    }
    const blueprint = z.object({
      subjects: z.array(z.object({
        subjectId: z.string(),
        subjectName: z.string().optional(),
        questionCount: z.number().int().positive()
      })).min(1)
    }).safeParse(examination.blueprint);
    if (!blueprint.success) return res.status(400).json({ error: "Examination has an invalid blueprint" });
    res.json({
      id: examination.id,
      title: examination.title,
      description: examination.description,
      durationSeconds: examination.durationSeconds,
      subjects: blueprint.data.subjects.map((subject) => ({
        name: subject.subjectName || "Subject",
        questionCount: subject.questionCount
      }))
    });
  } catch (error) { next(error); }
});

app.post("/api/examinations/:examinationId/start", authenticate, authorize("STUDENT"), async (req, res, next) => {
  try {
    const examinationId = Array.isArray(req.params.examinationId) ? req.params.examinationId[0] : req.params.examinationId;
    const examination = await prisma.mockExamination.findFirst({ where: { id: examinationId, published: true } });
    if (!examination) return res.status(404).json({ error: "Published examination not found" });
    if (Date.now() > examination.updatedAt.getTime() + examination.durationSeconds * 1000) {
      return res.status(410).json({ error: "This examination's scheduled time window has ended" });
    }
    const blueprint = z.object({
      subjects: z.array(z.object({
        subjectId: z.string().min(1),
        questionCount: z.number().int().positive()
      })).min(1)
    }).safeParse(examination.blueprint);
    if (!blueprint.success) return res.status(400).json({ error: "Examination has an invalid blueprint" });

    const selectedQuestionIds: string[] = [];
    for (const subject of blueprint.data.subjects) {
      const available = await prisma.question.findMany({
        where: { subjectId: subject.subjectId, verificationStatus: "PUBLISHED" },
        select: { id: true }
      });
      if (available.length < subject.questionCount) {
        return res.status(409).json({ error: "There are no longer enough published questions for this examination" });
      }
      selectedQuestionIds.push(...shuffle(available.map((question) => question.id)).slice(0, subject.questionCount));
    }

    const randomizedQuestionIds = shuffle(selectedQuestionIds);

    const token = (req as AuthedRequest).user;
    const profile = await prisma.studentProfile.findUnique({ where: { userId: token.id }, select: { id: true } });
    if (!profile) return res.status(404).json({ error: "Student profile not found" });
    const questions = await prisma.question.findMany({
      where: { id: { in: randomizedQuestionIds } },
      include: {
        subject: { select: { name: true } },
        topic: { select: { name: true } },
        options: { select: { id: true, text: true } }
      }
    });
    const questionsById = new Map(questions.map((question) => [question.id, question]));
    const orderedQuestions = randomizedQuestionIds.flatMap((id) => {
      const question = questionsById.get(id);
      return question ? [question] : [];
    });
    if (orderedQuestions.length !== randomizedQuestionIds.length) {
      return res.status(409).json({ error: "Some examination questions are no longer available" });
    }

    const attempt = await prisma.examinationAttempt.create({
      data: {
        profileId: profile.id,
        examinationId: examination.id,
        answers: { create: randomizedQuestionIds.map((questionId) => ({ questionId })) }
      }
    });
    res.status(201).json({
      attemptId: attempt.id,
      title: examination.title,
      durationSeconds: examination.durationSeconds,
      startedAt: attempt.startedAt,
      questions: orderedQuestions.map((question) => ({
        id: question.id,
        subject: question.subject.name,
        topic: question.topic?.name,
        difficulty: question.difficulty,
        cognitiveLevel: question.cognitiveLevel,
        statement: question.statement,
        options: shuffle(question.options).map((option, index) => ({
          id: option.id,
          label: String.fromCharCode(65 + index),
          text: option.text
        }))
      }))
    });
  } catch (error) { next(error); }
});

app.post("/api/examinations/attempts/:attemptId/submit", authenticate, authorize("STUDENT"), async (req, res, next) => {
  const schema = z.object({
    answers: z.array(z.object({
      questionId: z.string().min(1),
      selectedOptionId: z.string().nullable()
    })).min(1).max(3000)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid examination answers", details: parsed.error.flatten() });
  const questionIds = parsed.data.answers.map((answer) => answer.questionId);
  if (new Set(questionIds).size !== questionIds.length) return res.status(400).json({ error: "Each examination question must appear once" });

  try {
    const token = (req as AuthedRequest).user;
    const profile = await prisma.studentProfile.findUnique({ where: { userId: token.id }, select: { id: true } });
    if (!profile) return res.status(404).json({ error: "Student profile not found" });
    const attemptId = Array.isArray(req.params.attemptId) ? req.params.attemptId[0] : req.params.attemptId;
    const attempt = await prisma.examinationAttempt.findFirst({
      where: { id: attemptId, profileId: profile.id },
      include: { examination: { select: { durationSeconds: true } }, answers: true }
    });
    if (!attempt) return res.status(404).json({ error: "Examination attempt not found" });
    if (attempt.status !== "IN_PROGRESS") return res.status(409).json({ error: "Examination attempt has already been submitted" });

    const expectedQuestionIds = new Set(attempt.answers.map((answer) => answer.questionId));
    if (questionIds.length !== expectedQuestionIds.size || questionIds.some((id) => !expectedQuestionIds.has(id))) {
      return res.status(400).json({ error: "Submitted answers do not match this examination" });
    }
    const questions = await prisma.question.findMany({
      where: { id: { in: questionIds } },
      include: { options: true }
    });
    const questionById = new Map(questions.map((question) => [question.id, question]));
    let correctCount = 0;
    for (const answer of parsed.data.answers) {
      const question = questionById.get(answer.questionId);
      if (!question) return res.status(409).json({ error: "An examination question is no longer available" });
      if (answer.selectedOptionId && !question.options.some((option) => option.id === answer.selectedOptionId)) {
        return res.status(400).json({ error: "Selected option does not belong to its question" });
      }
      const isCorrect = Boolean(answer.selectedOptionId && question.options.some((option) => option.id === answer.selectedOptionId && option.isCorrect));
      if (isCorrect) correctCount++;
    }

    const submittedAt = new Date();
    const elapsedSeconds = (submittedAt.getTime() - attempt.startedAt.getTime()) / 1000;
    const status = elapsedSeconds >= attempt.examination.durationSeconds ? "EXPIRED" : "SUBMITTED";
    const score = (correctCount / parsed.data.answers.length) * 100;
    await prisma.$transaction(async (tx) => {
      for (const answer of parsed.data.answers) {
        const question = questionById.get(answer.questionId)!;
        const isCorrect = Boolean(answer.selectedOptionId && question.options.some((option) => option.id === answer.selectedOptionId && option.isCorrect));
        await tx.examinationAnswer.update({
          where: { attemptId_questionId: { attemptId: attempt.id, questionId: question.id } },
          data: { selectedOptionId: answer.selectedOptionId, isCorrect }
        });
      }
      await tx.examinationAttempt.update({
        where: { id: attempt.id },
        data: { status, submittedAt, score }
      });
    });
    res.json({ score, correctCount, totalCount: parsed.data.answers.length, status });
  } catch (error) { next(error); }
});

app.post("/api/admin/questions/:questionId/publish", authenticate, authorize("SUPER_ADMIN", "ADMINISTRATOR", "CONTENT_MANAGER"), async (req, res, next) => {
  try {
    const questionId = Array.isArray(req.params.questionId) ? req.params.questionId[0] : req.params.questionId;
    const question = await prisma.question.findUnique({ where: { id: questionId }, include: { options: true } });
    if (!question) return res.status(404).json({ error: "Question not found" });
    if (question.verificationStatus !== "VERIFIED") {
      return res.status(409).json({ error: "Question must be verified before publication" });
    }
    if (question.options.filter((option) => option.isCorrect).length !== 1) return res.status(400).json({ error: "Question has no valid answer key" });
    const lengths = question.options.map((option) => option.text.length);
    const maxLength = Math.max(...lengths);
    const minLength = Math.min(...lengths);
    const published = await prisma.question.update({
      where: { id: question.id },
      data: { verificationStatus: "PUBLISHED", flagReasons: maxLength / Math.max(minLength, 1) > 2 ? ["OPTION_LENGTH_BIAS"] : [] }
    });
    res.json(published);
  } catch (error) { next(error); }
});

app.get("/api/admin/analytics", authenticate, adminOnly, async (_req, res, next) => {
  try {
    const departments = [
      "BS Software Engineering",
      "BS Computer Science",
      "BS Artificial Intelligence",
      "BS Cyber Security"
    ];
    const [studentRecords, questions, subjects, quizzes, mocks, answers] = await Promise.all([
      prisma.user.findMany({
        where: { role: "STUDENT" },
        select: {
          studentProfile: {
            select: {
              currentSemester: true,
              degreeProgram: { select: { name: true } }
            }
          }
        }
      }),
      prisma.question.count(),
      prisma.subject.count(),
      prisma.quiz.count(),
      prisma.mockExamination.count(),
      prisma.studentAnswer.findMany({ select: { isCorrect: true } })
    ]);
    const correct = answers.filter((answer) => answer.isCorrect).length;
    const departmentCounts = new Map(departments.map((department) => [department, 0]));
    const semesterCounts = new Map<number, number>(Array.from({ length: 12 }, (_, index) => [index + 1, 0] as [number, number]));
    let otherDepartmentCount = 0;
    let unspecifiedSemesterCount = 0;
    for (const student of studentRecords) {
      const departmentName = student.studentProfile?.degreeProgram?.name?.trim().replace(/\s+/g, " ").toLowerCase();
      const department = departments.find((name) => name.toLowerCase() === departmentName);
      if (department) departmentCounts.set(department, (departmentCounts.get(department) || 0) + 1);
      else otherDepartmentCount++;

      const semester = student.studentProfile?.currentSemester;
      if (semester && semester >= 1 && semester <= 12) {
        semesterCounts.set(semester, (semesterCounts.get(semester) || 0) + 1);
      } else {
        unspecifiedSemesterCount++;
      }
    }
    res.json({
      students: studentRecords.length,
      studentsByDepartment: [
        ...departments.map((department) => ({ department, count: departmentCounts.get(department) || 0 })),
        { department: "Other / not specified", count: otherDepartmentCount }
      ],
      studentsBySemester: [
        ...Array.from(semesterCounts, ([semester, count]) => ({ semester, count })),
        ...(unspecifiedSemesterCount ? [{ semester: null, count: unspecifiedSemesterCount }] : [])
      ],
      questions,
      subjects,
      quizzes,
      mocks,
      averageAccuracy: answers.length ? (correct / answers.length) * 100 : 0
    });
  } catch (error) { next(error); }
});

app.get("/api/admin/students", authenticate, adminOnly, async (_req, res, next) => {
  try {
    const students = await prisma.user.findMany({
      where: { role: Role.STUDENT },
      include: {
        studentProfile: {
          include: {
            university: true,
            degreeProgram: true,
            quizAttempts: {
              where: { status: "SUBMITTED" },
              orderBy: { submittedAt: "desc" },
              select: { score: true, submittedAt: true }
            },
            examinationAttempts: {
              where: { status: { in: ["SUBMITTED", "EXPIRED"] } },
              orderBy: { submittedAt: "desc" },
              select: { score: true, submittedAt: true }
            }
          }
        }
      },
      orderBy: { createdAt: "desc" }
    });

    res.json(students.map((student) => {
      const profile = student.studentProfile;
      const quizzes = profile?.quizAttempts || [];
      const exams = profile?.examinationAttempts || [];
      const avgQuizScore = quizzes.length
        ? quizzes.reduce((sum, q) => sum + (q.score || 0), 0) / quizzes.length
        : null;
      const bestExamScore = exams.length
        ? Math.max(...exams.map((e) => e.score ?? 0))
        : null;
      return {
        id: student.id,
        studentName: student.fullName,
        email: student.email,
        registrationNumber: profile?.registrationNumber || null,
        department: profile?.degreeProgram?.name || "",
        semester: profile?.currentSemester ?? null,
        university: profile?.university?.name || "",
        completedQuizzes: quizzes.length,
        averageQuizScore: avgQuizScore,
        completedMocks: exams.length,
        bestExamScore,
        passwordless: student.passwordHash === PASSWORDLESS_STUDENT_HASH,
        createdAt: student.createdAt
      };
    }));
  } catch (error) { next(error); }
});

app.get("/api/admin/examination-results", authenticate, adminOnly, async (_req, res, next) => {
  try {
    const [examAttempts, quizAttempts] = await Promise.all([
      prisma.examinationAttempt.findMany({
        where: { status: { in: ["SUBMITTED", "EXPIRED"] } },
        include: {
          profile: { include: { user: true, university: true, degreeProgram: true } },
          examination: { select: { title: true } }
        },
        orderBy: { submittedAt: "desc" }
      }),
      prisma.quizAttempt.findMany({
        where: { status: "SUBMITTED" },
        include: {
          profile: { include: { user: true, university: true, degreeProgram: true } },
          quiz: { select: { title: true } },
          answers: {
            take: 1,
            include: { question: { include: { subject: { select: { name: true } } } } }
          }
        },
        orderBy: { submittedAt: "desc" }
      })
    ]);

    const combined = [
      ...examAttempts.map((attempt) => ({
        id: attempt.id,
        resultType: "EXAM" as const,
        studentName: attempt.profile.user.fullName,
        email: attempt.profile.user.email,
        registrationNumber: attempt.profile.registrationNumber,
        department: attempt.profile.degreeProgram?.name || "",
        semester: attempt.profile.currentSemester,
        university: attempt.profile.university?.name || "",
        examination: attempt.examination.title,
        score: attempt.score,
        status: attempt.status,
        submittedAt: attempt.submittedAt
      })),
      ...quizAttempts.map((attempt) => {
        const subjectName = attempt.answers[0]?.question?.subject?.name;
        return {
          id: attempt.id,
          resultType: "QUIZ" as const,
          studentName: attempt.profile.user.fullName,
          email: attempt.profile.user.email,
          registrationNumber: attempt.profile.registrationNumber,
          department: attempt.profile.degreeProgram?.name || "",
          semester: attempt.profile.currentSemester,
          university: attempt.profile.university?.name || "",
          examination: subjectName ? `Practice Quiz: ${subjectName}` : attempt.quiz.title,
          score: attempt.score,
          status: attempt.status,
          submittedAt: attempt.submittedAt
        };
      })
    ].sort((a, b) => {
      const timeA = a.submittedAt ? new Date(a.submittedAt).getTime() : 0;
      const timeB = b.submittedAt ? new Date(b.submittedAt).getTime() : 0;
      return timeB - timeA;
    });

    res.json(combined);
  } catch (error) { next(error); }
});

app.delete("/api/admin/examination-results/:resultId", authenticate, adminOnly, async (req, res, next) => {
  try {
    const resultId = Array.isArray(req.params.resultId) ? req.params.resultId[0] : req.params.resultId;
    const type = String(req.query.type || "").toUpperCase();

    if (type === "QUIZ") {
      const quizAttempt = await prisma.quizAttempt.findUnique({ where: { id: resultId }, select: { id: true } });
      if (!quizAttempt) return res.status(404).json({ error: "Quiz result not found" });
      await prisma.quizAttempt.delete({ where: { id: resultId } });
      return res.status(204).end();
    }

    const examAttempt = await prisma.examinationAttempt.findUnique({ where: { id: resultId }, select: { id: true } });
    if (examAttempt) {
      await prisma.examinationAttempt.delete({ where: { id: resultId } });
      return res.status(204).end();
    }

    const quizAttempt = await prisma.quizAttempt.findUnique({ where: { id: resultId }, select: { id: true } });
    if (quizAttempt) {
      await prisma.quizAttempt.delete({ where: { id: resultId } });
      return res.status(204).end();
    }

    return res.status(404).json({ error: "Result not found" });
  } catch (error) { next(error); }
});

app.use("/api", createPromptAssessmentRouter({
  prisma,
  authenticate,
  adminOnly,
  studentOnly: authorize("STUDENT")
}));

app.use("/api", createNsctExaminationRouter({
  prisma,
  authenticate,
  adminOnly,
  studentOnly: authorize("STUDENT")
}));

app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = error.statusCode || (error.code === "P2002" ? 409 : 500);
  if (status === 500) console.error(error);
  res.status(status).json({ error: status === 500 ? "An unexpected error occurred" : error.message });
});

if (process.env.NODE_ENV !== "test" && !process.env.VERCEL) {
  app.listen(port, "0.0.0.0", () => console.log(`NSCT PRO API listening on port ${port}`));
}

export default app;
