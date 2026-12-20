-- AlterTable
ALTER TABLE "Contract" ADD COLUMN     "penaltyNote" TEXT,
ADD COLUMN     "penaltyRole" TEXT;

-- CreateTable
CREATE TABLE "ProfitSharePolicy" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "roleSalesPct" DOUBLE PRECISION NOT NULL DEFAULT 40,
    "roleTechPct" DOUBLE PRECISION NOT NULL DEFAULT 40,
    "roleOpsPct" DOUBLE PRECISION NOT NULL DEFAULT 20,
    "pointPenaltyPct" DOUBLE PRECISION NOT NULL DEFAULT 50,
    "teamBonusProfitPct" DOUBLE PRECISION NOT NULL DEFAULT 5,
    "teamBonusLaborPct" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "teamBonusPayDays" INTEGER NOT NULL DEFAULT 10,
    "quarterFundPct" DOUBLE PRECISION NOT NULL DEFAULT 15,
    "boardTierPct" DOUBLE PRECISION NOT NULL DEFAULT 60,
    "fundPayNowPct" DOUBLE PRECISION NOT NULL DEFAULT 70,
    "fundPayDays" INTEGER NOT NULL DEFAULT 15,
    "staffMinKpi" DOUBLE PRECISION NOT NULL DEFAULT 70,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProfitSharePolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamBonus" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "firstPass" BOOLEAN NOT NULL DEFAULT false,
    "onTime" BOOLEAN NOT NULL DEFAULT false,
    "noSafetyIncident" BOOLEAN NOT NULL DEFAULT false,
    "noComplaint" BOOLEAN NOT NULL DEFAULT false,
    "lumpSum" BOOLEAN NOT NULL DEFAULT false,
    "teamLabor" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'NHAP',
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamBonus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamBonusMember" (
    "id" TEXT NOT NULL,
    "teamBonusId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "skill" TEXT NOT NULL,
    "days" DOUBLE PRECISION NOT NULL,
    "rating" DOUBLE PRECISION NOT NULL,
    "points" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "share" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "TeamBonusMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuarterFund" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "quarter" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NHAP',
    "revenue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "grossProfit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "actualOverhead" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "teamBonus" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "profitBeforeBonus" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "priorProfit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "priorFunds" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ytdProfit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cashFlowPositive" BOOLEAN NOT NULL DEFAULT false,
    "cashReserveOk" BOOLEAN NOT NULL DEFAULT false,
    "overdueRatio" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "overdueLimit" DOUBLE PRECISION NOT NULL DEFAULT 15,
    "hasStaff" BOOLEAN NOT NULL DEFAULT false,
    "eligible" BOOLEAN NOT NULL DEFAULT false,
    "fund" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "boardTier" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "staffTier" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "payNow" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "held" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "policy" JSONB,
    "warnings" JSONB,
    "note" TEXT,
    "resolutionNo" TEXT,
    "createdById" TEXT NOT NULL,
    "proposedById" TEXT,
    "proposedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuarterFund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuarterFundContract" (
    "id" TEXT NOT NULL,
    "fundId" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "projectCode" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "revenue" DOUBLE PRECISION NOT NULL,
    "contribution" DOUBLE PRECISION NOT NULL,
    "meetsFloor" BOOLEAN NOT NULL,
    "collectedRatio" DOUBLE PRECISION NOT NULL,
    "contributionCollected" DOUBLE PRECISION NOT NULL,
    "creditedBefore" DOUBLE PRECISION NOT NULL,
    "credited" DOUBLE PRECISION NOT NULL,
    "salesUserId" TEXT,
    "techUserId" TEXT,
    "opsUserId" TEXT,
    "salesExcluded" BOOLEAN NOT NULL,
    "penaltyRole" TEXT,

    CONSTRAINT "QuarterFundContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuarterFundLine" (
    "id" TEXT NOT NULL,
    "fundId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "tier" TEXT NOT NULL,
    "userId" TEXT,
    "employeeId" TEXT,
    "name" TEXT NOT NULL,
    "title" TEXT,
    "salesPts" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "techPts" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "opsPts" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "titleSalary" DOUBLE PRECISION,
    "avgKpi" DOUBLE PRECISION,
    "months" INTEGER,
    "weight" DOUBLE PRECISION NOT NULL,
    "share" DOUBLE PRECISION NOT NULL,
    "payNow" DOUBLE PRECISION NOT NULL,
    "held" DOUBLE PRECISION NOT NULL,
    "note" TEXT,

    CONSTRAINT "QuarterFundLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TeamBonus_contractId_key" ON "TeamBonus"("contractId");

-- CreateIndex
CREATE INDEX "QuarterFundContract_contractId_idx" ON "QuarterFundContract"("contractId");

-- AddForeignKey
ALTER TABLE "TeamBonus" ADD CONSTRAINT "TeamBonus_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamBonus" ADD CONSTRAINT "TeamBonus_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamBonus" ADD CONSTRAINT "TeamBonus_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamBonusMember" ADD CONSTRAINT "TeamBonusMember_teamBonusId_fkey" FOREIGN KEY ("teamBonusId") REFERENCES "TeamBonus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuarterFund" ADD CONSTRAINT "QuarterFund_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuarterFund" ADD CONSTRAINT "QuarterFund_proposedById_fkey" FOREIGN KEY ("proposedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuarterFund" ADD CONSTRAINT "QuarterFund_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuarterFundContract" ADD CONSTRAINT "QuarterFundContract_fundId_fkey" FOREIGN KEY ("fundId") REFERENCES "QuarterFund"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuarterFundContract" ADD CONSTRAINT "QuarterFundContract_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuarterFundLine" ADD CONSTRAINT "QuarterFundLine_fundId_fkey" FOREIGN KEY ("fundId") REFERENCES "QuarterFund"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Tham số ban đầu theo Quy chế 05.1 (mô hình 05.3 sheet "Tham so")
INSERT INTO "ProfitSharePolicy" ("id", "updatedAt") VALUES (1, CURRENT_TIMESTAMP) ON CONFLICT ("id") DO NOTHING;
