-- Chuyển đổi sang Công ty TNHH VERDORA: vai trò Chủ tịch HĐTV, cấp HĐTV, hợp đồng thiết kế, tham số theo hồ sơ VERDORA
-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'CHU_TICH_HDTV';

-- AlterEnum
ALTER TYPE "ContractType" ADD VALUE 'THIET_KE';

-- AlterEnum
ALTER TYPE "SignerLevel" ADD VALUE 'HDTV';

-- AlterTable
ALTER TABLE "CompanySetting" ADD COLUMN     "chairman" TEXT,
ADD COLUMN     "englishName" TEXT,
ADD COLUMN     "hdtvContractPct" DOUBLE PRECISION NOT NULL DEFAULT 50,
ADD COLUMN     "totalAssets" DOUBLE PRECISION NOT NULL DEFAULT 1000000000,
ALTER COLUMN "quoteGdThreshold" SET DEFAULT 50000000,
ALTER COLUMN "pgdSignLimit" SET DEFAULT 100000000,
ALTER COLUMN "gdSignLimit" SET DEFAULT 250000000,
ALTER COLUMN "overheadRate" SET DEFAULT 14;

-- AlterTable
ALTER TABLE "Segment" ADD COLUMN     "planLine" TEXT;

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "region" TEXT,
ADD COLUMN     "relatedParty" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "relatedPartyNote" TEXT,
ADD COLUMN     "shortName" TEXT,
ADD COLUMN     "sourceGroup" TEXT;

-- AlterTable
ALTER TABLE "Opportunity" ADD COLUMN     "stateFunded" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Contract" ADD COLUMN     "resolutionDate" TIMESTAMP(3),
ADD COLUMN     "resolutionNo" TEXT;

