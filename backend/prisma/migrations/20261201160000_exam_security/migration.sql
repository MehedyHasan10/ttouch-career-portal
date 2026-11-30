-- AlterTable
ALTER TABLE "Exam" ADD COLUMN     "security" JSONB;

-- AlterTable
ALTER TABLE "ExamAttempt" ADD COLUMN     "activeSessionId" TEXT,
ADD COLUMN     "autoSubmitted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastHeartbeatAt" TIMESTAMP(3),
ADD COLUMN     "startDevice" JSONB,
ADD COLUMN     "submitReason" TEXT,
ADD COLUMN     "violationCount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "ExamSecuritySettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "copyPasteProtection" BOOLEAN NOT NULL DEFAULT true,
    "contextMenuProtection" BOOLEAN NOT NULL DEFAULT true,
    "screenshotDeterrence" BOOLEAN NOT NULL DEFAULT true,
    "watermark" BOOLEAN NOT NULL DEFAULT true,
    "requireFullscreen" BOOLEAN NOT NULL DEFAULT true,
    "detectTabSwitch" BOOLEAN NOT NULL DEFAULT true,
    "allowDesktop" BOOLEAN NOT NULL DEFAULT true,
    "allowMobile" BOOLEAN NOT NULL DEFAULT true,
    "allowTablet" BOOLEAN NOT NULL DEFAULT true,
    "maxViolations" INTEGER NOT NULL DEFAULT 3,
    "autoSubmit" BOOLEAN NOT NULL DEFAULT true,
    "warningMessage" TEXT NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExamSecuritySettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamViolation" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "counted" BOOLEAN NOT NULL,
    "details" JSONB,
    "sessionId" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExamViolation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExamViolation_attemptId_createdAt_idx" ON "ExamViolation"("attemptId", "createdAt");

-- AddForeignKey
ALTER TABLE "ExamViolation" ADD CONSTRAINT "ExamViolation_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "ExamAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
