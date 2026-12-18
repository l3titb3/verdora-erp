-- CreateEnum
CREATE TYPE "VerifyLevel" AS ENUM ('A', 'B', 'C');

-- CreateEnum
CREATE TYPE "NormSetKind" AS ENUM ('XAY_DUNG', 'DUY_TRI');

-- CreateEnum
CREATE TYPE "ResourceKind" AS ENUM ('VL', 'NC', 'MAY');

-- CreateEnum
CREATE TYPE "PriceTableKind" AS ENUM ('NHAN_CONG', 'CA_MAY', 'VAT_LIEU', 'BAO_GIA');

-- CreateEnum
CREATE TYPE "CostRateKind" AS ENUM ('CPC_TRUC_TIEP', 'CPC_NHAN_CONG', 'KHONG_XD_KL', 'TNCT', 'NHA_TAM');

-- CreateEnum
CREATE TYPE "EstimateLineKind" AS ENUM ('DINH_MUC', 'BAO_GIA');

-- AlterTable
ALTER TABLE "CompanySetting" ADD COLUMN     "estimatePriceStaleMonths" INTEGER NOT NULL DEFAULT 3;

-- CreateTable
CREATE TABLE "LegalBasis" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "issuer" TEXT,
    "issuedDate" TIMESTAMP(3),
    "effectiveDate" TIMESTAMP(3),
    "expiredDate" TIMESTAMP(3),
    "url" TEXT,
    "verify" "VerifyLevel" NOT NULL DEFAULT 'C',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LegalBasis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NormSet" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "NormSetKind" NOT NULL DEFAULT 'XAY_DUNG',
    "legalBasisId" TEXT NOT NULL,
    "referenceOnly" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "NormSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CostResource" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "kind" "ResourceKind" NOT NULL,

    CONSTRAINT "CostResource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Norm" (
    "id" TEXT NOT NULL,
    "normSetId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NHAP',
    "enteredById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Norm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NormComponent" (
    "id" TEXT NOT NULL,
    "normId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "NormComponent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceTable" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "PriceTableKind" NOT NULL,
    "region" TEXT,
    "legalBasisId" TEXT,
    "supplier" TEXT,
    "quoteRef" TEXT,
    "quoteDate" TIMESTAMP(3),
    "effectiveDate" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3),
    "includes" TEXT,
    "isTest" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'NHAP',
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceTable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceItem" (
    "id" TEXT NOT NULL,
    "priceTableId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "note" TEXT,

    CONSTRAINT "PriceItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CostRate" (
    "id" TEXT NOT NULL,
    "legalBasisId" TEXT NOT NULL,
    "kind" "CostRateKind" NOT NULL,
    "category" TEXT NOT NULL,
    "upToBillion" DOUBLE PRECISION,
    "rate" DOUBLE PRECISION NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CostRate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Estimate" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "previousId" TEXT,
    "title" TEXT NOT NULL,
    "item" TEXT,
    "location" TEXT,
    "region" TEXT,
    "estimateDate" TIMESTAMP(3) NOT NULL,
    "opportunityId" TEXT,
    "contractId" TEXT,
    "laborTableId" TEXT,
    "machineTableId" TEXT,
    "materialTableId" TEXT,
    "workCategory" TEXT,
    "campCategory" TEXT,
    "scaleBillion" DOUBLE PRECISION,
    "overheadBase" TEXT NOT NULL DEFAULT 'T',
    "overheadRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "undefinedRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "profitRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "campRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "vatRate" DOUBLE PRECISION NOT NULL,
    "rateNote" TEXT,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NHAP',
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "quoteId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Estimate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EstimateLine" (
    "id" TEXT NOT NULL,
    "estimateId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "section" TEXT,
    "kind" "EstimateLineKind" NOT NULL,
    "normId" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "quantityNote" TEXT,
    "kVl" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "kNc" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "kM" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "adjustReason" TEXT,
    "components" JSONB NOT NULL,
    "priceTableId" TEXT,
    "source" TEXT,
    "unitVl" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "unitNc" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "unitM" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "amountVl" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "amountNc" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "amountM" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "EstimateLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LegalBasis_code_key" ON "LegalBasis"("code");

-- CreateIndex
CREATE UNIQUE INDEX "NormSet_code_key" ON "NormSet"("code");

-- CreateIndex
CREATE UNIQUE INDEX "CostResource_code_key" ON "CostResource"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Norm_normSetId_code_key" ON "Norm"("normSetId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "PriceItem_priceTableId_resourceId_key" ON "PriceItem"("priceTableId", "resourceId");

-- CreateIndex
CREATE INDEX "CostRate_kind_category_idx" ON "CostRate"("kind", "category");

-- CreateIndex
CREATE UNIQUE INDEX "Estimate_previousId_key" ON "Estimate"("previousId");

-- CreateIndex
CREATE INDEX "Estimate_status_idx" ON "Estimate"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Estimate_year_seq_version_key" ON "Estimate"("year", "seq", "version");

-- AddForeignKey
ALTER TABLE "NormSet" ADD CONSTRAINT "NormSet_legalBasisId_fkey" FOREIGN KEY ("legalBasisId") REFERENCES "LegalBasis"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Norm" ADD CONSTRAINT "Norm_normSetId_fkey" FOREIGN KEY ("normSetId") REFERENCES "NormSet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Norm" ADD CONSTRAINT "Norm_enteredById_fkey" FOREIGN KEY ("enteredById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Norm" ADD CONSTRAINT "Norm_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NormComponent" ADD CONSTRAINT "NormComponent_normId_fkey" FOREIGN KEY ("normId") REFERENCES "Norm"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NormComponent" ADD CONSTRAINT "NormComponent_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "CostResource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceTable" ADD CONSTRAINT "PriceTable_legalBasisId_fkey" FOREIGN KEY ("legalBasisId") REFERENCES "LegalBasis"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceTable" ADD CONSTRAINT "PriceTable_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceTable" ADD CONSTRAINT "PriceTable_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceItem" ADD CONSTRAINT "PriceItem_priceTableId_fkey" FOREIGN KEY ("priceTableId") REFERENCES "PriceTable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceItem" ADD CONSTRAINT "PriceItem_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "CostResource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostRate" ADD CONSTRAINT "CostRate_legalBasisId_fkey" FOREIGN KEY ("legalBasisId") REFERENCES "LegalBasis"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Estimate" ADD CONSTRAINT "Estimate_previousId_fkey" FOREIGN KEY ("previousId") REFERENCES "Estimate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Estimate" ADD CONSTRAINT "Estimate_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Estimate" ADD CONSTRAINT "Estimate_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Estimate" ADD CONSTRAINT "Estimate_laborTableId_fkey" FOREIGN KEY ("laborTableId") REFERENCES "PriceTable"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Estimate" ADD CONSTRAINT "Estimate_machineTableId_fkey" FOREIGN KEY ("machineTableId") REFERENCES "PriceTable"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Estimate" ADD CONSTRAINT "Estimate_materialTableId_fkey" FOREIGN KEY ("materialTableId") REFERENCES "PriceTable"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Estimate" ADD CONSTRAINT "Estimate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Estimate" ADD CONSTRAINT "Estimate_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EstimateLine" ADD CONSTRAINT "EstimateLine_estimateId_fkey" FOREIGN KEY ("estimateId") REFERENCES "Estimate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EstimateLine" ADD CONSTRAINT "EstimateLine_normId_fkey" FOREIGN KEY ("normId") REFERENCES "Norm"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EstimateLine" ADD CONSTRAINT "EstimateLine_priceTableId_fkey" FOREIGN KEY ("priceTableId") REFERENCES "PriceTable"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Văn bản căn cứ (danh mục Ken duyệt 18/12/2026)
INSERT INTO "LegalBasis" ("id","code","title","issuer","issuedDate","effectiveDate","url","verify","note") VALUES ('lb_luat_xd_135_2025','135/2025/QH15','Luật Xây dựng','Quốc hội','2025-12-10','2026-07-01',NULL,'B'::"VerifyLevel",'Thay Luật Xây dựng 2014. Ngày ban hành là ngày thông qua.');
INSERT INTO "LegalBasis" ("id","code","title","issuer","issuedDate","effectiveDate","url","verify","note") VALUES ('lb_nd_206_2026','206/2026/NĐ-CP','Nghị định quy định chi tiết về quản lý chi phí đầu tư xây dựng','Chính phủ','2026-06-15','2026-07-01',NULL,'B'::"VerifyLevel",'Thay Nghị định 10/2021/NĐ-CP. Định mức, giá xây dựng ban hành trước 01/7/2026 tiếp tục được tham khảo đến khi rà soát, cập nhật.');
INSERT INTO "LegalBasis" ("id","code","title","issuer","issuedDate","effectiveDate","url","verify","note") VALUES ('lb_tt_36_2026','36/2026/TT-BXD','Hướng dẫn một số nội dung, phương pháp xác định và quản lý chi phí đầu tư xây dựng','Bộ Xây dựng','2026-06-26','2026-07-01','https://datafiles.chinhphu.vn/cpp/files/vbpq/2026/7/36-bxd.signed.pdf','A'::"VerifyLevel",'Phụ lục III: chi phí chung, thu nhập chịu thuế tính trước, nhà tạm (Bảng 3.3 đến 3.8). Thay TT 11/2021, TT 14/2023.');
INSERT INTO "LegalBasis" ("id","code","title","issuer","issuedDate","effectiveDate","url","verify","note") VALUES ('lb_tt_37_2026','37/2026/TT-BXD','Hướng dẫn phương pháp xác định định mức dự toán và các chỉ tiêu kinh tế kỹ thuật','Bộ Xây dựng','2026-06-26','2026-07-01','https://datafiles.chinhphu.vn/cpp/files/vbpq/2026/7/37-bxd.signed.pdf','A'::"VerifyLevel",'Phụ lục III: giá nhân công, nhóm nhân công (Bảng 3.1). Thay TT 13/2021.');
INSERT INTO "LegalBasis" ("id","code","title","issuer","issuedDate","effectiveDate","url","verify","note") VALUES ('lb_tt_38_2026','38/2026/TT-BXD','Ban hành định mức xây dựng','Bộ Xây dựng','2026-06-26','2026-07-01','https://datafiles.chinhphu.vn/cpp/files/vbpq/2026/7/38-bxd.signed.pdf','A'::"VerifyLevel",'Phụ lục II: định mức dự toán xây dựng công trình; Phụ lục VI: sửa chữa và bảo dưỡng. Thay TT 12/2021, TT 09/2024, TT 08/2025. Công văn 9947/BXD-VPB ngày 29/6/2026 phát hành bản phụ lục thay thế.');
INSERT INTO "LegalBasis" ("id","code","title","issuer","issuedDate","effectiveDate","url","verify","note") VALUES ('lb_tt_12_2024','12/2024/TT-BXD','Hướng dẫn phương pháp xác định và quản lý chi phí dịch vụ sự nghiệp công chiếu sáng đô thị, cây xanh đô thị','Bộ Xây dựng','2024-12-18','2025-02-15',NULL,'B'::"VerifyLevel",'UBND tỉnh ban hành định mức áp dụng tại địa phương. Chưa xác nhận còn hiệu lực sau 01/7/2026.');
INSERT INTO "LegalBasis" ("id","code","title","issuer","issuedDate","effectiveDate","url","verify","note") VALUES ('lb_qd_38_bxd_2025','38/QĐ-BXD','Định mức kinh tế - kỹ thuật dịch vụ cây xanh đô thị','Bộ Xây dựng','2025-01-17','2025-01-17',NULL,'B'::"VerifyLevel",'Để UBND tỉnh tham khảo, vận dụng. Chương I duy trì thảm cỏ, II cây trang trí, III cây bóng mát. Không có định mức trồng mới.');
INSERT INTO "LegalBasis" ("id","code","title","issuer","issuedDate","effectiveDate","url","verify","note") VALUES ('lb_qd_486_sxd_2025','486/QĐ-SXD','Công bố đơn giá nhân công, giá ca máy và thiết bị thi công xây dựng năm 2025 tỉnh Khánh Hòa','Sở Xây dựng tỉnh Khánh Hòa','2025-12-09',NULL,NULL,'B'::"VerifyLevel",NULL);
INSERT INTO "LegalBasis" ("id","code","title","issuer","issuedDate","effectiveDate","url","verify","note") VALUES ('lb_qd_45_sxd_2026','45/QĐ-SXD','Điều chỉnh, bổ sung đơn giá nhân công, giá ca máy và thiết bị thi công xây dựng tỉnh Khánh Hòa','Sở Xây dựng tỉnh Khánh Hòa','2026-01-20',NULL,NULL,'B'::"VerifyLevel",'Điều chỉnh danh mục khu vực (Phụ lục 1, 2 QĐ 486); bổ sung bảng giá ca máy theo TT 60/2025, áp dụng từ 15/02/2026.');
INSERT INTO "LegalBasis" ("id","code","title","issuer","issuedDate","effectiveDate","url","verify","note") VALUES ('lb_qd_646_sxd_2026','646/QĐ-SXD','Công bố đơn giá nhân công xây dựng chuyển đổi trên địa bàn tỉnh Khánh Hòa','Sở Xây dựng tỉnh Khánh Hòa','2026-07-03',NULL,'https://cdn.thuvienphapluat.vn/uploads/DanLuat-BanAn/2026/7/646.pdf','B'::"VerifyLevel",'Hiệu lực từ ngày ký. Ngày ban hành theo nguồn thứ cấp; bản PDF đã đọc để trống số và ngày. Khu vực 2: phường Nha Trang, Ninh Hòa, Cam Ranh và một số xã; khu vực 3: Diên Khánh, Cam Lâm, Ninh Phước, Ninh Sơn, Thuận Nam...; khu vực 4: còn lại.');
INSERT INTO "LegalBasis" ("id","code","title","issuer","issuedDate","effectiveDate","url","verify","note") VALUES ('lb_tb_12676_sxd_2026','12676/SXD-KTVLXD','Công bố giá vật liệu xây dựng tháng 10 năm 2026 trên địa bàn tỉnh Khánh Hòa','Sở Xây dựng tỉnh Khánh Hòa','2026-11-06',NULL,'https://cdn.thuvienphapluat.vn/uploads/khoinghiep/2026/11/16/phu-luc-khanh-hoa.pdf','B'::"VerifyLevel",'Không có nhóm cây xanh, cỏ, đất trồng, phân bón.');
INSERT INTO "LegalBasis" ("id","code","title","issuer","issuedDate","effectiveDate","url","verify","note") VALUES ('lb_7383_sxd_2026','7383/SXD-KTVLXD','Công bố giá vật liệu xây dựng tháng 6 năm 2026 trên địa bàn tỉnh Khánh Hòa','Sở Xây dựng tỉnh Khánh Hòa','2026-07-07',NULL,'https://media.vatlieuxaydung.org.vn/media/gia-vlxd/2026/sxd_khanh_hoa_gia_vlxd_t6_2026.pdf','B'::"VerifyLevel",'Ngày theo chữ ký số.');

-- Bộ định mức
INSERT INTO "NormSet" ("id","code","name","kind","legalBasisId","referenceOnly") VALUES ('ns_tt38_pl2','TT38-2026-PL2','Định mức dự toán xây dựng công trình (Phụ lục II TT 38/2026/TT-BXD)','XAY_DUNG'::"NormSetKind",'lb_tt_38_2026',false);
INSERT INTO "NormSet" ("id","code","name","kind","legalBasisId","referenceOnly") VALUES ('ns_tt38_pl6','TT38-2026-PL6','Định mức dự toán sửa chữa và bảo dưỡng công trình xây dựng (Phụ lục VI TT 38/2026/TT-BXD)','XAY_DUNG'::"NormSetKind",'lb_tt_38_2026',false);
INSERT INTO "NormSet" ("id","code","name","kind","legalBasisId","referenceOnly") VALUES ('ns_qd38_2025','QD38-BXD-2025','Định mức kinh tế - kỹ thuật dịch vụ cây xanh đô thị (QĐ 38/QĐ-BXD, tham khảo)','DUY_TRI'::"NormSetKind",'lb_qd_38_bxd_2025',true);

-- Tỷ lệ chi phí, Phụ lục III TT 36/2026/TT-BXD (Bảng 3.3 đến 3.7, đơn vị %)
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_001','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Dân dụng',40,7.3,1);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_002','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Dân dụng',60,7.1,2);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_003','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Dân dụng',100,6.7,3);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_004','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Dân dụng',300,6.5,4);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_005','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Dân dụng',500,6.2,5);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_006','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Dân dụng',750,6.1,6);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_007','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Dân dụng',1000,6.0,7);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_008','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Dân dụng',NULL,5.8,8);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_009','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Công nghiệp',40,6.2,9);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_010','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Công nghiệp',60,6.0,10);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_011','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Công nghiệp',100,5.6,11);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_012','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Công nghiệp',300,5.3,12);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_013','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Công nghiệp',500,5.1,13);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_014','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Công nghiệp',750,5.0,14);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_015','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Công nghiệp',1000,4.9,15);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_016','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Công nghiệp',NULL,4.6,16);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_017','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Giao thông',40,6.2,17);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_018','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Giao thông',60,6.0,18);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_019','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Giao thông',100,5.6,19);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_020','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Giao thông',300,5.3,20);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_021','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Giao thông',500,5.1,21);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_022','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Giao thông',750,5.0,22);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_023','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Giao thông',1000,4.9,23);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_024','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Giao thông',NULL,4.6,24);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_025','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Nông nghiệp và môi trường',40,6.1,25);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_026','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Nông nghiệp và môi trường',60,5.9,26);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_027','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Nông nghiệp và môi trường',100,5.5,27);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_028','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Nông nghiệp và môi trường',300,5.3,28);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_029','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Nông nghiệp và môi trường',500,5.1,29);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_030','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Nông nghiệp và môi trường',750,5.0,30);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_031','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Nông nghiệp và môi trường',1000,4.8,31);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_032','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Nông nghiệp và môi trường',NULL,4.6,32);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_033','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Hạ tầng kỹ thuật',40,5.5,33);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_034','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Hạ tầng kỹ thuật',60,5.3,34);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_035','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Hạ tầng kỹ thuật',100,5.0,35);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_036','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Hạ tầng kỹ thuật',300,4.8,36);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_037','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Hạ tầng kỹ thuật',500,4.5,37);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_038','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Hạ tầng kỹ thuật',750,4.4,38);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_039','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Hạ tầng kỹ thuật',1000,4.3,39);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_040','lb_tt_36_2026','CPC_TRUC_TIEP'::"CostRateKind",'Hạ tầng kỹ thuật',NULL,4.0,40);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_041','lb_tt_36_2026','CPC_NHAN_CONG'::"CostRateKind",'Nông nghiệp và môi trường thi công hoàn toàn thủ công',15,51,41);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_042','lb_tt_36_2026','CPC_NHAN_CONG'::"CostRateKind",'Nông nghiệp và môi trường thi công hoàn toàn thủ công',50,48,42);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_043','lb_tt_36_2026','CPC_NHAN_CONG'::"CostRateKind",'Nông nghiệp và môi trường thi công hoàn toàn thủ công',100,45,43);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_044','lb_tt_36_2026','CPC_NHAN_CONG'::"CostRateKind",'Nông nghiệp và môi trường thi công hoàn toàn thủ công',NULL,42,44);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_045','lb_tt_36_2026','KHONG_XD_KL'::"CostRateKind",'Dân dụng',NULL,2.5,45);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_046','lb_tt_36_2026','KHONG_XD_KL'::"CostRateKind",'Công nghiệp',NULL,2.0,46);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_047','lb_tt_36_2026','KHONG_XD_KL'::"CostRateKind",'Giao thông',NULL,2.0,47);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_048','lb_tt_36_2026','KHONG_XD_KL'::"CostRateKind",'Nông nghiệp và môi trường',NULL,2.0,48);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_049','lb_tt_36_2026','KHONG_XD_KL'::"CostRateKind",'Hạ tầng kỹ thuật',NULL,2.0,49);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_050','lb_tt_36_2026','TNCT'::"CostRateKind",'Dân dụng',NULL,5.5,50);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_051','lb_tt_36_2026','TNCT'::"CostRateKind",'Công nghiệp',NULL,6.0,51);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_052','lb_tt_36_2026','TNCT'::"CostRateKind",'Giao thông',NULL,6.0,52);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_053','lb_tt_36_2026','TNCT'::"CostRateKind",'Nông nghiệp và môi trường',NULL,5.5,53);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_054','lb_tt_36_2026','TNCT'::"CostRateKind",'Hạ tầng kỹ thuật',NULL,5.5,54);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_055','lb_tt_36_2026','NHA_TAM'::"CostRateKind",'Công trình xây dựng theo tuyến',15,2.2,55);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_056','lb_tt_36_2026','NHA_TAM'::"CostRateKind",'Công trình xây dựng theo tuyến',100,2.0,56);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_057','lb_tt_36_2026','NHA_TAM'::"CostRateKind",'Công trình xây dựng theo tuyến',500,1.9,57);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_058','lb_tt_36_2026','NHA_TAM'::"CostRateKind",'Công trình xây dựng theo tuyến',1000,1.8,58);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_059','lb_tt_36_2026','NHA_TAM'::"CostRateKind",'Công trình xây dựng theo tuyến',NULL,1.7,59);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_060','lb_tt_36_2026','NHA_TAM'::"CostRateKind",'Công trình xây dựng còn lại',15,1.1,60);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_061','lb_tt_36_2026','NHA_TAM'::"CostRateKind",'Công trình xây dựng còn lại',100,1.0,61);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_062','lb_tt_36_2026','NHA_TAM'::"CostRateKind",'Công trình xây dựng còn lại',500,0.95,62);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_063','lb_tt_36_2026','NHA_TAM'::"CostRateKind",'Công trình xây dựng còn lại',1000,0.9,63);
INSERT INTO "CostRate" ("id","legalBasisId","kind","category","upToBillion","rate","sortOrder") VALUES ('cr_tt36_064','lb_tt_36_2026','NHA_TAM'::"CostRateKind",'Công trình xây dựng còn lại',NULL,0.85,64);
