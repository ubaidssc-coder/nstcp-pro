import { randomInt } from "node:crypto";
import express from "express";
import {
  PrismaClient,
  PromptAssessmentStatus,
  PromptScenarioDifficulty,
  PromptScenarioStatus,
  ScenarioAssignmentStrategy
} from "@prisma/client";
import { z } from "zod";
import {
  evaluatePromptWithGroq,
  generatePromptImprovementWithGroq,
  generateScenarioWithGroq,
  getGroqModel,
  isGroqConfigured
} from "../groq.js";
import {
  computeGrade,
  PROMPT_EVALUATION_SYSTEM_PROMPT,
  RUBRIC_DIMENSIONS,
  RUBRIC_NAME,
  RUBRIC_VERSION
} from "../promptRubric.js";

type AuthUser = { id: string; role: string; email: string };
type AuthedRequest = express.Request & { user: AuthUser };

type Deps = {
  prisma: PrismaClient;
  authenticate: express.RequestHandler;
  adminOnly: express.RequestHandler;
  studentOnly: express.RequestHandler;
};

async function ensureActiveRubric(prisma: PrismaClient) {
  return prisma.evaluationRubricVersion.upsert({
    where: { version: RUBRIC_VERSION },
    update: { active: true },
    create: {
      version: RUBRIC_VERSION,
      name: RUBRIC_NAME,
      dimensions: RUBRIC_DIMENSIONS as unknown as object,
      totalMarks: 100,
      systemPrompt: PROMPT_EVALUATION_SYSTEM_PROMPT,
      active: true
    }
  });
}

function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.ceil(trimmed.length / 4));
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function sanitizeScenarioForStudent(scenario: {
  id: string;
  title: string;
  category: string;
  difficulty: PromptScenarioDifficulty;
  problemDescription: string;
  backgroundInfo: string;
  realWorldContext: string;
  stakeholders: string;
  availableData: string;
  constraints: string;
}) {
  return {
    id: scenario.id,
    title: scenario.title,
    category: scenario.category,
    difficulty: scenario.difficulty,
    problemDescription: scenario.problemDescription,
    backgroundInfo: scenario.backgroundInfo,
    realWorldContext: scenario.realWorldContext,
    stakeholders: scenario.stakeholders,
    availableData: scenario.availableData,
    constraints: scenario.constraints
  };
}

function pickScenarioBalanced<
  T extends { id: string; category: string; difficulty: PromptScenarioDifficulty }
>(
  pool: T[],
  strategy: ScenarioAssignmentStrategy,
  usageCounts: Map<string, number>
): T {
  if (pool.length === 1) return pool[0];

  if (strategy === "CATEGORY_BALANCED") {
    const categoryTotals = new Map<string, number>();
    for (const item of pool) {
      categoryTotals.set(
        item.category,
        (categoryTotals.get(item.category) || 0) + (usageCounts.get(item.id) || 0)
      );
    }
    const minCatCount = Math.min(...pool.map((i) => categoryTotals.get(i.category) || 0));
    const candidates = pool.filter((i) => (categoryTotals.get(i.category) || 0) === minCatCount);
    return candidates[randomInt(0, candidates.length)];
  }

  if (strategy === "DIFFICULTY_BALANCED") {
    const diffTotals = new Map<string, number>();
    for (const item of pool) {
      diffTotals.set(
        item.difficulty,
        (diffTotals.get(item.difficulty) || 0) + (usageCounts.get(item.id) || 0)
      );
    }
    const minDiffCount = Math.min(...pool.map((i) => diffTotals.get(i.difficulty) || 0));
    const candidates = pool.filter((i) => (diffTotals.get(i.difficulty) || 0) === minDiffCount);
    return candidates[randomInt(0, candidates.length)];
  }

  return pool[randomInt(0, pool.length)];
}

async function runEvaluationForSubmission(
  prisma: PrismaClient,
  submissionId: string,
  rubricVersionId: string
) {
  const submission = await prisma.studentPromptSubmission.findUnique({
    where: { id: submissionId },
    include: {
      attempt: {
        include: {
          scenario: true
        }
      }
    }
  });
  if (!submission) throw new Error("Submission not found");

  const evaluationRecord = await prisma.aIEvaluation.upsert({
    where: { submissionId: submission.id },
    update: { status: "EVALUATING", errorMessage: null, rubricVersionId },
    create: {
      submissionId: submission.id,
      rubricVersionId,
      status: "EVALUATING",
      maximumMarks: 100
    }
  });

  try {
    const scenario = submission.attempt.scenario;
    const { evaluation, model } = await evaluatePromptWithGroq({
      scenarioTitle: scenario.title,
      category: scenario.category,
      difficulty: scenario.difficulty,
      problemDescription: scenario.problemDescription,
      backgroundInfo: scenario.backgroundInfo,
      realWorldContext: scenario.realWorldContext,
      stakeholders: scenario.stakeholders,
      availableData: scenario.availableData,
      constraints: scenario.constraints,
      expectedChallenges: scenario.expectedChallenges,
      evaluationExpectations: scenario.evaluationExpectations,
      submittedPrompt: submission.promptText
    });

    return await prisma.aIEvaluation.update({
      where: { id: evaluationRecord.id },
      data: {
        status: "COMPLETED",
        modelUsed: model,
        aiTotalScore: evaluation.total_score,
        finalTotalScore: evaluation.total_score,
        maximumMarks: evaluation.maximum_marks,
        percentage: evaluation.percentage,
        overallGrade: evaluation.overall_grade,
        evaluationSummary: evaluation.evaluation_summary,
        dimensions: evaluation.dimensions as unknown as object,
        overallStrengths: evaluation.overall_strengths as unknown as object,
        overallWeaknesses: evaluation.overall_weaknesses as unknown as object,
        priorityImprovements: evaluation.priority_improvements as unknown as object,
        missingElements: evaluation.missing_critical_elements as unknown as object,
        recommendedSteps: evaluation.recommended_next_steps as unknown as object,
        errorMessage: null,
        evaluatedAt: new Date()
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Groq evaluation failed";
    return await prisma.aIEvaluation.update({
      where: { id: evaluationRecord.id },
      data: {
        status: "FAILED",
        errorMessage: message.slice(0, 500)
      }
    });
  }
}

export function createPromptAssessmentRouter({
  prisma,
  authenticate,
  adminOnly,
  studentOnly
}: Deps) {
  const router = express.Router();

  // ==========================
  // ADMIN: OVERVIEW ANALYTICS
  // ==========================
  router.get("/admin/prompt-assessments/overview", authenticate, adminOnly, async (_req, res, next) => {
    try {
      const [assessments, scenarios, attempts, evaluations] = await Promise.all([
        prisma.promptAssessment.findMany({
          include: { _count: { select: { attempts: true } } }
        }),
        prisma.promptScenario.findMany({
          select: { id: true, title: true, category: true, status: true }
        }),
        prisma.studentAssessmentAttempt.findMany({
          select: { id: true, assessmentId: true, scenarioId: true, status: true }
        }),
        prisma.aIEvaluation.findMany({
          include: {
            submission: {
              include: {
                attempt: {
                  select: {
                    assessmentId: true,
                    scenarioId: true
                  }
                }
              }
            }
          }
        })
      ]);

      const completed = evaluations.filter((e) => e.status === "COMPLETED" && e.finalTotalScore !== null);
      const pending = evaluations.filter((e) => e.status === "PENDING" || e.status === "EVALUATING" || e.status === "FAILED");
      const scores = completed.map((e) => e.finalTotalScore as number);
      const averageScore = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : 0;
      const highestScore = scores.length ? Math.max(...scores) : 0;
      const lowestScore = scores.length ? Math.min(...scores) : 0;

      const buckets = [
        { range: "0-39", count: 0 },
        { range: "40-59", count: 0 },
        { range: "60-74", count: 0 },
        { range: "75-89", count: 0 },
        { range: "90-100", count: 0 }
      ];
      for (const s of scores) {
        if (s < 40) buckets[0].count++;
        else if (s < 60) buckets[1].count++;
        else if (s < 75) buckets[2].count++;
        else if (s < 90) buckets[3].count++;
        else buckets[4].count++;
      }

      const dimensionTotals = new Map<string, { sum: number; count: number; max: number }>();
      for (const spec of RUBRIC_DIMENSIONS) {
        dimensionTotals.set(spec.name, { sum: 0, count: 0, max: spec.maximumMarks });
      }
      for (const ev of completed) {
        if (Array.isArray(ev.dimensions)) {
          for (const d of ev.dimensions as Array<{ name?: string; awarded_marks?: number }>) {
            if (d?.name && typeof d.awarded_marks === "number") {
              const entry = dimensionTotals.get(d.name);
              if (entry) {
                entry.sum += d.awarded_marks;
                entry.count++;
              }
            }
          }
        }
      }

      const dimensionAverages = Array.from(dimensionTotals, ([name, stat]) => ({
        name,
        average: stat.count ? Math.round((stat.sum / stat.count) * 10) / 10 : 0,
        maximumMarks: stat.max,
        percentage: stat.count && stat.max ? Math.round((stat.sum / stat.count / stat.max) * 100) : 0
      }));

      const assessmentParticipation = assessments.map((a) => {
        const evalScores = completed
          .filter((e) => e.submission.attempt.assessmentId === a.id)
          .map((e) => e.finalTotalScore as number);
        return {
          title: a.title,
          attempts: a._count.attempts,
          averageScore: evalScores.length
            ? Math.round((evalScores.reduce((x, y) => x + y, 0) / evalScores.length) * 10) / 10
            : 0
        };
      });

      const scenarioPerformance = scenarios.map((sc) => {
        const scAttempts = attempts.filter((at) => at.scenarioId === sc.id).length;
        const evalScores = completed
          .filter((e) => e.submission.attempt.scenarioId === sc.id)
          .map((e) => e.finalTotalScore as number);
        return {
          title: sc.title,
          category: sc.category,
          attempts: scAttempts,
          averageScore: evalScores.length
            ? Math.round((evalScores.reduce((x, y) => x + y, 0) / evalScores.length) * 10) / 10
            : 0
        };
      }).filter((item) => item.attempts > 0);

      res.json({
        totalAssessments: assessments.length,
        publishedAssessments: assessments.filter((a) => a.status === "PUBLISHED" || a.status === "ACTIVE").length,
        draftAssessments: assessments.filter((a) => a.status === "DRAFT").length,
        totalScenarios: scenarios.length,
        publishedScenarios: scenarios.filter((s) => s.status === "PUBLISHED").length,
        totalAttempts: attempts.length,
        pendingEvaluations: pending.length,
        completedEvaluations: completed.length,
        averageScore,
        highestScore,
        lowestScore,
        scoreDistribution: buckets,
        dimensionAverages,
        assessmentParticipation,
        scenarioPerformance,
        groqConfigured: isGroqConfigured(),
        groqModel: getGroqModel()
      });
    } catch (error) {
      next(error);
    }
  });

  // ==========================
  // ADMIN: SCENARIO MANAGEMENT
  // ==========================
  const scenarioSchema = z.object({
    title: z.string().trim().min(3).max(160),
    category: z.string().trim().min(2).max(80),
    difficulty: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]),
    problemDescription: z.string().trim().min(10).max(5000),
    backgroundInfo: z.string().trim().max(5000).optional().default(""),
    realWorldContext: z.string().trim().max(5000).optional().default(""),
    stakeholders: z.string().trim().max(3000).optional().default(""),
    availableData: z.string().trim().max(3000).optional().default(""),
    constraints: z.string().trim().max(3000).optional().default(""),
    expectedChallenges: z.string().trim().max(3000).optional().default(""),
    evaluationExpectations: z.string().trim().max(5000).optional().default(""),
    aiGenerated: z.boolean().optional().default(false),
    status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).optional().default("DRAFT")
  });

  router.get("/admin/prompt-scenarios", authenticate, adminOnly, async (_req, res, next) => {
    try {
      const scenarios = await prisma.promptScenario.findMany({
        orderBy: { updatedAt: "desc" },
        include: {
          _count: { select: { assessmentPools: true, assignedAttempts: true } }
        }
      });
      res.json(scenarios);
    } catch (error) {
      next(error);
    }
  });

  router.post("/admin/prompt-scenarios", authenticate, adminOnly, async (req, res, next) => {
    const parsed = scenarioSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid scenario data", details: parsed.error.flatten() });
    }
    try {
      const user = (req as AuthedRequest).user;
      const scenario = await prisma.promptScenario.create({
        data: {
          ...parsed.data,
          createdById: user.id
        }
      });
      res.status(201).json(scenario);
    } catch (error) {
      next(error);
    }
  });

  router.patch("/admin/prompt-scenarios/:scenarioId", authenticate, adminOnly, async (req, res, next) => {
    const parsed = scenarioSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid scenario update", details: parsed.error.flatten() });
    }
    try {
      const scenarioId = String(req.params.scenarioId);
      const updated = await prisma.promptScenario.update({
        where: { id: scenarioId },
        data: parsed.data
      });
      res.json(updated);
    } catch (error) {
      next(error);
    }
  });

  router.delete("/admin/prompt-scenarios/:scenarioId", authenticate, adminOnly, async (req, res, next) => {
    try {
      const scenarioId = String(req.params.scenarioId);
      const count = await prisma.studentAssessmentAttempt.count({ where: { scenarioId } });
      if (count > 0) {
        return res.status(409).json({
          error: "This scenario has already been assigned to student attempts. Archive it instead."
        });
      }
      await prisma.promptScenario.delete({ where: { id: scenarioId } });
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  router.post("/admin/prompt-scenarios/generate", authenticate, adminOnly, async (req, res, next) => {
    const schema = z.object({
      category: z.string().trim().min(2).max(80),
      difficulty: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]),
      targetStudentLevel: z.string().trim().min(2).max(120).default("Undergraduate Computing"),
      learningObjectives: z.string().trim().min(3).max(500),
      complexity: z.string().trim().min(2).max(120).default("Multi-stakeholder real-world problem"),
      durationMinutes: z.coerce.number().int().min(10).max(180).default(30),
      saveAsDraft: z.boolean().optional().default(true)
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid scenario generation parameters", details: parsed.error.flatten() });
    }
    try {
      const generated = await generateScenarioWithGroq(parsed.data);
      if (!parsed.data.saveAsDraft) {
        return res.json({
          ...generated,
          category: parsed.data.category,
          difficulty: parsed.data.difficulty,
          aiGenerated: true,
          status: "DRAFT"
        });
      }
      const user = (req as AuthedRequest).user;
      const creator = await prisma.user.findUnique({ where: { id: user.id }, select: { id: true } });
      const saved = await prisma.promptScenario.create({
        data: {
          ...generated,
          category: parsed.data.category,
          difficulty: parsed.data.difficulty,
          aiGenerated: true,
          status: PromptScenarioStatus.DRAFT,
          createdById: creator?.id ?? null
        }
      });
      res.status(201).json(saved);
    } catch (error) {
      next(error);
    }
  });

  // ==========================
  // ADMIN: ASSESSMENT MANAGEMENT
  // ==========================
  const assessmentSchema = z.object({
    title: z.string().trim().min(3).max(160),
    description: z.string().trim().max(2000).optional().default(""),
    instructions: z.string().trim().max(4000).optional().default(""),
    durationMinutes: z.coerce.number().int().min(5).max(240).default(30),
    totalMarks: z.coerce.number().int().min(10).max(100).default(100),
    assignmentStrategy: z.enum(["RANDOM", "CATEGORY_BALANCED", "DIFFICULTY_BALANCED"]).default("RANDOM"),
    startAt: z.string().datetime().nullable().optional(),
    endAt: z.string().datetime().nullable().optional(),
    maxAttempts: z.coerce.number().int().min(1).max(10).default(1),
    allowLateSubmission: z.boolean().optional().default(false),
    resultVisibility: z.enum(["IMMEDIATE", "AFTER_REVIEW"]).optional().default("IMMEDIATE"),
    scenarioIds: z.array(z.string().min(1)).default([])
  });

  router.get("/admin/prompt-assessments", authenticate, adminOnly, async (_req, res, next) => {
    try {
      const assessments = await prisma.promptAssessment.findMany({
        orderBy: { updatedAt: "desc" },
        include: {
          scenarioPool: {
            include: {
              scenario: { select: { id: true, title: true, category: true, difficulty: true, status: true } }
            }
          },
          _count: { select: { attempts: true } }
        }
      });
      res.json(assessments);
    } catch (error) {
      next(error);
    }
  });

  router.post("/admin/prompt-assessments", authenticate, adminOnly, async (req, res, next) => {
    const parsed = assessmentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid assessment configuration", details: parsed.error.flatten() });
    }
    try {
      const user = (req as AuthedRequest).user;
      const uniqueScenarioIds = [...new Set(parsed.data.scenarioIds)];
      const created = await prisma.promptAssessment.create({
        data: {
          title: parsed.data.title,
          description: parsed.data.description,
          instructions: parsed.data.instructions,
          durationMinutes: parsed.data.durationMinutes,
          totalMarks: parsed.data.totalMarks,
          assignmentStrategy: parsed.data.assignmentStrategy,
          startAt: parsed.data.startAt ? new Date(parsed.data.startAt) : null,
          endAt: parsed.data.endAt ? new Date(parsed.data.endAt) : null,
          maxAttempts: parsed.data.maxAttempts,
          allowLateSubmission: parsed.data.allowLateSubmission,
          resultVisibility: parsed.data.resultVisibility,
          status: PromptAssessmentStatus.DRAFT,
          createdById: user.id,
          scenarioPool: {
            create: uniqueScenarioIds.map((scenarioId) => ({ scenarioId }))
          }
        },
        include: {
          scenarioPool: {
            include: { scenario: { select: { id: true, title: true, category: true, difficulty: true, status: true } } }
          },
          _count: { select: { attempts: true } }
        }
      });
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  });

  router.patch("/admin/prompt-assessments/:assessmentId", authenticate, adminOnly, async (req, res, next) => {
    const parsed = assessmentSchema.extend({
      status: z.enum(["DRAFT", "SCHEDULED", "PUBLISHED", "ACTIVE", "CLOSED", "ARCHIVED"]).optional()
    }).partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid assessment update", details: parsed.error.flatten() });
    }
    try {
      const assessmentId = String(req.params.assessmentId);
      const existing = await prisma.promptAssessment.findUnique({
        where: { id: assessmentId },
        include: { _count: { select: { attempts: true } } }
      });
      if (!existing) return res.status(404).json({ error: "Assessment not found" });

      if (
        (existing.status === "ACTIVE" || existing.status === "PUBLISHED") &&
        existing._count.attempts > 0 &&
        (parsed.data.durationMinutes !== undefined || parsed.data.totalMarks !== undefined || parsed.data.scenarioIds !== undefined)
      ) {
        return res.status(409).json({
          error: "Active assessments with student attempts cannot change duration, marks, or scenario pool. Close or archive first."
        });
      }

      const { scenarioIds, startAt, endAt, ...rest } = parsed.data;
      const updated = await prisma.$transaction(async (tx) => {
        if (scenarioIds !== undefined) {
          await tx.assessmentScenarioPool.deleteMany({ where: { assessmentId } });
          const uniqueIds = [...new Set(scenarioIds)];
          if (uniqueIds.length) {
            await tx.assessmentScenarioPool.createMany({
              data: uniqueIds.map((scenarioId) => ({ assessmentId, scenarioId }))
            });
          }
        }
        return tx.promptAssessment.update({
          where: { id: assessmentId },
          data: {
            ...rest,
            ...(startAt !== undefined ? { startAt: startAt ? new Date(startAt) : null } : {}),
            ...(endAt !== undefined ? { endAt: endAt ? new Date(endAt) : null } : {})
          },
          include: {
            scenarioPool: {
              include: { scenario: { select: { id: true, title: true, category: true, difficulty: true, status: true } } }
            },
            _count: { select: { attempts: true } }
          }
        });
      });
      res.json(updated);
    } catch (error) {
      next(error);
    }
  });

  router.post("/admin/prompt-assessments/:assessmentId/publish", authenticate, adminOnly, async (req, res, next) => {
    try {
      const assessmentId = String(req.params.assessmentId);
      const assessment = await prisma.promptAssessment.findUnique({
        where: { id: assessmentId },
        include: {
          scenarioPool: { include: { scenario: true } }
        }
      });
      if (!assessment) return res.status(404).json({ error: "Assessment not found" });

      const approvedPool = assessment.scenarioPool.filter((p) => p.scenario.status === "PUBLISHED");
      const checks = [
        { label: "Assessment title & duration configured", ok: assessment.title.trim().length >= 3 && assessment.durationMinutes >= 5 },
        { label: "Valid total marks (100)", ok: assessment.totalMarks === 100 },
        { label: "At least one approved (published) scenario in pool", ok: approvedPool.length >= 1 },
        { label: "Groq AI integration configured (GROQ_API_KEY)", ok: isGroqConfigured() }
      ];
      const failed = checks.filter((c) => !c.ok);
      if (failed.length > 0) {
        return res.status(400).json({
          error: `Cannot publish assessment: ${failed.map((f) => f.label).join("; ")}`,
          checks
        });
      }

      await ensureActiveRubric(prisma);
      const now = new Date();
      const targetStatus =
        assessment.startAt && assessment.startAt > now
          ? PromptAssessmentStatus.SCHEDULED
          : PromptAssessmentStatus.PUBLISHED;

      const published = await prisma.promptAssessment.update({
        where: { id: assessmentId },
        data: { status: targetStatus },
        include: {
          scenarioPool: {
            include: { scenario: { select: { id: true, title: true, category: true, difficulty: true, status: true } } }
          },
          _count: { select: { attempts: true } }
        }
      });
      res.json(published);
    } catch (error) {
      next(error);
    }
  });

  // ==========================
  // ADMIN: EVALUATIONS & OVERSIGHT
  // ==========================
  router.get("/admin/prompt-evaluations", authenticate, adminOnly, async (req, res, next) => {
    try {
      const assessmentId = typeof req.query.assessmentId === "string" ? req.query.assessmentId : "";
      const status = typeof req.query.status === "string" ? req.query.status : "";
      const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";

      const submissions = await prisma.studentPromptSubmission.findMany({
        where: {
          ...(assessmentId ? { attempt: { assessmentId } } : {}),
          ...(status ? { evaluation: { status: status as "PENDING" | "EVALUATING" | "COMPLETED" | "FAILED" } } : {})
        },
        include: {
          attempt: {
            include: {
              assessment: { select: { id: true, title: true } },
              scenario: { select: { id: true, title: true, category: true, difficulty: true } },
              profile: {
                include: {
                  user: { select: { fullName: true, email: true } },
                  degreeProgram: { select: { name: true } }
                }
              }
            }
          },
          evaluation: {
            include: {
              rubricVersion: { select: { version: true } },
              auditLogs: {
                include: { actor: { select: { fullName: true, email: true } } },
                orderBy: { createdAt: "desc" }
              }
            }
          }
        },
        orderBy: { submittedAt: "desc" }
      });

      const filtered = search
        ? submissions.filter((s) => {
            const name = s.attempt.profile.user.fullName.toLowerCase();
            const email = s.attempt.profile.user.email.toLowerCase();
            return name.includes(search) || email.includes(search);
          })
        : submissions;

      res.json(filtered);
    } catch (error) {
      next(error);
    }
  });

  router.post("/admin/prompt-evaluations/:submissionId/reevaluate", authenticate, adminOnly, async (req, res, next) => {
    try {
      const submissionId = String(req.params.submissionId);
      const user = (req as AuthedRequest).user;
      const existing = await prisma.aIEvaluation.findUnique({ where: { submissionId } });
      const rubric = await ensureActiveRubric(prisma);
      const updated = await runEvaluationForSubmission(prisma, submissionId, rubric.id);

      await prisma.evaluationAuditLog.create({
        data: {
          evaluationId: updated.id,
          actorId: user.id,
          action: "REEVALUATE",
          previousAiScore: existing?.aiTotalScore ?? null,
          previousFinalScore: existing?.finalTotalScore ?? null,
          newFinalScore: updated.finalTotalScore ?? null,
          reason: "Administrator triggered AI reevaluation"
        }
      });

      res.json(updated);
    } catch (error) {
      next(error);
    }
  });

  router.patch("/admin/prompt-evaluations/:submissionId/override", authenticate, adminOnly, async (req, res, next) => {
    const schema = z.object({
      finalTotalScore: z.coerce.number().min(0).max(100),
      reason: z.string().trim().min(5, "A reason is required when overriding marks").max(1000),
      examinerComments: z.string().trim().max(2000).optional(),
      resultsPublished: z.boolean().optional()
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid override data" });
    }
    try {
      const submissionId = String(req.params.submissionId);
      const user = (req as AuthedRequest).user;
      const existing = await prisma.aIEvaluation.findUnique({ where: { submissionId } });
      if (!existing) return res.status(404).json({ error: "Evaluation record not found" });

      const newScore = Math.round(parsed.data.finalTotalScore * 10) / 10;
      const percentage = Math.round((newScore / existing.maximumMarks) * 1000) / 10;

      const updated = await prisma.$transaction(async (tx) => {
        const saved = await tx.aIEvaluation.update({
          where: { id: existing.id },
          data: {
            finalTotalScore: newScore,
            percentage,
            overallGrade: computeGrade(percentage),
            ...(parsed.data.examinerComments !== undefined ? { examinerComments: parsed.data.examinerComments } : {}),
            ...(parsed.data.resultsPublished !== undefined ? { resultsPublished: parsed.data.resultsPublished } : {})
          }
        });
        await tx.evaluationAuditLog.create({
          data: {
            evaluationId: existing.id,
            actorId: user.id,
            action: "MARK_OVERRIDE",
            previousAiScore: existing.aiTotalScore,
            previousFinalScore: existing.finalTotalScore,
            newFinalScore: newScore,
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
  // STUDENT: ASSESSMENTS & WORKSPACE
  // ==========================
  router.get("/prompt-assessments", authenticate, studentOnly, async (req, res, next) => {
    try {
      const user = (req as AuthedRequest).user;
      const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id } });
      if (!profile) return res.status(404).json({ error: "Student profile not found" });

      const assessments = await prisma.promptAssessment.findMany({
        where: { status: { in: ["PUBLISHED", "ACTIVE", "SCHEDULED"] } },
        include: {
          attempts: {
            where: { profileId: profile.id },
            orderBy: { attemptNumber: "desc" },
            include: {
              submission: {
                include: {
                  evaluation: {
                    select: {
                      status: true,
                      finalTotalScore: true,
                      maximumMarks: true,
                      overallGrade: true,
                      resultsPublished: true
                    }
                  }
                }
              }
            }
          }
        },
        orderBy: { createdAt: "desc" }
      });

      res.json(
        assessments.map((a) => ({
          id: a.id,
          title: a.title,
          description: a.description,
          instructions: a.instructions,
          durationMinutes: a.durationMinutes,
          totalMarks: a.totalMarks,
          startAt: a.startAt,
          endAt: a.endAt,
          maxAttempts: a.maxAttempts,
          allowLateSubmission: a.allowLateSubmission,
          status: a.status,
          attempts: a.attempts.map((at) => ({
            id: at.id,
            attemptNumber: at.attemptNumber,
            status: at.status,
            startedAt: at.startedAt,
            deadlineAt: at.deadlineAt,
            submittedAt: at.submittedAt,
            evaluation: at.submission?.evaluation || null
          }))
        }))
      );
    } catch (error) {
      next(error);
    }
  });

  router.post("/prompt-assessments/:assessmentId/start", authenticate, studentOnly, async (req, res, next) => {
    try {
      const assessmentId = String(req.params.assessmentId);
      const user = (req as AuthedRequest).user;
      const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id } });
      if (!profile) return res.status(404).json({ error: "Student profile not found" });

      const result = await prisma.$transaction(async (tx) => {
        const assessment = await tx.promptAssessment.findUnique({
          where: { id: assessmentId },
          include: {
            scenarioPool: {
              include: { scenario: true }
            }
          }
        });
        if (!assessment || !["PUBLISHED", "ACTIVE"].includes(assessment.status)) {
          throw Object.assign(new Error("This assessment is not currently available"), { statusCode: 404 });
        }

        const now = new Date();
        if (assessment.startAt && now < assessment.startAt) {
          throw Object.assign(new Error("This assessment has not started yet"), { statusCode: 403 });
        }

        const existingAttempts = await tx.studentAssessmentAttempt.findMany({
          where: { assessmentId, profileId: profile.id },
          include: { scenario: true },
          orderBy: { attemptNumber: "desc" }
        });

        const inProgress = existingAttempts.find((a) => a.status === "IN_PROGRESS");
        if (inProgress) {
          return { assessment, attempt: inProgress, scenario: inProgress.scenario };
        }

        if (assessment.endAt && now > assessment.endAt && !assessment.allowLateSubmission) {
          throw Object.assign(new Error("This assessment's availability window has closed"), { statusCode: 403 });
        }

        if (existingAttempts.length >= assessment.maxAttempts) {
          throw Object.assign(new Error("You have reached the maximum number of attempts for this assessment"), { statusCode: 409 });
        }

        const eligiblePool = assessment.scenarioPool
          .map((p) => p.scenario)
          .filter((s) => s.status === "PUBLISHED");
        if (!eligiblePool.length) {
          throw Object.assign(new Error("No approved scenarios are available for this assessment"), { statusCode: 409 });
        }

        const assignedCounts = await tx.studentAssessmentAttempt.groupBy({
          by: ["scenarioId"],
          where: { assessmentId },
          _count: { _all: true }
        });
        const usageMap = new Map(assignedCounts.map((c) => [c.scenarioId, c._count._all]));
        const chosenScenario = pickScenarioBalanced(eligiblePool, assessment.assignmentStrategy, usageMap);

        const startedAt = new Date();
        const deadlineAt = new Date(startedAt.getTime() + assessment.durationMinutes * 60_000);
        const attempt = await tx.studentAssessmentAttempt.create({
          data: {
            assessmentId,
            profileId: profile.id,
            scenarioId: chosenScenario.id,
            attemptNumber: existingAttempts.length + 1,
            startedAt,
            deadlineAt
          }
        });
        return { assessment, attempt, scenario: chosenScenario };
      });

      res.status(201).json({
        attemptId: result.attempt.id,
        attemptNumber: result.attempt.attemptNumber,
        status: result.attempt.status,
        startedAt: result.attempt.startedAt,
        deadlineAt: result.attempt.deadlineAt,
        draftPrompt: result.attempt.draftPrompt,
        assessment: {
          id: result.assessment.id,
          title: result.assessment.title,
          description: result.assessment.description,
          instructions: result.assessment.instructions,
          durationMinutes: result.assessment.durationMinutes,
          totalMarks: result.assessment.totalMarks,
          allowLateSubmission: result.assessment.allowLateSubmission
        },
        scenario: sanitizeScenarioForStudent(result.scenario)
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch("/prompt-assessments/attempts/:attemptId/draft", authenticate, studentOnly, async (req, res, next) => {
    const schema = z.object({ draftPrompt: z.string().max(40_000) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid draft payload" });

    try {
      const attemptId = String(req.params.attemptId);
      const user = (req as AuthedRequest).user;
      const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id } });
      if (!profile) return res.status(404).json({ error: "Student profile not found" });

      const attempt = await prisma.studentAssessmentAttempt.findFirst({
        where: { id: attemptId, profileId: profile.id }
      });
      if (!attempt) return res.status(404).json({ error: "Attempt not found" });
      if (attempt.status !== "IN_PROGRESS") return res.status(409).json({ error: "Attempt has already been submitted" });

      await prisma.studentAssessmentAttempt.update({
        where: { id: attempt.id },
        data: { draftPrompt: parsed.data.draftPrompt }
      });
      res.json({ savedAt: new Date().toISOString() });
    } catch (error) {
      next(error);
    }
  });

  router.post("/prompt-assessments/attempts/:attemptId/submit", authenticate, studentOnly, async (req, res, next) => {
    const schema = z.object({
      promptText: z.string().max(40_000).optional(),
      autoSubmittedOnTimeout: z.boolean().optional().default(false)
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid submission payload" });

    try {
      const attemptId = String(req.params.attemptId);
      const user = (req as AuthedRequest).user;
      const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id } });
      if (!profile) return res.status(404).json({ error: "Student profile not found" });

      const attempt = await prisma.studentAssessmentAttempt.findFirst({
        where: { id: attemptId, profileId: profile.id },
        include: { assessment: true, submission: true }
      });
      if (!attempt) return res.status(404).json({ error: "Attempt not found" });
      if (attempt.status !== "IN_PROGRESS" || attempt.submission) {
        return res.status(409).json({ error: "This attempt has already been submitted" });
      }

      const now = new Date();
      const graceMs = 15_000;
      const pastDeadline = now.getTime() > attempt.deadlineAt.getTime() + graceMs;
      if (pastDeadline && !attempt.assessment.allowLateSubmission && !parsed.data.autoSubmittedOnTimeout) {
        return res.status(403).json({ error: "Deadline has passed and late submissions are not permitted" });
      }

      const finalPrompt = (parsed.data.promptText ?? attempt.draftPrompt ?? "").trim();
      if (!finalPrompt) {
        return res.status(400).json({ error: "Cannot submit an empty prompt. Please write your prompt before submitting." });
      }

      const finalStatus = pastDeadline && !attempt.assessment.allowLateSubmission ? "EXPIRED" : "SUBMITTED";
      const submission = await prisma.$transaction(async (tx) => {
        await tx.studentAssessmentAttempt.update({
          where: { id: attempt.id },
          data: {
            status: finalStatus,
            draftPrompt: finalPrompt,
            submittedAt: now
          }
        });
        return tx.studentPromptSubmission.create({
          data: {
            attemptId: attempt.id,
            promptText: finalPrompt,
            wordCount: countWords(finalPrompt),
            charCount: finalPrompt.length,
            tokenEstimate: estimateTokens(finalPrompt),
            isLate: pastDeadline,
            submittedAt: now
          }
        });
      });

      const rubric = await ensureActiveRubric(prisma);
      const evaluation = await runEvaluationForSubmission(prisma, submission.id, rubric.id);

      res.status(201).json({
        attemptId: attempt.id,
        submissionId: submission.id,
        status: finalStatus,
        evaluationStatus: evaluation.status,
        errorMessage: evaluation.errorMessage
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/prompt-assessments/attempts/:attemptId/result", authenticate, studentOnly, async (req, res, next) => {
    try {
      const attemptId = String(req.params.attemptId);
      const user = (req as AuthedRequest).user;
      const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id } });
      if (!profile) return res.status(404).json({ error: "Student profile not found" });

      const attempt = await prisma.studentAssessmentAttempt.findFirst({
        where: { id: attemptId, profileId: profile.id },
        include: {
          assessment: { select: { id: true, title: true, totalMarks: true, resultVisibility: true } },
          scenario: true,
          submission: {
            include: {
              evaluation: {
                include: { rubricVersion: { select: { version: true, name: true } } }
              }
            }
          }
        }
      });
      if (!attempt || !attempt.submission) {
        return res.status(404).json({ error: "Submission not found" });
      }

      res.json({
        attemptId: attempt.id,
        assessment: attempt.assessment,
        scenario: sanitizeScenarioForStudent(attempt.scenario),
        submittedAt: attempt.submission.submittedAt,
        promptText: attempt.submission.promptText,
        wordCount: attempt.submission.wordCount,
        charCount: attempt.submission.charCount,
        tokenEstimate: attempt.submission.tokenEstimate,
        evaluation: attempt.submission.evaluation
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/prompt-assessments/attempts/:attemptId/improvement", authenticate, studentOnly, async (req, res, next) => {
    try {
      const attemptId = String(req.params.attemptId);
      const user = (req as AuthedRequest).user;
      const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id } });
      if (!profile) return res.status(404).json({ error: "Student profile not found" });

      const attempt = await prisma.studentAssessmentAttempt.findFirst({
        where: { id: attemptId, profileId: profile.id },
        include: {
          scenario: true,
          submission: { include: { evaluation: true } }
        }
      });
      const evaluation = attempt?.submission?.evaluation;
      if (!attempt?.submission || !evaluation) {
        return res.status(404).json({ error: "Evaluation not found" });
      }
      if (evaluation.improvementSuggestion) {
        return res.json(evaluation.improvementSuggestion);
      }

      const weaknesses = Array.isArray(evaluation.overallWeaknesses)
        ? (evaluation.overallWeaknesses as string[])
        : [];
      const improvement = await generatePromptImprovementWithGroq({
        scenarioTitle: attempt.scenario.title,
        problemDescription: attempt.scenario.problemDescription,
        constraints: attempt.scenario.constraints,
        submittedPrompt: attempt.submission.promptText,
        weaknesses
      });

      await prisma.aIEvaluation.update({
        where: { id: evaluation.id },
        data: { improvementSuggestion: improvement as unknown as object }
      });

      res.json(improvement);
    } catch (error) {
      next(error);
    }
  });

  // ==========================
  // STUDENT: PRACTICE SCENARIOS (GROQ-EVALUATED)
  // ==========================
  router.get("/prompt-scenarios/practice", authenticate, studentOnly, async (_req, res, next) => {
    try {
      const scenarios = await prisma.promptScenario.findMany({
        where: { status: PromptScenarioStatus.PUBLISHED },
        orderBy: { updatedAt: "desc" }
      });
      res.json(scenarios.map(sanitizeScenarioForStudent));
    } catch (error) {
      next(error);
    }
  });

  router.post("/prompt-scenarios/:scenarioId/evaluate", authenticate, studentOnly, async (req, res, next) => {
    const schema = z.object({
      promptText: z.string().trim().min(10, "Please write at least 10 characters for your prompt").max(40_000)
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid prompt submission" });
    }
    try {
      const scenarioId = String(req.params.scenarioId);
      const scenario = await prisma.promptScenario.findFirst({
        where: { id: scenarioId, status: PromptScenarioStatus.PUBLISHED }
      });
      if (!scenario) return res.status(404).json({ error: "Published practice scenario not found" });

      const { evaluation, model } = await evaluatePromptWithGroq({
        scenarioTitle: scenario.title,
        category: scenario.category,
        difficulty: scenario.difficulty,
        problemDescription: scenario.problemDescription,
        backgroundInfo: scenario.backgroundInfo,
        realWorldContext: scenario.realWorldContext,
        stakeholders: scenario.stakeholders,
        availableData: scenario.availableData,
        constraints: scenario.constraints,
        expectedChallenges: scenario.expectedChallenges,
        evaluationExpectations: scenario.evaluationExpectations,
        submittedPrompt: parsed.data.promptText
      });

      res.json({
        scenario: sanitizeScenarioForStudent(scenario),
        promptText: parsed.data.promptText,
        wordCount: countWords(parsed.data.promptText),
        charCount: parsed.data.promptText.length,
        tokenEstimate: estimateTokens(parsed.data.promptText),
        modelUsed: model,
        evaluation
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/prompt-scenarios/:scenarioId/improve", authenticate, studentOnly, async (req, res, next) => {
    const schema = z.object({
      promptText: z.string().trim().min(10).max(40_000),
      weaknesses: z.array(z.string()).optional().default([])
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid improvement request" });
    }
    try {
      const scenarioId = String(req.params.scenarioId);
      const scenario = await prisma.promptScenario.findFirst({
        where: { id: scenarioId, status: PromptScenarioStatus.PUBLISHED }
      });
      if (!scenario) return res.status(404).json({ error: "Published practice scenario not found" });

      const improvement = await generatePromptImprovementWithGroq({
        scenarioTitle: scenario.title,
        problemDescription: scenario.problemDescription,
        constraints: scenario.constraints,
        submittedPrompt: parsed.data.promptText,
        weaknesses: parsed.data.weaknesses
      });
      res.json(improvement);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
