-- CreateEnum
CREATE TYPE "TenderMethod" AS ENUM ('DAU_THAU_RONG_RAI', 'CHAO_HANG_CANH_TRANH', 'CHI_DINH_THAU', 'DAT_HANG_CONG_ICH', 'THAU_TU_NHAN', 'KHAC');

-- CreateEnum
CREATE TYPE "TenderStatus" AS ENUM ('THEO_DOI', 'THAM_DU', 'KHONG_THAM_DU', 'DA_NOP', 'TRUNG_THAU', 'KHONG_TRUNG', 'HUY');

-- CreateTable
CREATE TABLE "Tender" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "inviter" TEXT NOT NULL,
    "investor" TEXT,
    "customerId" TEXT,
    "segmentId" TEXT NOT NULL,
    "method" "TenderMethod" NOT NULL,
    "stateFunded" BOOLEAN NOT NULL DEFAULT false,
    "eProcurement" BOOLEAN NOT NULL DEFAULT true,
    "noticeNo" TEXT,
    "link" TEXT,
    "packageValue" DOUBLE PRECISION,
    "issuedDate" TIMESTAMP(3),
    "closingAt" TIMESTAMP(3),
    "criteria" JSONB,
    "assessmentNote" TEXT,
    "assessedById" TEXT,
    "assessedAt" TIMESTAMP(3),
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "bidPrice" DOUBLE PRECISION,
    "bidSecurityAmount" DOUBLE PRECISION,
    "bidSecurityBank" TEXT,
    "bidSecurityRef" TEXT,
    "bidSecurityExpiry" TIMESTAMP(3),
    "submittedAt" TIMESTAMP(3),
    "submissionRef" TEXT,
    "resultDate" TIMESTAMP(3),
    "winnerName" TEXT,
    "winnerPrice" DOUBLE PRECISION,
    "perfSecurityAmount" DOUBLE PRECISION,
    "perfSecurityExpiry" TIMESTAMP(3),
    "contractId" TEXT,
    "lessons" TEXT,
    "status" "TenderStatus" NOT NULL DEFAULT 'THEO_DOI',
    "ownerId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tender_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Tender_status_idx" ON "Tender"("status");

-- CreateIndex
CREATE INDEX "Tender_closingAt_idx" ON "Tender"("closingAt");

-- AddForeignKey
ALTER TABLE "Tender" ADD CONSTRAINT "Tender_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tender" ADD CONSTRAINT "Tender_segmentId_fkey" FOREIGN KEY ("segmentId") REFERENCES "Segment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tender" ADD CONSTRAINT "Tender_assessedById_fkey" FOREIGN KEY ("assessedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tender" ADD CONSTRAINT "Tender_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tender" ADD CONSTRAINT "Tender_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tender" ADD CONSTRAINT "Tender_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tender" ADD CONSTRAINT "Tender_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

