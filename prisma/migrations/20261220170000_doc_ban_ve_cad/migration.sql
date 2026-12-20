-- CreateTable
CREATE TABLE "CadDrawing" (
    "id" TEXT NOT NULL,
    "estimateId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "version" TEXT,
    "areas" JSONB NOT NULL,
    "preview" JSONB NOT NULL,
    "stats" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "aiAt" TIMESTAMP(3),
    "aiModel" TEXT,

    CONSTRAINT "CadDrawing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CadSymbol" (
    "id" TEXT NOT NULL,
    "drawingId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "block" TEXT NOT NULL,
    "parent" TEXT,
    "layers" JSONB NOT NULL,
    "areaCounts" JSONB NOT NULL,
    "legendCount" INTEGER NOT NULL DEFAULT 0,
    "source" TEXT,
    "confidence" TEXT NOT NULL,
    "suggestedName" TEXT,
    "note" TEXT,
    "evidence" JSONB NOT NULL,
    "decision" TEXT,
    "plantName" TEXT,
    "priceItemId" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "pushedLineId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CadSymbol_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CadDrawing_estimateId_idx" ON "CadDrawing"("estimateId");

-- CreateIndex
CREATE UNIQUE INDEX "CadSymbol_drawingId_key_key" ON "CadSymbol"("drawingId", "key");

-- AddForeignKey
ALTER TABLE "CadDrawing" ADD CONSTRAINT "CadDrawing_estimateId_fkey" FOREIGN KEY ("estimateId") REFERENCES "Estimate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CadDrawing" ADD CONSTRAINT "CadDrawing_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CadSymbol" ADD CONSTRAINT "CadSymbol_drawingId_fkey" FOREIGN KEY ("drawingId") REFERENCES "CadDrawing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CadSymbol" ADD CONSTRAINT "CadSymbol_priceItemId_fkey" FOREIGN KEY ("priceItemId") REFERENCES "PriceItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CadSymbol" ADD CONSTRAINT "CadSymbol_pushedLineId_fkey" FOREIGN KEY ("pushedLineId") REFERENCES "EstimateLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

