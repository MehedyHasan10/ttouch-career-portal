-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "geoCity" TEXT,
ADD COLUMN     "geoDistrict" TEXT,
ADD COLUMN     "geoDivision" TEXT,
ADD COLUMN     "geoMethod" TEXT,
ADD COLUMN     "geoUpazila" TEXT,
ADD COLUMN     "ipAddress" TEXT;

-- CreateIndex
CREATE INDEX "Application_geoDistrict_idx" ON "Application"("geoDistrict");
