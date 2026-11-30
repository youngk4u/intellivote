-- AlterTable
ALTER TABLE "Race" ADD COLUMN     "jurisdictionOcdId" TEXT;

-- CreateIndex
CREATE INDEX "Race_jurisdictionOcdId_idx" ON "Race"("jurisdictionOcdId");
