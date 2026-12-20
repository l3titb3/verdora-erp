-- AlterTable
ALTER TABLE "PayrollPolicy" ADD COLUMN     "cashPayLimit" DOUBLE PRECISION NOT NULL DEFAULT 5000000,
ADD COLUMN     "casualPayPeriodDays" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "minHourlyWage" DOUBLE PRECISION NOT NULL DEFAULT 24400;

-- CreateTable
CREATE TABLE "CasualWorker" (
    "id" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phone" TEXT,
    "hasTaxCode" BOOLEAN NOT NULL DEFAULT false,
    "commitmentYear" INTEGER,
    "note" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CasualWorker_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CasualPayment" (
    "id" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "contractId" TEXT,
    "kind" TEXT NOT NULL,
    "fromDate" TIMESTAMP(3) NOT NULL,
    "toDate" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "days" DOUBLE PRECISION,
    "dayRate" DOUBLE PRECISION,
    "quantity" DOUBLE PRECISION,
    "unit" TEXT,
    "unitPrice" DOUBLE PRECISION,
    "inBudget" BOOLEAN NOT NULL DEFAULT false,
    "commitment" BOOLEAN NOT NULL DEFAULT false,
    "gross" DOUBLE PRECISION NOT NULL,
    "insurance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxable" DOUBLE PRECISION NOT NULL,
    "pit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "net" DOUBLE PRECISION NOT NULL,
    "insurancePct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "warnings" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'NHAP',
    "payMethod" TEXT,
    "paidAt" TIMESTAMP(3),
    "payNote" TEXT,
    "note" TEXT,
    "projectCostId" TEXT,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "paidById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CasualPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CasualPayment_ref_key" ON "CasualPayment"("ref");

-- CreateIndex
CREATE UNIQUE INDEX "CasualPayment_projectCostId_key" ON "CasualPayment"("projectCostId");

-- CreateIndex
CREATE INDEX "CasualPayment_workerId_fromDate_idx" ON "CasualPayment"("workerId", "fromDate");

-- CreateIndex
CREATE INDEX "CasualPayment_contractId_idx" ON "CasualPayment"("contractId");

-- CreateIndex
CREATE INDEX "CasualPayment_status_idx" ON "CasualPayment"("status");

-- AddForeignKey
ALTER TABLE "CasualPayment" ADD CONSTRAINT "CasualPayment_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "CasualWorker"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CasualPayment" ADD CONSTRAINT "CasualPayment_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CasualPayment" ADD CONSTRAINT "CasualPayment_projectCostId_fkey" FOREIGN KEY ("projectCostId") REFERENCES "ProjectCost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CasualPayment" ADD CONSTRAINT "CasualPayment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CasualPayment" ADD CONSTRAINT "CasualPayment_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CasualPayment" ADD CONSTRAINT "CasualPayment_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

