import { randomInt } from "node:crypto";
import express from "express";
import { NsctExamStatus, NsctSittingType, PrismaClient, Role } from "@prisma/client";
import { z } from "zod";
import { evaluateNsctPartBWithGroq, isGroqConfigured } from "../groq.js";
import { computePerformanceBand, NSCT_CRITERIA, NSCT_RUBRIC_VERSION } from "../nsctRubric.js";
import { shuffle } from "../shuffle.js";

type AuthUser = { id: string; role: string; email: string };
type AuthedRequest = express.Request & { user: AuthUser };

type Deps = {
  prisma: PrismaClient;
  authenticate: express.RequestHandler;
  adminOnly: express.RequestHandler;
  studentOnly: express.RequestHandler;
};

export const OFFICIAL_NSCT_DISCIPLINES = [
  "Computer Science",
  "Software Engineering",
  "Information Technology",
  "Data Science",
  "Computer Engineering",
  "Cyber Security",
  "Artificial Intelligence",
  "Bioinformatics",
  "Information Systems",
  "Multimedia and Gaming"
] as const;

const eligibilitySchema = z.object({
  mode: z.enum(["ALL_ELIGIBLE", "FILTERED", "CUSTOM_EMAILS"]).default("ALL_ELIGIBLE"),
  semesters: z.array(z.number().int().min(1).max(12)).default([7, 8]),
  disciplines: z.array(z.string().trim()).default([]),
  universities: z.array(z.string().trim()).default([]),
  emails: z.array(z.string().email()).default([])
});

function matchesEligibility(
  student: {
    email: string;
    currentSemester: number | null;
    degreeProgramName: string;
    universityName: string;
  },
  rules: z.infer<typeof eligibilitySchema>
): boolean {
  if (rules.mode === "CUSTOM_EMAILS") {
    const set = new Set(rules.emails.map((e) => e.toLowerCase()));
    return set.has(student.email.toLowerCase());
  }
  if (rules.semesters.length > 0) {
    if (!student.currentSemester || !rules.semesters.includes(student.currentSemester)) {
      return false;
    }
  }
  if (rules.disciplines.length > 0) {
    const prog = student.degreeProgramName.toLowerCase();
    const ok = rules.disciplines.some((d) => prog.includes(d.toLowerCase()));
    if (!ok) return false;
  }
  if (rules.universities.length > 0) {
    const uni = student.universityName.toLowerCase();
    const ok = rules.universities.some((u) => uni.includes(u.toLowerCase()));
    if (!ok) return false;
  }
  return true;
}

function countWords(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

async function runNsctPartBEvaluation(prisma: PrismaClient, attemptId: string) {
  const attempt = await prisma.nsctSittingAttempt.findUnique({
    where: { id: attemptId },
    include: {
      assignedScenario: true,
      profile: { include: { degreeProgram: true } },
      evaluation: true
    }
  });
  if (!attempt || !attempt.submittedPrompt || !attempt.assignedScenario) {
    throw new Error("Submitted attempt or assigned scenario missing");
  }
  if (
    attempt.evaluation &&
    ["COMPLETED", "AWAITING_MODERATION", "MODERATED", "APPROVED", "PUBLISHED"].includes(
      attempt.evaluation.evaluationStatus
    )
  ) {
    return attempt.evaluation;
  }

  const evalRecord = await prisma.nsctPartBEvaluation.upsert({
    where: { attemptId: attempt.id },
    update: { evaluationStatus: "IN_PROGRESS", errorMessage: null },
    create: {
      attemptId: attempt.id,
      evaluationVersion: NSCT_RUBRIC_VERSION,
      evaluationStatus: "IN_PROGRESS"
    }
  });

  try {
    // Anonymized: no student name, email, or university sent to Groq
    const { evaluation, model } = await evaluateNsctPartBWithGroq({
      scenarioTitle: attempt.assignedScenario.title,
      category: attempt.assignedScenario.category,
      difficulty: attempt.assignedScenario.difficulty,
      problemDescription: attempt.assignedScenario.problemDescription,
      constraints: attempt.assignedScenario.constraints,
      studentDiscipline: attempt.profile.degreeProgram?.name || "Computing",
      submittedPrompt: attempt.submittedPrompt
    });

    const needsModeration = evaluation.evaluationFlags.length > 0;
    return await prisma.nsctPartBEvaluation.update({
      where: { id: evalRecord.id },
      data: {
        evaluatorModel: model,
        evaluationVersion: NSCT_RUBRIC_VERSION,
        criteriaScores: evaluation.criteriaScores as unknown as object,
        aiTotalScore: evaluation.totalScore,
        finalTotalScore: evaluation.totalScore,
        performanceBand: evaluation.performanceBand,
        graduateAttributeAttainment: evaluation.graduateAttributeAttainment as unknown as object,
        copiedContentPercent: evaluation.copiedContentPercent,
        evaluationFlags: evaluation.evaluationFlags as unknown as object,
        rawEvaluation: evaluation as unknown as object,
        evaluationStatus: needsModeration ? "AWAITING_MODERATION" : "COMPLETED",
        errorMessage: null,
        evaluatedAt: new Date()
      }
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Groq NSCT evaluation failed";
    return await prisma.nsctPartBEvaluation.update({
      where: { id: evalRecord.id },
      data: {
        evaluationStatus: "FAILED",
        evaluationFlags: ["INVALID_EVALUATOR_OUTPUT"] as unknown as object,
        errorMessage: message.slice(0, 500)
      }
    });
  }
}

async function createNotificationsForExam(
  prisma: PrismaClient,
  examinationId: string,
  type: string,
  title: string,
  message: string
) {
  const regs = await prisma.nsctExaminationRegistration.findMany({
    where: { examinationId, eligible: true },
    select: { profileId: true }
  });
  if (!regs.length) return;
  await prisma.nsctNotification.createMany({
    data: regs.map((r) => ({
      examinationId,
      profileId: r.profileId,
      type,
      title,
      message
    })),
    skipDuplicates: true
  });
}

export function createNsctExaminationRouter({ prisma, authenticate, adminOnly, studentOnly }: Deps) {
  const router = express.Router();

  // ==========================
  // ADMIN: OVERVIEW & ANALYTICS
  // ==========================
  router.get("/admin/nsct-examinations/overview", authenticate, adminOnly, async (_req, res, next) => {
    try {
      const [exams, totalStudents, registrations, attempts, evaluations, auditLogs] = await Promise.all([
        prisma.nsctExamination.findMany({
          orderBy: { scheduledDate: "asc" },
          include: {
            _count: { select: { registrations: true, scenarioPool: true, attempts: true } }
          }
        }),
        prisma.user.count({ where: { role: Role.STUDENT } }),
        prisma.nsctExaminationRegistration.findMany({ select: { eligible: true, registered: true } }),
        prisma.nsctSittingAttempt.findMany({
          include: {
            profile: { include: { degreeProgram: true, university: true } },
            examination: { select: { sittingType: true } },
            evaluation: true
          }
        }),
        prisma.nsctPartBEvaluation.findMany(),
        prisma.nsctExaminationAuditLog.findMany({
          orderBy: { createdAt: "desc" },
          take: 12,
          include: {
            actor: { select: { fullName: true, email: true } },
            examination: { select: { title: true, code: true } }
          }
        })
      ]);

      const now = new Date();
      const upcoming = exams.filter((e) => e.startTime > now && !["CANCELLED", "ARCHIVED"].includes(e.status));
      const completedEvals = evaluations.filter((e) => e.finalTotalScore !== null);
      const scores = completedEvals.map((e) => e.finalTotalScore as number);
      const avgScore = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : 0;

      const bands = new Map<string, number>([
        ["Distinguished", 0],
        ["Proficient", 0],
        ["Competent", 0],
        ["Not yet competent", 0]
      ]);
      for (const e of completedEvals) {
        if (e.performanceBand) bands.set(e.performanceBand, (bands.get(e.performanceBand) || 0) + 1);
      }

      const criterionStats = new Map<string, { sum: number; count: number; weight: number }>();
      for (const c of NSCT_CRITERIA) {
        criterionStats.set(c.code, { sum: 0, count: 0, weight: c.weight });
      }
      for (const ev of completedEvals) {
        if (Array.isArray(ev.criteriaScores)) {
          for (const c of ev.criteriaScores as Array<{ code?: string; marks?: number }>) {
            if (c.code && typeof c.marks === "number") {
              const entry = criterionStats.get(c.code);
              if (entry) {
                entry.sum += c.marks;
                entry.count++;
              }
            }
          }
        }
      }

      res.json({
        totalExaminations: exams.length,
        upcomingExaminations: upcoming.length,
        publishedExaminations: exams.filter((e) => ["PUBLISHED", "LIVE", "SCHEDULED"].includes(e.status)).length,
        draftExaminations: exams.filter((e) => e.status === "DRAFT").length,
        totalStudents,
        eligibleStudents: registrations.filter((r) => r.eligible).length,
        registeredStudents: registrations.filter((r) => r.registered).length,
        startedAttempts: attempts.length,
        completedAttempts: attempts.filter((a) => ["SUBMITTED", "EXPIRED"].includes(a.status)).length,
        absentCount: attempts.filter((a) => a.status === "ABSENT").length,
        evaluationsPending: evaluations.filter((e) => ["PENDING", "IN_PROGRESS", "FAILED"].includes(e.evaluationStatus)).length,
        resultsPublished: exams.filter((e) => e.status === "RESULTS_PUBLISHED").length,
        averageScore: avgScore,
        highestScore: scores.length ? Math.max(...scores) : 0,
        lowestScore: scores.length ? Math.min(...scores) : 0,
        bandDistribution: Array.from(bands, ([band, count]) => ({ band, count })),
        criterionAverages: Array.from(criterionStats, ([code, st]) => ({
          code,
          average: st.count ? Math.round((st.sum / st.count) * 10) / 10 : 0,
          weight: st.weight,
          percentage: st.count && st.weight ? Math.round((st.sum / st.count / st.weight) * 100) : 0
        })),
        recentAuditLogs: auditLogs,
        groqConfigured: isGroqConfigured()
      });
    } catch (error) {
      next(error);
    }
  });

  // ==========================
  // ADMIN: PREVIEW ELIGIBILITY
  // ==========================
  router.post("/admin/nsct-examinations/preview-eligibility", authenticate, adminOnly, async (req, res, next) => {
    const parsed = eligibilitySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid eligibility rules" });
    try {
      const profiles = await prisma.studentProfile.findMany({
        include: {
          user: { select: { email: true, fullName: true, active: true } },
          degreeProgram: { select: { name: true } },
          university: { select: { name: true } }
        }
      });
      const matched = profiles.filter((p) =>
        p.user.active &&
        matchesEligibility(
          {
            email: p.user.email,
            currentSemester: p.currentSemester,
            degreeProgramName: p.degreeProgram?.name || "",
            universityName: p.university?.name || ""
          },
          parsed.data
        )
      );
      res.json({
        eligibleCount: matched.length,
        sample: matched.slice(0, 10).map((m) => ({
          id: m.id,
          fullName: m.user.fullName,
          email: m.user.email,
          semester: m.currentSemester,
          programme: m.degreeProgram?.name || ""
        }))
      });
    } catch (error) {
      next(error);
    }
  });

  // ==========================
  // ADMIN: LIST & CREATE EXAMS
  // ==========================
  router.get("/admin/nsct-examinations", authenticate, adminOnly, async (_req, res, next) => {
    try {
      const exams = await prisma.nsctExamination.findMany({
        orderBy: { scheduledDate: "asc" },
        include: {
          scenarioPool: {
            include: { scenario: { select: { id: true, title: true, category: true, difficulty: true, status: true } } }
          },
          _count: { select: { registrations: true, attempts: true } }
        }
      });
      res.json(exams);
    } catch (error) {
      next(error);
    }
  });

  const examPayloadSchema = z.object({
    title: z.string().trim().min(3).max(160),
    code: z.string().trim().max(40).optional(),
    description: z.string().trim().max(2000).optional().default(""),
    academicYear: z.coerce.number().int().min(2025).max(2035).default(2027),
    sittingType: z.enum(["JANUARY_MAIN", "SECOND_SITTING"]).default("JANUARY_MAIN"),
    category: z.string().trim().max(120).optional().default("National Skill Competency Test"),
    academicSession: z.string().trim().max(60).optional().default("2026-2027"),
    instructions: z.string().trim().max(4000).optional().default(""),
    scheduledDate: z.string().datetime(),
    reportingStart: z.string().datetime(),
    checkInDeadline: z.string().datetime(),
    startTime: z.string().datetime(),
    timezone: z.string().trim().default("Asia/Karachi"),
    registrationStart: z.string().datetime().nullable().optional(),
    registrationEnd: z.string().datetime().nullable().optional(),
    resultsExpectedAt: z.string().datetime().nullable().optional(),
    partADurationMin: z.coerce.number().int().min(10).max(240).default(120),
    partBDurationMin: z.coerce.number().int().min(10).max(120).default(30),
    durationOverrideReason: z.string().trim().max(500).optional(),
    paperFormVersion: z.string().trim().max(40).default("Form-A"),
    partABlueprint: z
      .object({
        subjects: z.array(z.object({ subjectId: z.string(), questionCount: z.coerce.number().int().min(1) })).default([])
      })
      .optional(),
    eligibilityRules: eligibilitySchema.default({
      mode: "ALL_ELIGIBLE",
      semesters: [7, 8],
      disciplines: [],
      universities: [],
      emails: []
    }),
    scenarioIds: z.array(z.string().min(1)).default([])
  });

  router.post("/admin/nsct-examinations", authenticate, adminOnly, async (req, res, next) => {
    const parsed = examPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid examination schedule data", details: parsed.error.flatten() });
    }
    try {
      const user = (req as AuthedRequest).user;
      const d = parsed.data;
      const totalDurationMin = d.partADurationMin + d.partBDurationMin;
      const startTime = new Date(d.startTime);
      const endTime = new Date(startTime.getTime() + totalDurationMin * 60_000);
      const reportingStart = new Date(d.reportingStart);
      const checkInDeadline = new Date(d.checkInDeadline);

      let code = d.code?.trim() || "";
      if (code) {
        const existingCode = await prisma.nsctExamination.findUnique({ where: { code }, select: { id: true } });
        if (existingCode) {
          return res.status(409).json({
            error: `Examination code "${code}" already exists. Please choose a different code or leave it blank to auto-generate.`
          });
        }
      } else {
        const prefix = `NSCT-${d.academicYear}-${d.sittingType === "JANUARY_MAIN" ? "JAN" : "SEC"}`;
        for (let attempt = 0; attempt < 10; attempt++) {
          const candidate = `${prefix}-${randomInt(1000, 9999)}`;
          const exists = await prisma.nsctExamination.findUnique({ where: { code: candidate }, select: { id: true } });
          if (!exists) {
            code = candidate;
            break;
          }
        }
        if (!code) {
          code = `${prefix}-${Date.now().toString().slice(-6)}`;
        }
      }

      // Check overlapping exams on same date
      const overlapping = await prisma.nsctExamination.findMany({
        where: {
          status: { notIn: ["CANCELLED", "ARCHIVED"] },
          startTime: { lt: endTime },
          endTime: { gt: startTime }
        },
        select: { id: true, title: true, code: true }
      });

      const profiles = await prisma.studentProfile.findMany({
        include: {
          user: { select: { email: true, active: true } },
          degreeProgram: { select: { name: true } },
          university: { select: { name: true } }
        }
      });
      const eligibleProfiles = profiles.filter(
        (p) =>
          p.user.active &&
          matchesEligibility(
            {
              email: p.user.email,
              currentSemester: p.currentSemester,
              degreeProgramName: p.degreeProgram?.name || "",
              universityName: p.university?.name || ""
            },
            d.eligibilityRules
          )
      );

      const created = await prisma.$transaction(async (tx) => {
        const exam = await tx.nsctExamination.create({
          data: {
            title: d.title,
            code,
            description: d.description,
            academicYear: d.academicYear,
            sittingType: d.sittingType as NsctSittingType,
            category: d.category,
            academicSession: d.academicSession,
            instructions: d.instructions,
            scheduledDate: new Date(d.scheduledDate),
            reportingStart,
            checkInDeadline,
            startTime,
            endTime,
            timezone: d.timezone,
            registrationStart: d.registrationStart ? new Date(d.registrationStart) : null,
            registrationEnd: d.registrationEnd ? new Date(d.registrationEnd) : null,
            resultsExpectedAt: d.resultsExpectedAt ? new Date(d.resultsExpectedAt) : null,
            partADurationMin: d.partADurationMin,
            partBDurationMin: d.partBDurationMin,
            totalDurationMin,
            durationOverrideReason: d.durationOverrideReason || null,
            paperFormVersion: d.paperFormVersion,
            partABlueprint: (d.partABlueprint || { subjects: [] }) as unknown as object,
            eligibilityRules: d.eligibilityRules as unknown as object,
            createdById: user.id,
            scenarioPool: {
              create: [...new Set(d.scenarioIds)].map((scenarioId) => ({ scenarioId }))
            },
            registrations: {
              create: eligibleProfiles.map((p) => ({
                profileId: p.id,
                eligible: true,
                registered: false
              }))
            }
          },
          include: {
            scenarioPool: {
              include: { scenario: { select: { id: true, title: true, category: true, difficulty: true, status: true } } }
            },
            _count: { select: { registrations: true, attempts: true } }
          }
        });

        await tx.nsctExaminationAuditLog.create({
          data: {
            examinationId: exam.id,
            actorId: user.id,
            action: "EXAM_CREATED",
            newValue: { code: exam.code, totalDurationMin, eligibleCount: eligibleProfiles.length },
            reason: "Created NSCT examination schedule"
          }
        });
        return exam;
      });

      res.status(201).json({
        examination: created,
        conflictWarning: overlapping.length
          ? `Overlaps with existing examination(s): ${overlapping.map((o) => `${o.title} (${o.code})`).join(", ")}`
          : null
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/admin/nsct-examinations/:examId/publish", authenticate, adminOnly, async (req, res, next) => {
    try {
      const examId = String(req.params.examId);
      const user = (req as AuthedRequest).user;
      const exam = await prisma.nsctExamination.findUnique({
        where: { id: examId },
        include: {
          scenarioPool: { include: { scenario: true } },
          registrations: { where: { eligible: true }, select: { id: true } }
        }
      });
      if (!exam) return res.status(404).json({ error: "Examination not found" });

      const approvedScenarios = exam.scenarioPool.filter((p) => p.scenario.status === "PUBLISHED");
      const checks = [
        { label: "Examination title & code present", ok: Boolean(exam.title && exam.code) },
        { label: "Valid timeline (reporting <= check-in <= start < end)", ok: exam.reportingStart <= exam.checkInDeadline && exam.checkInDeadline <= exam.startTime && exam.startTime < exam.endTime },
        { label: "At least one approved Part B scenario in pool", ok: approvedScenarios.length >= 1 },
        { label: "Groq AI integration configured", ok: isGroqConfigured() }
      ];
      const failed = checks.filter((c) => !c.ok);
      if (failed.length) {
        return res.status(400).json({
          error: `Cannot publish NSCT examination: ${failed.map((f) => f.label).join("; ")}`,
          checks
        });
      }

      const now = new Date();
      const targetStatus: NsctExamStatus = exam.startTime > now ? "SCHEDULED" : "PUBLISHED";

      const updated = await prisma.$transaction(async (tx) => {
        const saved = await tx.nsctExamination.update({
          where: { id: exam.id },
          data: { status: targetStatus, publishedAt: now }
        });
        await tx.nsctExaminationAuditLog.create({
          data: {
            examinationId: exam.id,
            actorId: user.id,
            action: "EXAM_PUBLISHED",
            previousValue: { status: exam.status },
            newValue: { status: targetStatus },
            reason: "Published NSCT examination"
          }
        });
        return saved;
      });

      await createNotificationsForExam(
        prisma,
        exam.id,
        "EXAM_PUBLISHED",
        `NSCT Examination Scheduled: ${exam.title}`,
        `Scheduled for ${exam.startTime.toISOString()} (${exam.timezone}). Confirm your registration in My NSCT Examinations.`
      );

      res.json(updated);
    } catch (error) {
      next(error);
    }
  });

  router.post("/admin/nsct-examinations/:examId/cancel", authenticate, adminOnly, async (req, res, next) => {
    const schema = z.object({ reason: z.string().trim().min(5).max(500) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "A cancellation reason (min 5 chars) is required" });
    try {
      const examId = String(req.params.examId);
      const user = (req as AuthedRequest).user;
      const existing = await prisma.nsctExamination.findUnique({ where: { id: examId } });
      if (!existing) return res.status(404).json({ error: "Examination not found" });

      const updated = await prisma.$transaction(async (tx) => {
        const saved = await tx.nsctExamination.update({
          where: { id: examId },
          data: { status: "CANCELLED" }
        });
        await tx.nsctExaminationAuditLog.create({
          data: {
            examinationId: examId,
            actorId: user.id,
            action: "EXAM_CANCELLED",
            previousValue: { status: existing.status },
            newValue: { status: "CANCELLED" },
            reason: parsed.data.reason
          }
        });
        return saved;
      });

      await createNotificationsForExam(
        prisma,
        examId,
        "EXAM_CANCELLED",
        `Examination Cancelled: ${existing.title}`,
        `Reason: ${parsed.data.reason}`
      );
      res.json(updated);
    } catch (error) {
      next(error);
    }
  });

  router.post("/admin/nsct-examinations/:examId/duplicate", authenticate, adminOnly, async (req, res, next) => {
    try {
      const examId = String(req.params.examId);
      const user = (req as AuthedRequest).user;
      const src = await prisma.nsctExamination.findUnique({
        where: { id: examId },
        include: { scenarioPool: true, registrations: true }
      });
      if (!src) return res.status(404).json({ error: "Examination not found" });

      const copy = await prisma.nsctExamination.create({
        data: {
          title: `${src.title} (Copy)`,
          code: `${src.code}-COPY-${randomInt(100, 999)}`,
          description: src.description,
          academicYear: src.academicYear,
          sittingType: src.sittingType === "JANUARY_MAIN" ? "SECOND_SITTING" : src.sittingType,
          category: src.category,
          academicSession: src.academicSession,
          instructions: src.instructions,
          scheduledDate: src.scheduledDate,
          reportingStart: src.reportingStart,
          checkInDeadline: src.checkInDeadline,
          startTime: src.startTime,
          endTime: src.endTime,
          timezone: src.timezone,
          registrationStart: src.registrationStart,
          registrationEnd: src.registrationEnd,
          resultsExpectedAt: src.resultsExpectedAt,
          partADurationMin: src.partADurationMin,
          partBDurationMin: src.partBDurationMin,
          totalDurationMin: src.totalDurationMin,
          paperFormVersion: src.paperFormVersion === "Form-A" ? "Form-B" : `${src.paperFormVersion}-2`,
          partABlueprint: src.partABlueprint as object,
          eligibilityRules: src.eligibilityRules as object,
          status: "DRAFT",
          createdById: user.id,
          scenarioPool: {
            create: src.scenarioPool.map((p) => ({ scenarioId: p.scenarioId }))
          },
          registrations: {
            create: src.registrations.map((r) => ({ profileId: r.profileId, eligible: r.eligible, registered: false }))
          }
        }
      });
      res.status(201).json(copy);
    } catch (error) {
      next(error);
    }
  });

  // ==========================
  // ADMIN: LIVE MONITOR & TIME EXTENSION
  // ==========================
  router.get("/admin/nsct-examinations/:examId/monitor", authenticate, adminOnly, async (req, res, next) => {
    try {
      const examId = String(req.params.examId);
      const [registrations, attempts] = await Promise.all([
        prisma.nsctExaminationRegistration.findMany({
          where: { examinationId: examId },
          include: {
            profile: {
              include: {
                user: { select: { fullName: true, email: true } },
                degreeProgram: { select: { name: true } }
              }
            }
          }
        }),
        prisma.nsctSittingAttempt.findMany({
          where: { examinationId: examId },
          include: {
            profile: {
              include: {
                user: { select: { fullName: true, email: true } },
                degreeProgram: { select: { name: true } }
              }
            },
            assignedScenario: { select: { title: true, category: true } },
            evaluation: { select: { evaluationStatus: true, finalTotalScore: true, performanceBand: true } }
          },
          orderBy: { startedAt: "desc" }
        })
      ]);
      res.json({ registrations, attempts });
    } catch (error) {
      next(error);
    }
  });

  router.post("/admin/nsct-examinations/attempts/:attemptId/extend-time", authenticate, adminOnly, async (req, res, next) => {
    const schema = z.object({
      extraMinutes: z.coerce.number().int().min(1).max(120),
      reason: z.string().trim().min(5).max(500)
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Provide extraMinutes (1-120) and a reason (min 5 chars)" });
    try {
      const attemptId = String(req.params.attemptId);
      const user = (req as AuthedRequest).user;
      const attempt = await prisma.nsctSittingAttempt.findUnique({ where: { id: attemptId } });
      if (!attempt) return res.status(404).json({ error: "Attempt not found" });

      const addMs = parsed.data.extraMinutes * 60_000;
      const prevDeadline =
        attempt.status === "PART_A_IN_PROGRESS" ? attempt.partADeadlineAt : attempt.partBDeadlineAt;
      const newDeadline = prevDeadline ? new Date(prevDeadline.getTime() + addMs) : null;

      const updated = await prisma.$transaction(async (tx) => {
        const saved = await tx.nsctSittingAttempt.update({
          where: { id: attempt.id },
          data: {
            extraTimeMinutes: { increment: parsed.data.extraMinutes },
            ...(attempt.status === "PART_A_IN_PROGRESS" && newDeadline ? { partADeadlineAt: newDeadline } : {}),
            ...(attempt.status === "PART_B_IN_PROGRESS" && newDeadline ? { partBDeadlineAt: newDeadline } : {})
          }
        });
        await tx.nsctExaminationAuditLog.create({
          data: {
            examinationId: attempt.examinationId,
            attemptId: attempt.id,
            actorId: user.id,
            action: "TIME_EXTENSION",
            previousValue: { extraTimeMinutes: attempt.extraTimeMinutes, deadline: prevDeadline },
            newValue: { extraTimeMinutes: saved.extraTimeMinutes, deadline: newDeadline },
            reason: parsed.data.reason
          }
        });
        return saved;
      });
      res.json(updated);
    } catch (error) {
      next(error);
    }
  });

  // ==========================
  // ADMIN: EVALUATIONS, MODERATION & RESULTS PUBLICATION
  // ==========================
  router.get("/admin/nsct-examinations/:examId/evaluations", authenticate, adminOnly, async (req, res, next) => {
    try {
      const examId = String(req.params.examId);
      const attempts = await prisma.nsctSittingAttempt.findMany({
        where: { examinationId: examId, status: { in: ["SUBMITTED", "EXPIRED"] } },
        include: {
          profile: {
            include: {
              user: { select: { fullName: true, email: true } },
              degreeProgram: { select: { name: true } },
              university: { select: { name: true } }
            }
          },
          assignedScenario: { select: { title: true, category: true } },
          evaluation: true
        },
        orderBy: { submittedAt: "desc" }
      });
      res.json(attempts);
    } catch (error) {
      next(error);
    }
  });

  router.post("/admin/nsct-examinations/attempts/:attemptId/evaluate", authenticate, adminOnly, async (req, res, next) => {
    try {
      const attemptId = String(req.params.attemptId);
      const evaluation = await runNsctPartBEvaluation(prisma, attemptId);
      res.json(evaluation);
    } catch (error) {
      next(error);
    }
  });

  router.post("/admin/nsct-examinations/attempts/:attemptId/moderate", authenticate, adminOnly, async (req, res, next) => {
    const schema = z.object({
      finalTotalScore: z.coerce.number().min(0).max(100),
      reason: z.string().trim().min(5).max(1000),
      approve: z.boolean().default(true)
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Score (0-100) and moderation reason are required" });
    try {
      const attemptId = String(req.params.attemptId);
      const user = (req as AuthedRequest).user;
      const attempt = await prisma.nsctSittingAttempt.findUnique({
        where: { id: attemptId },
        include: { evaluation: true }
      });
      if (!attempt?.evaluation) return res.status(404).json({ error: "Evaluation record not found" });

      const newScore = Math.round(parsed.data.finalTotalScore * 100) / 100;
      const newBand = computePerformanceBand(newScore);

      const updated = await prisma.$transaction(async (tx) => {
        const saved = await tx.nsctPartBEvaluation.update({
          where: { id: attempt.evaluation!.id },
          data: {
            finalTotalScore: newScore,
            performanceBand: newBand,
            moderatorId: user.id,
            moderationReason: parsed.data.reason,
            moderatedAt: new Date(),
            evaluationStatus: parsed.data.approve ? "APPROVED" : "MODERATED"
          }
        });
        await tx.nsctExaminationAuditLog.create({
          data: {
            examinationId: attempt.examinationId,
            attemptId: attempt.id,
            actorId: user.id,
            action: "EVALUATION_MODERATED",
            previousValue: { finalTotalScore: attempt.evaluation!.finalTotalScore },
            newValue: { finalTotalScore: newScore, band: newBand },
            reason: parsed.data.reason
          }
        });
        return saved;
      });
      res.json(updated);
    } catch (error) {
      next(error);
    }
  });

  router.post("/admin/nsct-examinations/:examId/publish-results", authenticate, adminOnly, async (req, res, next) => {
    try {
      const examId = String(req.params.examId);
      const user = (req as AuthedRequest).user;
      const now = new Date();
      await prisma.$transaction(async (tx) => {
        await tx.nsctPartBEvaluation.updateMany({
          where: {
            attempt: { examinationId: examId },
            evaluationStatus: { in: ["COMPLETED", "MODERATED", "APPROVED"] }
          },
          data: { evaluationStatus: "PUBLISHED", publishedAt: now }
        });
        await tx.nsctExamination.update({
          where: { id: examId },
          data: { status: "RESULTS_PUBLISHED", resultsPublishedAt: now }
        });
        await tx.nsctExaminationAuditLog.create({
          data: {
            examinationId: examId,
            actorId: user.id,
            action: "RESULTS_PUBLISHED",
            reason: "Administrator published examination results"
          }
        });
      });

      await createNotificationsForExam(
        prisma,
        examId,
        "RESULTS_PUBLISHED",
        "NSCT Examination Results Published",
        "Your NSCT examination results and criterion-level feedback are now available."
      );
      res.json({ publishedAt: now.toISOString() });
    } catch (error) {
      next(error);
    }
  });

  // ==========================
  // STUDENT: MY NSCT EXAMINATIONS & REGISTRATION
  // ==========================
  router.get("/nsct-examinations", authenticate, studentOnly, async (req, res, next) => {
    try {
      const user = (req as AuthedRequest).user;
      const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id } });
      if (!profile) return res.status(404).json({ error: "Student profile not found" });

      const [registrations, notifications] = await Promise.all([
        prisma.nsctExaminationRegistration.findMany({
          where: {
            profileId: profile.id,
            examination: { status: { in: ["SCHEDULED", "PUBLISHED", "LIVE", "COMPLETED", "EVALUATING", "RESULTS_READY", "RESULTS_PUBLISHED"] } }
          },
          include: {
            examination: {
              include: {
                attempts: {
                  where: { profileId: profile.id },
                  orderBy: { attemptNumber: "desc" },
                  include: {
                    evaluation: {
                      select: {
                        evaluationStatus: true,
                        finalTotalScore: true,
                        performanceBand: true,
                        publishedAt: true
                      }
                    }
                  }
                }
              }
            }
          },
          orderBy: { examination: { startTime: "asc" } }
        }),
        prisma.nsctNotification.findMany({
          where: { profileId: profile.id },
          orderBy: { createdAt: "desc" },
          take: 15
        })
      ]);

      const now = Date.now();
      const items = registrations.map((r) => {
        const ex = r.examination;
        const latestAttempt = ex.attempts[0] || null;
        let studentStatus = "Eligible";
        if (!r.eligible) studentStatus = "Not Eligible";
        else if (latestAttempt?.evaluation?.evaluationStatus === "PUBLISHED") studentStatus = "Result Published";
        else if (latestAttempt && ["SUBMITTED", "EXPIRED"].includes(latestAttempt.status)) {
          studentStatus = latestAttempt.evaluation?.evaluationStatus === "COMPLETED" ? "Completed" : "Evaluation Pending";
        } else if (latestAttempt && ["PART_A_IN_PROGRESS", "PART_B_IN_PROGRESS"].includes(latestAttempt.status)) {
          studentStatus = "In Progress";
        } else if (!r.registered) studentStatus = "Registration Pending";
        else if (now >= ex.startTime.getTime() && now <= ex.endTime.getTime()) studentStatus = "Ready to Start";
        else if (now > ex.endTime.getTime()) studentStatus = "Absent";
        else studentStatus = "Registered";

        return {
          examinationId: ex.id,
          title: ex.title,
          code: ex.code,
          description: ex.description,
          sittingType: ex.sittingType,
          academicYear: ex.academicYear,
          scheduledDate: ex.scheduledDate,
          reportingStart: ex.reportingStart,
          checkInDeadline: ex.checkInDeadline,
          startTime: ex.startTime,
          endTime: ex.endTime,
          timezone: ex.timezone,
          partADurationMin: ex.partADurationMin,
          partBDurationMin: ex.partBDurationMin,
          totalDurationMin: ex.totalDurationMin,
          instructions: ex.instructions,
          examStatus: ex.status,
          eligible: r.eligible,
          registered: r.registered,
          studentStatus,
          attemptId: latestAttempt?.id || null,
          evaluation:
            latestAttempt?.evaluation?.evaluationStatus === "PUBLISHED" ? latestAttempt.evaluation : null
        };
      });

      res.json({ examinations: items, notifications });
    } catch (error) {
      next(error);
    }
  });

  router.post("/nsct-examinations/:examId/register", authenticate, studentOnly, async (req, res, next) => {
    try {
      const examId = String(req.params.examId);
      const user = (req as AuthedRequest).user;
      const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id } });
      if (!profile) return res.status(404).json({ error: "Student profile not found" });

      const reg = await prisma.nsctExaminationRegistration.findUnique({
        where: { examinationId_profileId: { examinationId: examId, profileId: profile.id } },
        include: { examination: true }
      });
      if (!reg || !reg.eligible) {
        return res.status(403).json({ error: "You are not eligible for this examination" });
      }
      if (reg.registered) {
        return res.json(reg);
      }

      const now = new Date();
      if (reg.examination.registrationEnd && now > reg.examination.registrationEnd) {
        return res.status(403).json({ error: "Registration window has closed" });
      }

      const updated = await prisma.nsctExaminationRegistration.update({
        where: { id: reg.id },
        data: { registered: true, registeredAt: now }
      });
      await prisma.nsctNotification.createMany({
        data: [{
          examinationId: examId,
          profileId: profile.id,
          type: "REGISTRATION_CONFIRMED",
          title: `Registration Confirmed: ${reg.examination.title}`,
          message: `You are registered for ${reg.examination.code}.`
        }],
        skipDuplicates: true
      });
      res.json(updated);
    } catch (error) {
      next(error);
    }
  });

  // ==========================
  // STUDENT: SITTING EXECUTION ENGINE (PART A -> PART B)
  // ==========================
  router.post("/nsct-examinations/:examId/start", authenticate, studentOnly, async (req, res, next) => {
    try {
      const examId = String(req.params.examId);
      const user = (req as AuthedRequest).user;
      const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id } });
      if (!profile) return res.status(404).json({ error: "Student profile not found" });

      const attempt = await prisma.$transaction(async (tx) => {
        const reg = await tx.nsctExaminationRegistration.findUnique({
          where: { examinationId_profileId: { examinationId: examId, profileId: profile.id } },
          include: { examination: true }
        });
        if (!reg || !reg.eligible || !reg.registered) {
          throw Object.assign(new Error("You must be eligible and registered before starting this examination"), { statusCode: 403 });
        }
        const ex = reg.examination;
        if (!["SCHEDULED", "PUBLISHED", "LIVE"].includes(ex.status)) {
          throw Object.assign(new Error("Examination is not currently active"), { statusCode: 403 });
        }

        const existing = await tx.nsctSittingAttempt.findFirst({
          where: { examinationId: examId, profileId: profile.id },
          orderBy: { attemptNumber: "desc" }
        });
        if (existing) {
          if (["SUBMITTED", "EXPIRED"].includes(existing.status)) {
            throw Object.assign(new Error("You have already completed this examination"), { statusCode: 409 });
          }
          return existing;
        }

        const now = new Date();
        if (now < ex.startTime) {
          throw Object.assign(new Error("Examination has not started yet"), { statusCode: 403 });
        }
        if (now > ex.endTime) {
          throw Object.assign(new Error("Examination window has closed"), { statusCode: 403 });
        }

        // Load Part A MCQs if configured in partABlueprint
        const bp = ex.partABlueprint as { subjects?: Array<{ subjectId: string; questionCount: number }> } | null;
        const partAQuestionIds: string[] = [];
        if (bp?.subjects?.length) {
          for (const item of bp.subjects) {
            const available = await tx.question.findMany({
              where: { subjectId: item.subjectId, verificationStatus: "PUBLISHED" },
              select: { id: true }
            });
            partAQuestionIds.push(...shuffle(available.map((q) => q.id)).slice(0, item.questionCount));
          }
        }

        const partADeadlineAt = new Date(now.getTime() + ex.partADurationMin * 60_000);
        return tx.nsctSittingAttempt.create({
          data: {
            examinationId: ex.id,
            profileId: profile.id,
            attemptNumber: 1,
            status: "PART_A_IN_PROGRESS",
            startedAt: now,
            partAStartedAt: now,
            partADeadlineAt,
            partAQuestions: partAQuestionIds as unknown as object,
            partAAnswers: {}
          }
        });
      });

      res.status(201).json({ attemptId: attempt.id });
    } catch (error) {
      next(error);
    }
  });

  async function transitionAttemptToPartB(prismaClient: PrismaClient, attemptId: string) {
    return prismaClient.$transaction(async (tx) => {
      const attempt = await tx.nsctSittingAttempt.findUnique({
        where: { id: attemptId },
        include: {
          examination: {
            include: { scenarioPool: { include: { scenario: true } } }
          }
        }
      });
      if (!attempt) throw Object.assign(new Error("Attempt not found"), { statusCode: 404 });
      if (attempt.status !== "PART_A_IN_PROGRESS") return attempt;

      // Score Part A MCQs
      const qIds = Array.isArray(attempt.partAQuestions) ? (attempt.partAQuestions as string[]) : [];
      const ansMap = (attempt.partAAnswers as Record<string, string>) || {};
      let partAScore: number | null = null;
      if (qIds.length > 0) {
        const questions = await tx.question.findMany({
          where: { id: { in: qIds } },
          include: { options: true }
        });
        let correct = 0;
        for (const q of questions) {
          const chosen = ansMap[q.id];
          if (chosen && q.options.some((o) => o.id === chosen && o.isCorrect)) correct++;
        }
        partAScore = Math.round((correct / qIds.length) * 1000) / 10;
      }

      // Assign one approved Part B scenario (persisted & immutable for this attempt)
      let scenarioId = attempt.assignedScenarioId;
      if (!scenarioId) {
        const approved = attempt.examination.scenarioPool
          .map((p) => p.scenario)
          .filter((s) => s.status === "PUBLISHED");
        if (!approved.length) {
          throw Object.assign(new Error("No approved Part B scenarios available"), { statusCode: 409 });
        }
        scenarioId = approved[randomInt(0, approved.length)].id;
      }

      const now = new Date();
      const partBDeadlineAt = new Date(now.getTime() + attempt.examination.partBDurationMin * 60_000);
      return tx.nsctSittingAttempt.update({
        where: { id: attempt.id },
        data: {
          status: "PART_B_IN_PROGRESS",
          partACompletedAt: now,
          partAScore,
          assignedScenarioId: scenarioId,
          partBStartedAt: now,
          partBDeadlineAt
        }
      });
    });
  }

  router.get("/nsct-examinations/attempts/:attemptId", authenticate, studentOnly, async (req, res, next) => {
    try {
      const attemptId = String(req.params.attemptId);
      const user = (req as AuthedRequest).user;
      const profile = await prisma.studentProfile.findUnique({
        where: { userId: user.id },
        include: { degreeProgram: { select: { name: true } } }
      });
      if (!profile) return res.status(404).json({ error: "Student profile not found" });

      let attempt = await prisma.nsctSittingAttempt.findFirst({
        where: { id: attemptId, profileId: profile.id },
        include: { examination: true, assignedScenario: true }
      });
      if (!attempt) return res.status(404).json({ error: "Attempt not found" });

      const now = Date.now();
      if (attempt.status === "PART_A_IN_PROGRESS" && now >= attempt.partADeadlineAt.getTime()) {
        await transitionAttemptToPartB(prisma, attempt.id);
        attempt = (await prisma.nsctSittingAttempt.findUnique({
          where: { id: attempt.id },
          include: { examination: true, assignedScenario: true }
        }))!;
      }

      let partAQuestionsPayload: Array<{
        id: string;
        subject: string;
        statement: string;
        options: Array<{ id: string; label: string; text: string }>;
      }> = [];

      if (attempt.status === "PART_A_IN_PROGRESS" && Array.isArray(attempt.partAQuestions)) {
        const qIds = attempt.partAQuestions as string[];
        if (qIds.length > 0) {
          const qs = await prisma.question.findMany({
            where: { id: { in: qIds } },
            include: { subject: { select: { name: true } }, options: { select: { id: true, label: true, text: true } } }
          });
          const byId = new Map(qs.map((q) => [q.id, q]));
          partAQuestionsPayload = qIds.flatMap((id) => {
            const q = byId.get(id);
            return q
              ? [{
                  id: q.id,
                  subject: q.subject.name,
                  statement: q.statement,
                  options: q.options
                }]
              : [];
          });
        }
      }

      const activeDeadline =
        attempt.status === "PART_A_IN_PROGRESS"
          ? attempt.partADeadlineAt
          : attempt.status === "PART_B_IN_PROGRESS"
            ? attempt.partBDeadlineAt
            : null;

      res.json({
        attemptId: attempt.id,
        status: attempt.status,
        serverNow: new Date().toISOString(),
        deadlineAt: activeDeadline?.toISOString() || null,
        remainingSeconds: activeDeadline ? Math.max(0, Math.ceil((activeDeadline.getTime() - Date.now()) / 1000)) : 0,
        examination: {
          id: attempt.examination.id,
          title: attempt.examination.title,
          code: attempt.examination.code,
          instructions: attempt.examination.instructions,
          partADurationMin: attempt.examination.partADurationMin,
          partBDurationMin: attempt.examination.partBDurationMin
        },
        studentDiscipline: profile.degreeProgram?.name || "Computing",
        partAQuestions: partAQuestionsPayload,
        partAAnswers: attempt.partAAnswers || {},
        draftPrompt: attempt.draftPrompt,
        scenario:
          attempt.status === "PART_B_IN_PROGRESS" && attempt.assignedScenario
            ? {
                id: attempt.assignedScenario.id,
                title: attempt.assignedScenario.title,
                category: attempt.assignedScenario.category,
                difficulty: attempt.assignedScenario.difficulty,
                problemDescription: attempt.assignedScenario.problemDescription,
                backgroundInfo: attempt.assignedScenario.backgroundInfo,
                realWorldContext: attempt.assignedScenario.realWorldContext,
                stakeholders: attempt.assignedScenario.stakeholders,
                availableData: attempt.assignedScenario.availableData,
                constraints: attempt.assignedScenario.constraints
              }
            : null
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch("/nsct-examinations/attempts/:attemptId/part-a", authenticate, studentOnly, async (req, res, next) => {
    const schema = z.object({ answers: z.record(z.string(), z.string()) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid Part A answers" });
    try {
      const attemptId = String(req.params.attemptId);
      const user = (req as AuthedRequest).user;
      const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id } });
      if (!profile) return res.status(404).json({ error: "Student profile not found" });

      const attempt = await prisma.nsctSittingAttempt.findFirst({ where: { id: attemptId, profileId: profile.id } });
      if (!attempt) return res.status(404).json({ error: "Attempt not found" });
      if (attempt.status !== "PART_A_IN_PROGRESS") return res.status(409).json({ error: "Part A is locked" });

      await prisma.nsctSittingAttempt.update({
        where: { id: attempt.id },
        data: { partAAnswers: parsed.data.answers as unknown as object }
      });
      res.json({ savedAt: new Date().toISOString() });
    } catch (error) {
      next(error);
    }
  });

  router.post("/nsct-examinations/attempts/:attemptId/transition-part-b", authenticate, studentOnly, async (req, res, next) => {
    try {
      const attemptId = String(req.params.attemptId);
      const user = (req as AuthedRequest).user;
      const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id } });
      if (!profile) return res.status(404).json({ error: "Student profile not found" });

      const attempt = await prisma.nsctSittingAttempt.findFirst({ where: { id: attemptId, profileId: profile.id } });
      if (!attempt) return res.status(404).json({ error: "Attempt not found" });

      const updated = await transitionAttemptToPartB(prisma, attempt.id);
      res.json({ status: updated.status, partBDeadlineAt: updated.partBDeadlineAt });
    } catch (error) {
      next(error);
    }
  });

  router.patch("/nsct-examinations/attempts/:attemptId/part-b/draft", authenticate, studentOnly, async (req, res, next) => {
    const schema = z.object({ draftPrompt: z.string().max(40_000) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid draft payload" });
    try {
      const attemptId = String(req.params.attemptId);
      const user = (req as AuthedRequest).user;
      const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id } });
      if (!profile) return res.status(404).json({ error: "Student profile not found" });

      const attempt = await prisma.nsctSittingAttempt.findFirst({ where: { id: attemptId, profileId: profile.id } });
      if (!attempt) return res.status(404).json({ error: "Attempt not found" });
      if (attempt.status !== "PART_B_IN_PROGRESS") return res.status(409).json({ error: "Part B is not active" });

      await prisma.nsctSittingAttempt.update({
        where: { id: attempt.id },
        data: { draftPrompt: parsed.data.draftPrompt, wordCount: countWords(parsed.data.draftPrompt) }
      });
      res.json({ savedAt: new Date().toISOString() });
    } catch (error) {
      next(error);
    }
  });

  router.post("/nsct-examinations/attempts/:attemptId/submit", authenticate, studentOnly, async (req, res, next) => {
    const schema = z.object({
      promptText: z.string().max(40_000).optional(),
      autoSubmittedOnTimeout: z.boolean().optional().default(false)
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid submission" });
    try {
      const attemptId = String(req.params.attemptId);
      const user = (req as AuthedRequest).user;
      const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id } });
      if (!profile) return res.status(404).json({ error: "Student profile not found" });

      const attempt = await prisma.nsctSittingAttempt.findFirst({ where: { id: attemptId, profileId: profile.id } });
      if (!attempt) return res.status(404).json({ error: "Attempt not found" });
      if (["SUBMITTED", "EXPIRED"].includes(attempt.status)) {
        return res.status(409).json({ error: "Examination already submitted" });
      }
      if (attempt.status !== "PART_B_IN_PROGRESS") {
        return res.status(409).json({ error: "Part B has not started yet" });
      }

      const now = new Date();
      const deadline = attempt.partBDeadlineAt?.getTime() || now.getTime();
      const expired = now.getTime() > deadline + 15_000;
      const finalPrompt = (parsed.data.promptText ?? attempt.draftPrompt ?? "").trim();

      await prisma.nsctSittingAttempt.update({
        where: { id: attempt.id },
        data: {
          status: expired ? "EXPIRED" : "SUBMITTED",
          draftPrompt: finalPrompt,
          submittedPrompt: finalPrompt,
          wordCount: countWords(finalPrompt),
          partBCompletedAt: now,
          submittedAt: now
        }
      });

      const evaluation = finalPrompt
        ? await runNsctPartBEvaluation(prisma, attempt.id)
        : await prisma.nsctPartBEvaluation.upsert({
            where: { attemptId: attempt.id },
            update: {},
            create: {
              attemptId: attempt.id,
              evaluationStatus: "FAILED",
              errorMessage: "Empty prompt submitted"
            }
          });

      res.status(201).json({
        attemptId: attempt.id,
        status: expired ? "EXPIRED" : "SUBMITTED",
        evaluationStatus: evaluation.evaluationStatus
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/nsct-examinations/attempts/:attemptId/result", authenticate, studentOnly, async (req, res, next) => {
    try {
      const attemptId = String(req.params.attemptId);
      const user = (req as AuthedRequest).user;
      const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id } });
      if (!profile) return res.status(404).json({ error: "Student profile not found" });

      const attempt = await prisma.nsctSittingAttempt.findFirst({
        where: { id: attemptId, profileId: profile.id },
        include: {
          examination: {
            select: { title: true, code: true, sittingType: true, academicYear: true, status: true }
          },
          assignedScenario: { select: { title: true, category: true, difficulty: true } },
          evaluation: true
        }
      });
      if (!attempt) return res.status(404).json({ error: "Attempt not found" });

      const published = attempt.evaluation?.evaluationStatus === "PUBLISHED";
      res.json({
        attemptId: attempt.id,
        examination: attempt.examination,
        scenario: attempt.assignedScenario,
        partAScore: attempt.partAScore,
        submittedAt: attempt.submittedAt,
        evaluationStatus: attempt.evaluation?.evaluationStatus || "PENDING",
        published,
        evaluation: published
          ? {
              finalTotalScore: attempt.evaluation!.finalTotalScore,
              performanceBand: attempt.evaluation!.performanceBand,
              criteriaScores: attempt.evaluation!.criteriaScores,
              graduateAttributeAttainment: attempt.evaluation!.graduateAttributeAttainment,
              moderationReason: attempt.evaluation!.moderationReason
            }
          : null
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
