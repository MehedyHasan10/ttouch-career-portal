-- AlterTable
ALTER TABLE "TalentPoolMember" ADD COLUMN     "status" "ApplicationStatus" NOT NULL DEFAULT 'APPLIED';

-- CreateIndex
CREATE INDEX "TalentPoolMember_status_idx" ON "TalentPoolMember"("status");
