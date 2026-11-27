-- AlterTable
ALTER TABLE "Resume" ADD COLUMN     "isDefault" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "TalentPoolMember" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TalentPoolMember_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TalentPoolMember_userId_key" ON "TalentPoolMember"("userId");

-- AddForeignKey
ALTER TABLE "TalentPoolMember" ADD CONSTRAINT "TalentPoolMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill: each candidate's most recent CV becomes their default.
UPDATE "Resume" r SET "isDefault" = true
WHERE r."id" = (
  SELECT r2."id" FROM "Resume" r2
  WHERE r2."userId" = r."userId"
  ORDER BY r2."createdAt" DESC, r2."id" DESC
  LIMIT 1
);

-- Backfill: every candidate with an uploaded CV joins the pool exactly once.
INSERT INTO "TalentPoolMember" ("id", "userId", "joinedAt", "syncedAt")
SELECT 'tpm_' || md5(u."id"), u."id", MIN(r."createdAt"), CURRENT_TIMESTAMP
FROM "User" u
JOIN "Resume" r ON r."userId" = u."id"
WHERE u."role" = 'CANDIDATE'
GROUP BY u."id";
