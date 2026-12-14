-- AlterTable
ALTER TABLE "CompanySetting" ADD COLUMN     "minSurvivalRate" DOUBLE PRECISION NOT NULL DEFAULT 95,
ADD COLUMN     "offBudgetApprovalLimit" DOUBLE PRECISION NOT NULL DEFAULT 2000000,
ADD COLUMN     "offBudgetChairReport" DOUBLE PRECISION NOT NULL DEFAULT 10000000,
ADD COLUMN     "overrunReportPct" DOUBLE PRECISION NOT NULL DEFAULT 5,
ADD COLUMN     "settlementDays" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "warrantyCheckDays" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "warrantyReservePct" DOUBLE PRECISION NOT NULL DEFAULT 3;


-- AlterTable
ALTER TABLE "ProjectBudget" ADD COLUMN     "settledOverheadRate" DOUBLE PRECISION,
ADD COLUMN     "settledWarrantyPct" DOUBLE PRECISION;

-- Công trình đã chốt quyết toán trước khi có cột: ghi lại tỷ lệ đang áp dụng lúc chốt (CPC theo Thiết lập, dự phòng bảo hành 3%)
UPDATE "ProjectBudget" SET "settledOverheadRate" = (SELECT "overheadRate" FROM "CompanySetting" WHERE "id" = 1), "settledWarrantyPct" = 3 WHERE "settledAt" IS NOT NULL;
