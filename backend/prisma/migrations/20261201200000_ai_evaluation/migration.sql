-- CreateEnum
CREATE TYPE "AiEvaluationStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'SKIPPED');

-- AlterTable
ALTER TABLE "Answer" ADD COLUMN     "aiConfidence" TEXT,
ADD COLUMN     "aiCorrectPoints" JSONB,
ADD COLUMN     "aiError" TEXT,
ADD COLUMN     "aiEvaluatedAt" TIMESTAMP(3),
ADD COLUMN     "aiFeedback" TEXT,
ADD COLUMN     "aiFlags" JSONB,
ADD COLUMN     "aiLanguage" TEXT,
ADD COLUMN     "aiMissingPoints" JSONB,
ADD COLUMN     "aiModel" TEXT,
ADD COLUMN     "aiStatus" "AiEvaluationStatus",
ADD COLUMN     "marksSource" TEXT,
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedById" TEXT;

-- AlterTable
ALTER TABLE "Question" ADD COLUMN     "referenceAnswer" TEXT;

-- CreateTable
CREATE TABLE "AiEvaluation" (
    "id" TEXT NOT NULL,
    "answerId" TEXT NOT NULL,
    "status" "AiEvaluationStatus" NOT NULL DEFAULT 'PENDING',
    "trigger" TEXT NOT NULL,
    "requestedById" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 4,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMP(3),
    "provider" TEXT NOT NULL DEFAULT 'groq',
    "model" TEXT,
    "suggestedMarks" DOUBLE PRECISION,
    "promptTokens" INTEGER,
    "completionTokens" INTEGER,
    "totalTokens" INTEGER,
    "latencyMs" INTEGER,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "AiEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "autoEvaluate" BOOLEAN NOT NULL DEFAULT true,
    "model" TEXT,
    "lastTestAt" TIMESTAMP(3),
    "lastTestOk" BOOLEAN,
    "lastTestDetail" TEXT,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiEvaluation_status_nextAttemptAt_idx" ON "AiEvaluation"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "AiEvaluation_answerId_idx" ON "AiEvaluation"("answerId");

-- CreateIndex
CREATE INDEX "AiEvaluation_createdAt_idx" ON "AiEvaluation"("createdAt");

-- AddForeignKey
ALTER TABLE "Answer" ADD CONSTRAINT "Answer_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiEvaluation" ADD CONSTRAINT "AiEvaluation_answerId_fkey" FOREIGN KEY ("answerId") REFERENCES "Answer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

