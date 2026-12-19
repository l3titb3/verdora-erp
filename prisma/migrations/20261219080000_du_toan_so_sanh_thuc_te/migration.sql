-- AlterTable
ALTER TABLE "ProjectBudget" ADD COLUMN     "estimateId" TEXT;

-- AlterTable
ALTER TABLE "ProjectCost" ADD COLUMN     "estimateLineId" TEXT,
ADD COLUMN     "quantity" DOUBLE PRECISION;

-- CreateIndex
CREATE INDEX "ProjectCost_estimateLineId_idx" ON "ProjectCost"("estimateLineId");

-- AddForeignKey
ALTER TABLE "ProjectBudget" ADD CONSTRAINT "ProjectBudget_estimateId_fkey" FOREIGN KEY ("estimateId") REFERENCES "Estimate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectCost" ADD CONSTRAINT "ProjectCost_estimateLineId_fkey" FOREIGN KEY ("estimateLineId") REFERENCES "EstimateLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

