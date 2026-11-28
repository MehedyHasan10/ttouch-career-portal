-- AlterTable
ALTER TABLE "TalentPoolMember" ADD COLUMN     "coverLetter" TEXT,
ADD COLUMN     "departmentId" TEXT,
ADD COLUMN     "lastDegree" TEXT,
ADD COLUMN     "passingYear" INTEGER,
ADD COLUMN     "resumeId" TEXT,
ADD COLUMN     "skills" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AddForeignKey
ALTER TABLE "TalentPoolMember" ADD CONSTRAINT "TalentPoolMember_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TalentPoolMember" ADD CONSTRAINT "TalentPoolMember_resumeId_fkey" FOREIGN KEY ("resumeId") REFERENCES "Resume"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The talent pool is opt-in: keep only candidates who submitted a CV with
-- talent-pool consent, dropping members that were added from job applications.
DELETE FROM "TalentPoolMember" m
WHERE NOT EXISTS (
  SELECT 1 FROM "Resume" r
  WHERE r."userId" = m."userId" AND r."consentTalentPool" = true
);

-- Link each remaining member to their most recent consented CV.
UPDATE "TalentPoolMember" m SET "resumeId" = (
  SELECT r."id" FROM "Resume" r
  WHERE r."userId" = m."userId" AND r."consentTalentPool" = true
  ORDER BY r."createdAt" DESC, r."id" DESC
  LIMIT 1
);

-- Candidates who consented before this table existed join it as well.
INSERT INTO "TalentPoolMember" ("id", "userId", "resumeId", "joinedAt", "syncedAt")
SELECT DISTINCT ON (r."userId") 'tpm_' || md5(r."userId"), r."userId", r."id", r."createdAt", CURRENT_TIMESTAMP
FROM "Resume" r
WHERE r."consentTalentPool" = true
  AND NOT EXISTS (SELECT 1 FROM "TalentPoolMember" m WHERE m."userId" = r."userId")
ORDER BY r."userId", r."createdAt" DESC;
