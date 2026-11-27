-- AlterTable
ALTER TABLE "User" ADD COLUMN     "lastDegree" TEXT,
ADD COLUMN     "passingYear" INTEGER;

-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "lastDegree" TEXT,
ADD COLUMN     "passingYear" INTEGER;
