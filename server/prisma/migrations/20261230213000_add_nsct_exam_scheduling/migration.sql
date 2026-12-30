-- Idempotent NSCT 2027 Test Scheduling & Examination Management Migration
DO $$ BEGIN CREATE TYPE "NsctSittingType" AS ENUM ('JANUARY_MAIN', 'SECOND_SITTING'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "NsctExamStatus" AS ENUM ('DRAFT', 'REVIEW', 'SCHEDULED', 'PUBLISHED', 'LIVE', 'COMPLETED', 'EVALUATING', 'RESULTS_READY', 'RESULTS_PUBLISHED', 'CANCELLED', 'ARCHIVED'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "NsctAttemptStatus" AS ENUM ('PART_A_IN_PROGRESS', 'PART_B_IN_PROGRESS', 'SUBMITTED', 'EXPIRED', 'ABSENT'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "NsctEvaluationStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'FAILED', 'AWAITING_MODERATION', 'MODERATED', 'APPROVED', 'PUBLISHED'); EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS "NsctExamination" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "academicYear" INTEGER NOT NULL DEFAULT 2027,
    "sittingType" "NsctSittingType" NOT NULL DEFAULT 'JANUARY_MAIN',
    "category" TEXT NOT NULL DEFAULT 'National Skill Competency Test',
    "academicSession" TEXT NOT NULL DEFAULT '2026-2027',
    "instructions" TEXT NOT NULL DEFAULT '',
    "scheduledDate" TIMESTAMP(3) NOT NULL,
    "reportingStart" TIMESTAMP(3) NOT NULL,
    "checkInDeadline" TIMESTAMP(3) NOT NULL,
    "startTime" TIMESTAMP(3) NOT NULL,
    "endTime" TIMESTAMP(3) NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Karachi',
    "registrationStart" TIMESTAMP(3),
    "registrationEnd" TIMESTAMP(3),
    "resultsExpectedAt" TIMESTAMP(3),
    "resultsPublishedAt" TIMESTAMP(3),
    "partADurationMin" INTEGER NOT NULL DEFAULT 120,
    "partBDurationMin" INTEGER NOT NULL DEFAULT 30,
    "totalDurationMin" INTEGER NOT NULL DEFAULT 150,
    "durationOverrideReason" TEXT,
    "paperFormVersion" TEXT NOT NULL DEFAULT 'Form-A',
    "partABlueprint" JSONB,
    "eligibilityRules" JSONB NOT NULL,
    "status" "NsctExamStatus" NOT NULL DEFAULT 'DRAFT',
    "createdById" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "NsctExamination_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NsctExaminationRegistration" (
    "id" TEXT NOT NULL,
    "examinationId" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "eligible" BOOLEAN NOT NULL DEFAULT true,
    "registered" BOOLEAN NOT NULL DEFAULT false,
    "registeredAt" TIMESTAMP(3),
    "checkedInAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NsctExaminationRegistration_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NsctScenarioPool" (
    "id" TEXT NOT NULL,
    "examinationId" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NsctScenarioPool_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NsctSittingAttempt" (
    "id" TEXT NOT NULL,
    "examinationId" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL DEFAULT 1,
    "status" "NsctAttemptStatus" NOT NULL DEFAULT 'PART_A_IN_PROGRESS',
    "assignedScenarioId" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "partAStartedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "partADeadlineAt" TIMESTAMP(3) NOT NULL,
    "partACompletedAt" TIMESTAMP(3),
    "partAAnswers" JSONB,
    "partAQuestions" JSONB,
    "partAScore" DOUBLE PRECISION,
    "partBStartedAt" TIMESTAMP(3),
    "partBDeadlineAt" TIMESTAMP(3),
    "partBCompletedAt" TIMESTAMP(3),
    "draftPrompt" TEXT NOT NULL DEFAULT '',
    "submittedPrompt" TEXT,
    "wordCount" INTEGER NOT NULL DEFAULT 0,
    "extraTimeMinutes" INTEGER NOT NULL DEFAULT 0,
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "NsctSittingAttempt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NsctPartBEvaluation" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "evaluatorModel" TEXT NOT NULL DEFAULT '',
    "evaluationVersion" TEXT NOT NULL DEFAULT 'NSCT-5C-1.0',
    "criteriaScores" JSONB,
    "aiTotalScore" DOUBLE PRECISION,
    "finalTotalScore" DOUBLE PRECISION,
    "performanceBand" TEXT,
    "graduateAttributeAttainment" JSONB,
    "copiedContentPercent" DOUBLE PRECISION,
    "evaluationFlags" JSONB,
    "rawEvaluation" JSONB,
    "evaluationStatus" "NsctEvaluationStatus" NOT NULL DEFAULT 'PENDING',
    "moderatorId" TEXT,
    "moderationReason" TEXT,
    "moderatedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "evaluatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "NsctPartBEvaluation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NsctExaminationAuditLog" (
    "id" TEXT NOT NULL,
    "examinationId" TEXT NOT NULL,
    "attemptId" TEXT,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "previousValue" JSONB,
    "newValue" JSONB,
    "reason" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NsctExaminationAuditLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NsctNotification" (
    "id" TEXT NOT NULL,
    "examinationId" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NsctNotification_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "NsctExamination_code_key" ON "NsctExamination"("code");
CREATE INDEX IF NOT EXISTS "NsctExamination_status_scheduledDate_idx" ON "NsctExamination"("status", "scheduledDate");
CREATE UNIQUE INDEX IF NOT EXISTS "NsctExaminationRegistration_examinationId_profileId_key" ON "NsctExaminationRegistration"("examinationId", "profileId");
CREATE INDEX IF NOT EXISTS "NsctExaminationRegistration_profileId_registered_idx" ON "NsctExaminationRegistration"("profileId", "registered");
CREATE UNIQUE INDEX IF NOT EXISTS "NsctScenarioPool_examinationId_scenarioId_key" ON "NsctScenarioPool"("examinationId", "scenarioId");
CREATE INDEX IF NOT EXISTS "NsctScenarioPool_examinationId_idx" ON "NsctScenarioPool"("examinationId");
CREATE UNIQUE INDEX IF NOT EXISTS "NsctSittingAttempt_examinationId_profileId_attemptNumber_key" ON "NsctSittingAttempt"("examinationId", "profileId", "attemptNumber");
CREATE INDEX IF NOT EXISTS "NsctSittingAttempt_examinationId_status_idx" ON "NsctSittingAttempt"("examinationId", "status");
CREATE INDEX IF NOT EXISTS "NsctSittingAttempt_profileId_idx" ON "NsctSittingAttempt"("profileId");
CREATE UNIQUE INDEX IF NOT EXISTS "NsctPartBEvaluation_attemptId_key" ON "NsctPartBEvaluation"("attemptId");
CREATE INDEX IF NOT EXISTS "NsctPartBEvaluation_evaluationStatus_idx" ON "NsctPartBEvaluation"("evaluationStatus");
CREATE INDEX IF NOT EXISTS "NsctExaminationAuditLog_examinationId_createdAt_idx" ON "NsctExaminationAuditLog"("examinationId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "NsctNotification_examinationId_profileId_type_key" ON "NsctNotification"("examinationId", "profileId", "type");
CREATE INDEX IF NOT EXISTS "NsctNotification_profileId_read_idx" ON "NsctNotification"("profileId", "read");

DO $$ BEGIN ALTER TABLE "NsctExamination" ADD CONSTRAINT "NsctExamination_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NsctExaminationRegistration" ADD CONSTRAINT "NsctExaminationRegistration_examinationId_fkey" FOREIGN KEY ("examinationId") REFERENCES "NsctExamination"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NsctExaminationRegistration" ADD CONSTRAINT "NsctExaminationRegistration_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NsctScenarioPool" ADD CONSTRAINT "NsctScenarioPool_examinationId_fkey" FOREIGN KEY ("examinationId") REFERENCES "NsctExamination"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NsctScenarioPool" ADD CONSTRAINT "NsctScenarioPool_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "PromptScenario"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NsctSittingAttempt" ADD CONSTRAINT "NsctSittingAttempt_examinationId_fkey" FOREIGN KEY ("examinationId") REFERENCES "NsctExamination"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NsctSittingAttempt" ADD CONSTRAINT "NsctSittingAttempt_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NsctSittingAttempt" ADD CONSTRAINT "NsctSittingAttempt_assignedScenarioId_fkey" FOREIGN KEY ("assignedScenarioId") REFERENCES "PromptScenario"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NsctPartBEvaluation" ADD CONSTRAINT "NsctPartBEvaluation_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "NsctSittingAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NsctPartBEvaluation" ADD CONSTRAINT "NsctPartBEvaluation_moderatorId_fkey" FOREIGN KEY ("moderatorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NsctExaminationAuditLog" ADD CONSTRAINT "NsctExaminationAuditLog_examinationId_fkey" FOREIGN KEY ("examinationId") REFERENCES "NsctExamination"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NsctExaminationAuditLog" ADD CONSTRAINT "NsctExaminationAuditLog_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "NsctSittingAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NsctExaminationAuditLog" ADD CONSTRAINT "NsctExaminationAuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NsctNotification" ADD CONSTRAINT "NsctNotification_examinationId_fkey" FOREIGN KEY ("examinationId") REFERENCES "NsctExamination"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NsctNotification" ADD CONSTRAINT "NsctNotification_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
