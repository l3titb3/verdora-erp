-- CreateEnum
CREATE TYPE "RetailChannel" AS ENUM ('TAI_VUON', 'WEBSITE', 'ZALO', 'FACEBOOK', 'TIKTOK', 'SAN_TMDT');

-- CreateEnum
CREATE TYPE "RetailWarrantyGroup" AS ENUM ('CAY_LON', 'CAY_NHO', 'HOA_THEO_MUA', 'CHAU_VAT_TU');

-- CreateEnum
CREATE TYPE "RetailClaimKind" AS ENUM ('LOI_GIAO', 'BAO_HANH');

-- CreateEnum
CREATE TYPE "RetailClaimStatus" AS ENUM ('CHO_KIEM_TRA', 'CHO_DUYET', 'DA_XU_LY', 'TU_CHOI');

-- CreateEnum
CREATE TYPE "RetailClaimResult" AS ENUM ('GIAO_BU', 'THAY_CAY', 'HOAN_TIEN', 'KHONG_BAO_HANH');

-- AlterTable
ALTER TABLE "CompanySetting" ADD COLUMN     "retailOrderMax" DOUBLE PRECISION NOT NULL DEFAULT 50000000,
ADD COLUMN     "retailWarrantyLargeDays" INTEGER NOT NULL DEFAULT 90,
ADD COLUMN     "retailWarrantySmallDays" INTEGER NOT NULL DEFAULT 30;

-- CreateTable
CREATE TABLE "RetailOrder" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "deliveryDate" TIMESTAMP(3) NOT NULL,
    "channel" "RetailChannel" NOT NULL,
    "customerName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address" TEXT,
    "organization" BOOLEAN NOT NULL DEFAULT false,
    "marketingConsent" BOOLEAN NOT NULL DEFAULT false,
    "paymentMethod" "PaymentMethod" NOT NULL,
    "invoiceNo" TEXT,
    "vatRate" DOUBLE PRECISION NOT NULL,
    "subtotal" DOUBLE PRECISION NOT NULL,
    "vatAmount" DOUBLE PRECISION NOT NULL,
    "total" DOUBLE PRECISION NOT NULL,
    "careLight" TEXT,
    "careWater" TEXT,
    "careFertilizer" TEXT,
    "careNote" TEXT,
    "sellerId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RetailOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RetailLine" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productId" TEXT,
    "name" TEXT NOT NULL,
    "spec" TEXT,
    "unit" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unitPrice" DOUBLE PRECISION NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "warrantyGroup" "RetailWarrantyGroup" NOT NULL,
    "warrantyDays" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RetailLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RetailClaim" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "lineId" TEXT,
    "kind" "RetailClaimKind" NOT NULL,
    "reportedAt" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "evidence" TEXT,
    "status" "RetailClaimStatus" NOT NULL DEFAULT 'CHO_KIEM_TRA',
    "result" "RetailClaimResult",
    "cause" TEXT,
    "replacedQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "value" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "outsidePolicy" BOOLEAN NOT NULL DEFAULT false,
    "resolvedAt" TIMESTAMP(3),
    "decidedById" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RetailClaim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RetailOrder_number_key" ON "RetailOrder"("number");

-- CreateIndex
CREATE INDEX "RetailOrder_deliveryDate_idx" ON "RetailOrder"("deliveryDate");

-- CreateIndex
CREATE UNIQUE INDEX "RetailOrder_year_seq_key" ON "RetailOrder"("year", "seq");

-- CreateIndex
CREATE INDEX "RetailClaim_orderId_idx" ON "RetailClaim"("orderId");

-- AddForeignKey
ALTER TABLE "RetailOrder" ADD CONSTRAINT "RetailOrder_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetailOrder" ADD CONSTRAINT "RetailOrder_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetailLine" ADD CONSTRAINT "RetailLine_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "RetailOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetailClaim" ADD CONSTRAINT "RetailClaim_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "RetailOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetailClaim" ADD CONSTRAINT "RetailClaim_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetailClaim" ADD CONSTRAINT "RetailClaim_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

