-- CreateEnum
CREATE TYPE "BrokerKind" AS ENUM ('NOI_BO', 'BEN_NGOAI');

-- CreateEnum
CREATE TYPE "PayoutStatus" AS ENUM ('DE_NGHI', 'DA_DUYET', 'DA_CHI', 'HUY');

-- AlterTable
ALTER TABLE "CompanySetting" ADD COLUMN     "brokerChairLimit" DOUBLE PRECISION NOT NULL DEFAULT 50000000,
ADD COLUMN     "brokerDepositCap" DOUBLE PRECISION NOT NULL DEFAULT 20,
ADD COLUMN     "brokerFirstPct" DOUBLE PRECISION NOT NULL DEFAULT 40,
ADD COLUMN     "brokerMinRate" DOUBLE PRECISION NOT NULL DEFAULT 2,
ADD COLUMN     "brokerReserveDays" INTEGER NOT NULL DEFAULT 90,
ADD COLUMN     "cashFundLimit" DOUBLE PRECISION NOT NULL DEFAULT 5000000,
ADD COLUMN     "overheadRate" DOUBLE PRECISION NOT NULL DEFAULT 12,
ADD COLUMN     "slogan" TEXT;

-- AlterTable
ALTER TABLE "Contract" ADD COLUMN     "brokerFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "brokerRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "brokerRegistrationId" TEXT,
ADD COLUMN     "opsRoleId" TEXT,
ADD COLUMN     "rolesAssignedAt" TIMESTAMP(3),
ADD COLUMN     "rolesAssignedById" TEXT,
ADD COLUMN     "salesRoleId" TEXT,
ADD COLUMN     "techRoleId" TEXT;

-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "brokerFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "brokerRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "contributionMargin" DOUBLE PRECISION,
ADD COLUMN     "isRenewal" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "marginAfterBroker" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Receivable" ADD COLUMN     "isAdvance" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Segment" DROP COLUMN "bonusRate",
ADD COLUMN     "brokerRate" DOUBLE PRECISION,
ADD COLUMN     "brokerRenewalRate" DOUBLE PRECISION,
ADD COLUMN     "largeOrderMinValue" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "BrokerRegistration" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "kind" "BrokerKind" NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "externalOrg" BOOLEAN NOT NULL DEFAULT false,
    "idNumber" TEXT,
    "agreementNo" TEXT,
    "bankAccount" TEXT,
    "attested" BOOLEAN NOT NULL DEFAULT false,
    "shareNote" TEXT,
    "registeredAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "confirmedById" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "chairApprovedById" TEXT,
    "chairApprovedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrokerRegistration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrokerPayout" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "taxWithheld" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "invoiceNo" TEXT,
    "status" "PayoutStatus" NOT NULL DEFAULT 'DE_NGHI',
    "requestedById" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "paidDate" TIMESTAMP(3),
    "transferRef" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrokerPayout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BrokerRegistration_opportunityId_key" ON "BrokerRegistration"("opportunityId");

-- CreateIndex
CREATE INDEX "BrokerPayout_contractId_idx" ON "BrokerPayout"("contractId");

-- CreateIndex
CREATE INDEX "BrokerPayout_status_idx" ON "BrokerPayout"("status");

-- AddForeignKey
ALTER TABLE "BrokerRegistration" ADD CONSTRAINT "BrokerRegistration_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrokerRegistration" ADD CONSTRAINT "BrokerRegistration_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrokerRegistration" ADD CONSTRAINT "BrokerRegistration_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrokerRegistration" ADD CONSTRAINT "BrokerRegistration_chairApprovedById_fkey" FOREIGN KEY ("chairApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_brokerRegistrationId_fkey" FOREIGN KEY ("brokerRegistrationId") REFERENCES "BrokerRegistration"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_salesRoleId_fkey" FOREIGN KEY ("salesRoleId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_techRoleId_fkey" FOREIGN KEY ("techRoleId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_opsRoleId_fkey" FOREIGN KEY ("opsRoleId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_rolesAssignedById_fkey" FOREIGN KEY ("rolesAssignedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrokerPayout" ADD CONSTRAINT "BrokerPayout_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrokerPayout" ADD CONSTRAINT "BrokerPayout_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrokerPayout" ADD CONSTRAINT "BrokerPayout_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Dữ liệu theo bộ hồ sơ Final
-- Thông tin công ty: số điện thoại, dòng giới thiệu (chỉ thay khi còn giá trị bản V3)
UPDATE "CompanySetting" SET "phone" = '0969 279 286' WHERE "phone" = '0963 789 535';
UPDATE "CompanySetting" SET "slogan" = 'Cây xanh - Cây cảnh - Cây trang trí - Cảnh quan - Chăm sóc, bảo trì cây xanh' WHERE "slogan" IS NULL;

-- QC-KD-01 Điều 4: mức chi môi giới; Quy chế 05.1 Điều 4.1: mã công trình bán buôn từ 20 triệu đồng
UPDATE "Segment" SET "brokerRate" = 5 WHERE "id" IN ('THI_CONG', 'HA_TANG');
UPDATE "Segment" SET "brokerRate" = 5, "brokerRenewalRate" = 2 WHERE "id" IN ('CHAM_SOC', 'CHO_THUE');
UPDATE "Segment" SET "brokerRate" = 3, "brokerRenewalRate" = 1 WHERE "id" = 'VSMT';
UPDATE "Segment" SET "brokerRate" = 3, "largeOrderMinValue" = 50000000, "projectCodeMinValue" = 20000000 WHERE "id" = 'BAN_BUON';

-- Khoản tạm ứng tạo khi ký hợp đồng
UPDATE "Receivable" SET "isAdvance" = true WHERE "docNo" = 'Tạm ứng đợt 1';

-- Báo giá đã lập trước khi có chi phí môi giới: biên sau môi giới bằng biên gộp; biên LNĐG = biên gộp - chi phí chung
UPDATE "Quote" SET "marginAfterBroker" = "grossMargin";
UPDATE "Quote" q SET "contributionMargin" = ROUND((q."grossMargin" - c."overheadRate")::numeric, 1)
FROM "Segment" s, "CompanySetting" c
WHERE s."id" = q."segmentId" AND c."id" = 1 AND s."contributionFloor" IS NOT NULL
  AND (s."largeOrderMinValue" IS NULL OR q."subtotal" >= s."largeOrderMinValue");
