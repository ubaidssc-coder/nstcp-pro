-- CreateEnum (idempotent)
DO $$ BEGIN CREATE TYPE "PromptScenarioDifficulty" AS ENUM ('BEGINNER', 'INTERMEDIATE', 'ADVANCED'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "PromptScenarioStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "PromptAssessmentStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'PUBLISHED', 'ACTIVE', 'CLOSED', 'ARCHIVED'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "ScenarioAssignmentStrategy" AS ENUM ('RANDOM', 'CATEGORY_BALANCED', 'DIFFICULTY_BALANCED'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "PromptAttemptStatus" AS ENUM ('IN_PROGRESS', 'SUBMITTED', 'EXPIRED'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "PromptEvaluationStatus" AS ENUM ('PENDING', 'EVALUATING', 'COMPLETED', 'FAILED'); EXCEPTION WHEN duplicate_object THEN null; END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "EvaluationRubricVersion" (
    "id" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "dimensions" JSONB NOT NULL,
    "totalMarks" INTEGER NOT NULL DEFAULT 100,
    "systemPrompt" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvaluationRubricVersion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PromptScenario" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "difficulty" "PromptScenarioDifficulty" NOT NULL DEFAULT 'INTERMEDIATE',
    "problemDescription" TEXT NOT NULL,
    "backgroundInfo" TEXT NOT NULL DEFAULT '',
    "realWorldContext" TEXT NOT NULL DEFAULT '',
    "stakeholders" TEXT NOT NULL DEFAULT '',
    "availableData" TEXT NOT NULL DEFAULT '',
    "constraints" TEXT NOT NULL DEFAULT '',
    "expectedChallenges" TEXT NOT NULL DEFAULT '',
    "evaluationExpectations" TEXT NOT NULL DEFAULT '',
    "aiGenerated" BOOLEAN NOT NULL DEFAULT false,
    "status" "PromptScenarioStatus" NOT NULL DEFAULT 'DRAFT',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PromptScenario_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PromptAssessment" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "instructions" TEXT NOT NULL DEFAULT '',
    "durationMinutes" INTEGER NOT NULL DEFAULT 30,
    "totalMarks" INTEGER NOT NULL DEFAULT 100,
    "assignmentStrategy" "ScenarioAssignmentStrategy" NOT NULL DEFAULT 'RANDOM',
    "startAt" TIMESTAMP(3),
    "endAt" TIMESTAMP(3),
    "maxAttempts" INTEGER NOT NULL DEFAULT 1,
    "allowLateSubmission" BOOLEAN NOT NULL DEFAULT false,
    "resultVisibility" TEXT NOT NULL DEFAULT 'IMMEDIATE',
    "status" "PromptAssessmentStatus" NOT NULL DEFAULT 'DRAFT',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PromptAssessment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AssessmentScenarioPool" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssessmentScenarioPool_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "StudentAssessmentAttempt" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL DEFAULT 1,
    "status" "PromptAttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "draftPrompt" TEXT NOT NULL DEFAULT '',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deadlineAt" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentAssessmentAttempt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "StudentPromptSubmission" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "promptText" TEXT NOT NULL,
    "wordCount" INTEGER NOT NULL DEFAULT 0,
    "charCount" INTEGER NOT NULL DEFAULT 0,
    "tokenEstimate" INTEGER NOT NULL DEFAULT 0,
    "isLate" BOOLEAN NOT NULL DEFAULT false,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentPromptSubmission_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AIEvaluation" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "rubricVersionId" TEXT NOT NULL,
    "status" "PromptEvaluationStatus" NOT NULL DEFAULT 'PENDING',
    "modelUsed" TEXT NOT NULL DEFAULT '',
    "aiTotalScore" DOUBLE PRECISION,
    "finalTotalScore" DOUBLE PRECISION,
    "maximumMarks" INTEGER NOT NULL DEFAULT 100,
    "percentage" DOUBLE PRECISION,
    "overallGrade" TEXT,
    "evaluationSummary" TEXT,
    "dimensions" JSONB,
    "overallStrengths" JSONB,
    "overallWeaknesses" JSONB,
    "priorityImprovements" JSONB,
    "missingElements" JSONB,
    "recommendedSteps" JSONB,
    "improvementSuggestion" JSONB,
    "examinerComments" TEXT,
    "resultsPublished" BOOLEAN NOT NULL DEFAULT true,
    "errorMessage" TEXT,
    "evaluatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AIEvaluation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "EvaluationAuditLog" (
    "id" TEXT NOT NULL,
    "evaluationId" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "previousAiScore" DOUBLE PRECISION,
    "previousFinalScore" DOUBLE PRECISION,
    "newFinalScore" DOUBLE PRECISION,
    "reason" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvaluationAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex (idempotent)
CREATE UNIQUE INDEX IF NOT EXISTS "EvaluationRubricVersion_version_key" ON "EvaluationRubricVersion"("version");
CREATE INDEX IF NOT EXISTS "PromptScenario_status_category_difficulty_idx" ON "PromptScenario"("status", "category", "difficulty");
CREATE INDEX IF NOT EXISTS "PromptAssessment_status_startAt_endAt_idx" ON "PromptAssessment"("status", "startAt", "endAt");
CREATE INDEX IF NOT EXISTS "AssessmentScenarioPool_assessmentId_idx" ON "AssessmentScenarioPool"("assessmentId");
CREATE UNIQUE INDEX IF NOT EXISTS "AssessmentScenarioPool_assessmentId_scenarioId_key" ON "AssessmentScenarioPool"("assessmentId", "scenarioId");
CREATE INDEX IF NOT EXISTS "StudentAssessmentAttempt_profileId_assessmentId_idx" ON "StudentAssessmentAttempt"("profileId", "assessmentId");
CREATE INDEX IF NOT EXISTS "StudentAssessmentAttempt_assessmentId_status_idx" ON "StudentAssessmentAttempt"("assessmentId", "status");
CREATE UNIQUE INDEX IF NOT EXISTS "StudentAssessmentAttempt_assessmentId_profileId_attemptNumb_key" ON "StudentAssessmentAttempt"("assessmentId", "profileId", "attemptNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "StudentPromptSubmission_attemptId_key" ON "StudentPromptSubmission"("attemptId");
CREATE UNIQUE INDEX IF NOT EXISTS "AIEvaluation_submissionId_key" ON "AIEvaluation"("submissionId");
CREATE INDEX IF NOT EXISTS "AIEvaluation_status_idx" ON "AIEvaluation"("status");
CREATE INDEX IF NOT EXISTS "EvaluationAuditLog_evaluationId_createdAt_idx" ON "EvaluationAuditLog"("evaluationId", "createdAt");

-- AddForeignKey (idempotent)
DO $$ BEGIN ALTER TABLE "PromptScenario" ADD CONSTRAINT "PromptScenario_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PromptAssessment" ADD CONSTRAINT "PromptAssessment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "AssessmentScenarioPool" ADD CONSTRAINT "AssessmentScenarioPool_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "PromptAssessment"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "AssessmentScenarioPool" ADD CONSTRAINT "AssessmentScenarioPool_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "PromptScenario"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "StudentAssessmentAttempt" ADD CONSTRAINT "StudentAssessmentAttempt_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "PromptAssessment"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "StudentAssessmentAttempt" ADD CONSTRAINT "StudentAssessmentAttempt_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "StudentAssessmentAttempt" ADD CONSTRAINT "StudentAssessmentAttempt_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "PromptScenario"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "StudentPromptSubmission" ADD CONSTRAINT "StudentPromptSubmission_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "StudentAssessmentAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "AIEvaluation" ADD CONSTRAINT "AIEvaluation_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "StudentPromptSubmission"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "AIEvaluation" ADD CONSTRAINT "AIEvaluation_rubricVersionId_fkey" FOREIGN KEY ("rubricVersionId") REFERENCES "EvaluationRubricVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "EvaluationAuditLog" ADD CONSTRAINT "EvaluationAuditLog_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "AIEvaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "EvaluationAuditLog" ADD CONSTRAINT "EvaluationAuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
