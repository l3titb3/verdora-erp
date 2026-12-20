-- Dự toán theo hạng mục (Dự án > Công trình > Hạng mục), thông số giá bán, lãi lỗ, tổng mức đầu tư tham khảo (Ken duyệt mẫu giao diện 20/12/2026)

-- AlterTable
ALTER TABLE "Estimate" ADD COLUMN     "hasBroker" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "investorCosts" JSONB,
ADD COLUMN     "isRenewal" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "priceLevel" TEXT NOT NULL DEFAULT 'MID',
ADD COLUMN     "projectName" TEXT,
ADD COLUMN     "segmentId" TEXT,
ADD COLUMN     "warranty" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "EstimateLine" ADD COLUMN     "itemId" TEXT;

-- CreateTable
CREATE TABLE "EstimateItem" (
    "id" TEXT NOT NULL,
    "estimateId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "note" TEXT,

    CONSTRAINT "EstimateItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EstimateItem_estimateId_idx" ON "EstimateItem"("estimateId");

-- AddForeignKey
ALTER TABLE "Estimate" ADD CONSTRAINT "Estimate_segmentId_fkey" FOREIGN KEY ("segmentId") REFERENCES "Segment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EstimateItem" ADD CONSTRAINT "EstimateItem_estimateId_fkey" FOREIGN KEY ("estimateId") REFERENCES "Estimate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EstimateLine" ADD CONSTRAINT "EstimateLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "EstimateItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Dự toán cũ có ghi "Hạng mục" ở thông tin chung: chuyển thành một hạng mục, gắn toàn bộ dòng vào hạng mục đó
INSERT INTO "EstimateItem" ("id", "estimateId", "sortOrder", "name")
SELECT 'hm' || md5(e."id" || random()::text), e."id", 1, e."item"
FROM "Estimate" e
WHERE e."item" IS NOT NULL AND btrim(e."item") <> '';

UPDATE "EstimateLine" l
SET "itemId" = i."id"
FROM "EstimateItem" i
WHERE i."estimateId" = l."estimateId";
