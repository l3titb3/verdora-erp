-- CreateTable
CREATE TABLE "QuickPrice" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "location" TEXT,
    "priceDate" TIMESTAMP(3) NOT NULL,
    "segmentId" TEXT NOT NULL,
    "customerId" TEXT,
    "customerName" TEXT,
    "opportunityId" TEXT,
    "contingencyPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "hasBroker" BOOLEAN NOT NULL DEFAULT false,
    "isRenewal" BOOLEAN NOT NULL DEFAULT false,
    "warranty" BOOLEAN NOT NULL DEFAULT false,
    "vatRate" DOUBLE PRECISION NOT NULL,
    "level" TEXT NOT NULL DEFAULT 'MID',
    "note" TEXT,
    "quoteId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuickPrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuickPriceLine" (
    "id" TEXT NOT NULL,
    "quickPriceId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unitCost" DOUBLE PRECISION,
    "wastagePct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "source" TEXT,

    CONSTRAINT "QuickPriceLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "QuickPrice_number_key" ON "QuickPrice"("number");

-- CreateIndex
CREATE UNIQUE INDEX "QuickPrice_quoteId_key" ON "QuickPrice"("quoteId");

-- CreateIndex
CREATE INDEX "QuickPrice_createdById_idx" ON "QuickPrice"("createdById");

-- AddForeignKey
ALTER TABLE "QuickPrice" ADD CONSTRAINT "QuickPrice_segmentId_fkey" FOREIGN KEY ("segmentId") REFERENCES "Segment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuickPrice" ADD CONSTRAINT "QuickPrice_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuickPrice" ADD CONSTRAINT "QuickPrice_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuickPrice" ADD CONSTRAINT "QuickPrice_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuickPrice" ADD CONSTRAINT "QuickPrice_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuickPriceLine" ADD CONSTRAINT "QuickPriceLine_quickPriceId_fkey" FOREIGN KEY ("quickPriceId") REFERENCES "QuickPrice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

