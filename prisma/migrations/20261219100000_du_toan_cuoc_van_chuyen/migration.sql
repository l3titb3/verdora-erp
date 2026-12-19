-- AlterEnum
ALTER TYPE "EstimateLineKind" ADD VALUE 'VAN_CHUYEN';

-- AlterTable
ALTER TABLE "EstimateLine" ADD COLUMN     "transport" JSONB;
