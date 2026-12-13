-- CreateTable
CREATE TABLE "ProjectStep" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "step" INTEGER NOT NULL,
    "plannedDate" TIMESTAMP(3),
    "doneDate" TIMESTAMP(3),
    "doneById" TEXT,
    "docRef" TEXT,
    "note" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgressReport" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "percent" DOUBLE PRECISION NOT NULL,
    "content" TEXT NOT NULL,
    "photosLink" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgressReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WarrantyCheck" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "checkDate" TIMESTAMP(3) NOT NULL,
    "checkedQty" INTEGER NOT NULL,
    "abnormalQty" INTEGER NOT NULL,
    "survivalRate" DOUBLE PRECISION NOT NULL,
    "replaceBy" TIMESTAMP(3),
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WarrantyCheck_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProjectStep_contractId_step_key" ON "ProjectStep"("contractId", "step");

-- CreateIndex
CREATE INDEX "ProgressReport_contractId_date_idx" ON "ProgressReport"("contractId", "date");

-- CreateIndex
CREATE INDEX "WarrantyCheck_contractId_checkDate_idx" ON "WarrantyCheck"("contractId", "checkDate");

-- AddForeignKey
ALTER TABLE "ProjectStep" ADD CONSTRAINT "ProjectStep_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectStep" ADD CONSTRAINT "ProjectStep_doneById_fkey" FOREIGN KEY ("doneById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgressReport" ADD CONSTRAINT "ProgressReport_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgressReport" ADD CONSTRAINT "ProgressReport_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WarrantyCheck" ADD CONSTRAINT "WarrantyCheck_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WarrantyCheck" ADD CONSTRAINT "WarrantyCheck_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

