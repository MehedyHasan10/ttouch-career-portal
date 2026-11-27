-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "shifts" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "shift" TEXT;
