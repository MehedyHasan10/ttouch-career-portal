-- AlterTable
ALTER TABLE "ExamAttempt" ADD COLUMN     "talentPoolMemberId" TEXT;

-- AlterTable
ALTER TABLE "ExamInvitation" ADD COLUMN     "talentPoolMemberId" TEXT,
ALTER COLUMN "applicationId" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "ExamInvitation_examId_talentPoolMemberId_key" ON "ExamInvitation"("examId", "talentPoolMemberId");

-- AddForeignKey
ALTER TABLE "ExamAttempt" ADD CONSTRAINT "ExamAttempt_talentPoolMemberId_fkey" FOREIGN KEY ("talentPoolMemberId") REFERENCES "TalentPoolMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamInvitation" ADD CONSTRAINT "ExamInvitation_talentPoolMemberId_fkey" FOREIGN KEY ("talentPoolMemberId") REFERENCES "TalentPoolMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

