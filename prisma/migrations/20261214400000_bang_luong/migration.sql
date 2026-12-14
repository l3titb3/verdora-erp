-- AlterTable
ALTER TABLE "Employee" ADD COLUMN     "dependents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "taxCommitment" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "JobPosition" ADD COLUMN     "farSiteEligible" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "fuelAllowance" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "phoneAllowance" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "PayrollPolicy" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "minWage" DOUBLE PRECISION NOT NULL DEFAULT 5080000,
    "standardDays" INTEGER NOT NULL DEFAULT 26,
    "fundRatePct" DOUBLE PRECISION NOT NULL DEFAULT 20.5,
    "fundSpendPct" DOUBLE PRECISION NOT NULL DEFAULT 75,
    "kpiZone2Pct" DOUBLE PRECISION NOT NULL DEFAULT 75,
    "kpiZone3Pct" DOUBLE PRECISION NOT NULL DEFAULT 100,
    "kpiCapPct" DOUBLE PRECISION NOT NULL DEFAULT 120,
    "kpiRevenueWeightPct" DOUBLE PRECISION NOT NULL DEFAULT 50,
    "kpiProfitWeightPct" DOUBLE PRECISION NOT NULL DEFAULT 50,
    "kBoard" DOUBLE PRECISION NOT NULL DEFAULT 1.1,
    "kOther" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "personalFullScore" DOUBLE PRECISION NOT NULL DEFAULT 80,
    "personalMidScore" DOUBLE PRECISION NOT NULL DEFAULT 70,
    "personalMidCoef" DOUBLE PRECISION NOT NULL DEFAULT 0.7,
    "disciplineMaxCoef" DOUBLE PRECISION NOT NULL DEFAULT 0.7,
    "probationBonusPct" DOUBLE PRECISION NOT NULL DEFAULT 85,
    "mealPerDay" DOUBLE PRECISION NOT NULL DEFAULT 30000,
    "mealTaxFreeMonth" DOUBLE PRECISION NOT NULL DEFAULT 730000,
    "farSiteFuelPerDay" DOUBLE PRECISION NOT NULL DEFAULT 20000,
    "empBhxhPct" DOUBLE PRECISION NOT NULL DEFAULT 8,
    "empBhytPct" DOUBLE PRECISION NOT NULL DEFAULT 1.5,
    "empBhtnPct" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "coBhxhPct" DOUBLE PRECISION NOT NULL DEFAULT 17.5,
    "coBhytPct" DOUBLE PRECISION NOT NULL DEFAULT 3,
    "coBhtnPct" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "kpcdPct" DOUBLE PRECISION NOT NULL DEFAULT 2,
    "insuranceMinAbsentDays" INTEGER NOT NULL DEFAULT 14,
    "selfDeduction" DOUBLE PRECISION NOT NULL DEFAULT 15500000,
    "dependentDeduction" DOUBLE PRECISION NOT NULL DEFAULT 6200000,
    "taxBrackets" DOUBLE PRECISION[] DEFAULT ARRAY[10000000, 30000000, 60000000, 100000000]::DOUBLE PRECISION[],
    "taxRates" DOUBLE PRECISION[] DEFAULT ARRAY[5, 10, 20, 30, 35]::DOUBLE PRECISION[],
    "shortTermTaxPct" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "shortTermTaxThreshold" DOUBLE PRECISION NOT NULL DEFAULT 5000000,
    "payDaysMethod" TEXT NOT NULL DEFAULT 'TRU_NGAY_NGHI',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyKpiMonth" (
    "id" TEXT NOT NULL,
    "planRevenue" DOUBLE PRECISION NOT NULL,
    "actualRevenue" DOUBLE PRECISION NOT NULL,
    "planProfit" DOUBLE PRECISION NOT NULL,
    "actualProfit" DOUBLE PRECISION NOT NULL,
    "profitBeforeTax" DOUBLE PRECISION NOT NULL,
    "netRevenue" DOUBLE PRECISION NOT NULL,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "confirmedById" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyKpiMonth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payroll" (
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NHAP',
    "kpi" DOUBLE PRECISION NOT NULL,
    "zone" INTEGER NOT NULL,
    "fundAccrued" DOUBLE PRECISION NOT NULL,
    "fundAvailable" DOUBLE PRECISION NOT NULL,
    "fundCoef" DOUBLE PRECISION NOT NULL,
    "excessFund" DOUBLE PRECISION NOT NULL,
    "fundRemaining" DOUBLE PRECISION NOT NULL,
    "payDaysMethod" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payroll_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollLine" (
    "id" TEXT NOT NULL,
    "payrollId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "positionName" TEXT NOT NULL,
    "gradeCode" TEXT NOT NULL,
    "step" INTEGER NOT NULL,
    "board" BOOLEAN NOT NULL,
    "probation" BOOLEAN NOT NULL,
    "contractSalary" DOUBLE PRECISION NOT NULL,
    "stepSalary" DOUBLE PRECISION NOT NULL,
    "firstStepSalary" DOUBLE PRECISION NOT NULL,
    "titleSalary" DOUBLE PRECISION NOT NULL,
    "allowance" DOUBLE PRECISION NOT NULL,
    "personalTitleSalary" DOUBLE PRECISION NOT NULL,
    "payDays" DOUBLE PRECISION NOT NULL,
    "workedDays" DOUBLE PRECISION NOT NULL,
    "farSiteDays" DOUBLE PRECISION NOT NULL,
    "stoppedDays" DOUBLE PRECISION NOT NULL,
    "unpaidDays" DOUBLE PRECISION NOT NULL,
    "kpiScore" DOUBLE PRECISION,
    "disciplined" BOOLEAN NOT NULL DEFAULT false,
    "personalCoef" DOUBLE PRECISION NOT NULL,
    "k" DOUBLE PRECISION NOT NULL,
    "basePay" DOUBLE PRECISION NOT NULL,
    "bonusBefore" DOUBLE PRECISION NOT NULL,
    "bonus" DOUBLE PRECISION NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL,
    "excessBonus" DOUBLE PRECISION NOT NULL,
    "stopPay" DOUBLE PRECISION NOT NULL,
    "overtimeHours" DOUBLE PRECISION NOT NULL,
    "overtimePay" DOUBLE PRECISION NOT NULL,
    "overtimeExempt" DOUBLE PRECISION NOT NULL,
    "meal" DOUBLE PRECISION NOT NULL,
    "phone" DOUBLE PRECISION NOT NULL,
    "fuel" DOUBLE PRECISION NOT NULL,
    "farSiteFuel" DOUBLE PRECISION NOT NULL,
    "otherBonus" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "otherBonusNote" TEXT,
    "gross" DOUBLE PRECISION NOT NULL,
    "insuranceBase" DOUBLE PRECISION NOT NULL,
    "empBhxh" DOUBLE PRECISION NOT NULL,
    "empBhyt" DOUBLE PRECISION NOT NULL,
    "empBhtn" DOUBLE PRECISION NOT NULL,
    "empInsurance" DOUBLE PRECISION NOT NULL,
    "dependents" INTEGER NOT NULL,
    "taxable" DOUBLE PRECISION NOT NULL,
    "assessable" DOUBLE PRECISION NOT NULL,
    "tax" DOUBLE PRECISION NOT NULL,
    "otherDeduction" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "otherDeductionNote" TEXT,
    "net" DOUBLE PRECISION NOT NULL,
    "coBhxh" DOUBLE PRECISION NOT NULL,
    "coBhyt" DOUBLE PRECISION NOT NULL,
    "coBhtn" DOUBLE PRECISION NOT NULL,
    "kpcd" DOUBLE PRECISION NOT NULL,
    "totalCost" DOUBLE PRECISION NOT NULL,
    "overtimeDetail" JSONB NOT NULL,
    "insuranceEligible" BOOLEAN NOT NULL,
    "longTermTax" BOOLEAN NOT NULL,
    "taxCommitment" BOOLEAN NOT NULL,
    "phoneAllowance" DOUBLE PRECISION NOT NULL,
    "fuelAllowance" DOUBLE PRECISION NOT NULL,
    "farSiteEligible" BOOLEAN NOT NULL,

    CONSTRAINT "PayrollLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PayrollLine_payrollId_employeeId_key" ON "PayrollLine"("payrollId", "employeeId");

-- AddForeignKey
ALTER TABLE "CompanyKpiMonth" ADD CONSTRAINT "CompanyKpiMonth_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyKpiMonth" ADD CONSTRAINT "CompanyKpiMonth_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payroll" ADD CONSTRAINT "Payroll_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payroll" ADD CONSTRAINT "Payroll_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollLine" ADD CONSTRAINT "PayrollLine_payrollId_fkey" FOREIGN KEY ("payrollId") REFERENCES "Payroll"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollLine" ADD CONSTRAINT "PayrollLine_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Tham số tiền lương theo 02.4 và sheet "Tham so" của 02.8
INSERT INTO "PayrollPolicy" ("id", "updatedAt") VALUES (1, CURRENT_TIMESTAMP) ON CONFLICT ("id") DO NOTHING;

-- Khoản hỗ trợ theo chức danh (02.4 Điều 6). Chức danh chưa rõ thuộc nhóm nào để 0, Giám đốc chỉnh tại Thang lương, chức danh.
UPDATE "JobPosition" SET "phoneAllowance" = 500000 WHERE "id" IN ('GD', 'PGD_KT', 'PGD_KD');
UPDATE "JobPosition" SET "phoneAllowance" = 400000 WHERE "id" IN ('TP_KD', 'TP_KT', 'TP_HCKT');
UPDATE "JobPosition" SET "phoneAllowance" = 300000, "fuelAllowance" = 600000 WHERE "id" = 'NV_KD_DA';
UPDATE "JobPosition" SET "fuelAllowance" = 600000 WHERE "id" = 'NV_MKT';
UPDATE "JobPosition" SET "farSiteEligible" = true WHERE "id" IN ('GS_KS', 'TO_TRUONG', 'TO_PHO', 'KTV', 'CN_CS', 'LDPT');
