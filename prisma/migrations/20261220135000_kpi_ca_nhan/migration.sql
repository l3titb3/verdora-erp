-- AlterTable
ALTER TABLE "JobPosition" ADD COLUMN     "kpiTemplateCode" TEXT;

-- CreateTable
CREATE TABLE "KpiTemplate" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,

    CONSTRAINT "KpiTemplate_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "KpiTemplateItem" (
    "id" TEXT NOT NULL,
    "templateCode" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "weightPct" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "KpiTemplateItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiSheet" (
    "id" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "templateCode" TEXT,
    "positionName" TEXT NOT NULL,
    "boardComposite" BOOLEAN NOT NULL DEFAULT false,
    "forDirector" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'NHAP',
    "disciplined" BOOLEAN NOT NULL DEFAULT false,
    "safetyIncident" BOOLEAN NOT NULL DEFAULT false,
    "ownScore" DOUBLE PRECISION,
    "score" DOUBLE PRECISION,
    "grade" TEXT,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "assignedById" TEXT,
    "assignedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KpiSheet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiItem" (
    "id" TEXT NOT NULL,
    "sheetId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "weightPct" DOUBLE PRECISION NOT NULL,
    "plan" DOUBLE PRECISION,
    "actual" DOUBLE PRECISION,
    "rate" DOUBLE PRECISION,
    "points" DOUBLE PRECISION,
    "evidence" TEXT,

    CONSTRAINT "KpiItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "KpiSheet_month_employeeId_key" ON "KpiSheet"("month", "employeeId");

-- AddForeignKey
ALTER TABLE "JobPosition" ADD CONSTRAINT "JobPosition_kpiTemplateCode_fkey" FOREIGN KEY ("kpiTemplateCode") REFERENCES "KpiTemplate"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiTemplateItem" ADD CONSTRAINT "KpiTemplateItem_templateCode_fkey" FOREIGN KEY ("templateCode") REFERENCES "KpiTemplate"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiSheet" ADD CONSTRAINT "KpiSheet_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiSheet" ADD CONSTRAINT "KpiSheet_templateCode_fkey" FOREIGN KEY ("templateCode") REFERENCES "KpiTemplate"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiSheet" ADD CONSTRAINT "KpiSheet_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiSheet" ADD CONSTRAINT "KpiSheet_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiSheet" ADD CONSTRAINT "KpiSheet_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiItem" ADD CONSTRAINT "KpiItem_sheetId_fkey" FOREIGN KEY ("sheetId") REFERENCES "KpiSheet"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Bộ chỉ tiêu KPI mẫu 12 vị trí (02.9 sheet "Bo chi tieu"; 02.5 Chương III). Trọng số %, điều chỉnh khi giao chỉ tiêu tháng.
INSERT INTO "KpiTemplate" ("code", "name", "sortOrder") VALUES
  ('KPI_01', 'Giám đốc', 1),
  ('KPI_02', 'PGĐ phụ trách Kinh doanh', 2),
  ('KPI_03', 'Nhân viên kinh doanh', 3),
  ('KPI_04', 'Nhân viên Marketing - Online', 4),
  ('KPI_05', 'PGĐ phụ trách Kỹ thuật - Thi công', 5),
  ('KPI_06', 'Giám sát công trình', 6),
  ('KPI_07', 'Tổ trưởng chăm sóc - bảo trì', 7),
  ('KPI_08', 'Kỹ thuật viên / Công nhân', 8),
  ('KPI_09', 'Thủ kho - Quản lý vườn ươm', 9),
  ('KPI_10', 'Lái xe - Giao nhận', 10),
  ('KPI_11', 'Kế toán tổng hợp', 11),
  ('KPI_12', 'Hành chính - Nhân sự - Thủ quỹ', 12)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "KpiTemplateItem" ("id", "templateCode", "sortOrder", "name", "kind", "weightPct") VALUES
  ('KPI_01-1', 'KPI_01', 1, 'Doanh thu thuần (đồng)', 'CAO', 25),
  ('KPI_01-2', 'KPI_01', 2, 'Lợi nhuận trước thuế (đồng)', 'CAO', 25),
  ('KPI_01-3', 'KPI_01', 3, 'Dòng tiền thuần HĐKD (đồng)', 'CAO', 15),
  ('KPI_01-4', 'KPI_01', 4, 'Tỷ lệ nợ quá hạn > 30 ngày', 'THAP', 10),
  ('KPI_01-5', 'KPI_01', 5, 'Số khách hàng tổ chức ký mới', 'CAO', 10),
  ('KPI_01-6', 'KPI_01', 6, 'Hoàn thành lộ trình hệ thống quản trị', 'DAT', 10),
  ('KPI_01-7', 'KPI_01', 7, 'Không tai nạn LĐ nặng, không bị xử phạt', 'DAT', 5),
  ('KPI_02-1', 'KPI_02', 1, 'Doanh thu thuần đã thu tiền toàn Công ty (đồng)', 'CAO', 30),
  ('KPI_02-2', 'KPI_02', 2, 'Giá trị hợp đồng mới ký (đồng)', 'CAO', 20),
  ('KPI_02-3', 'KPI_02', 3, 'Biên lợi nhuận gộp bình quân hợp đồng bán ra', 'CAO', 15),
  ('KPI_02-4', 'KPI_02', 4, 'Tỷ lệ nợ quá hạn > 30 ngày', 'THAP', 15),
  ('KPI_02-5', 'KPI_02', 5, 'Tỷ lệ tái ký hợp đồng đến hạn', 'CAO', 10),
  ('KPI_02-6', 'KPI_02', 6, 'Khách hàng tiềm năng hợp lệ; thương hiệu theo kế hoạch', 'CAO', 10),
  ('KPI_03-1', 'KPI_03', 1, 'Doanh thu thuần đã thu tiền (đồng)', 'CAO', 40),
  ('KPI_03-2', 'KPI_03', 2, 'Số hợp đồng mới', 'CAO', 20),
  ('KPI_03-3', 'KPI_03', 3, 'Lượt tiếp cận khách hàng mới', 'CAO', 15),
  ('KPI_03-4', 'KPI_03', 4, 'Tỷ lệ nợ quá hạn khách hàng phụ trách', 'THAP', 15),
  ('KPI_03-5', 'KPI_03', 5, 'Tuân thủ báo cáo, cập nhật dữ liệu', 'DINH_TINH', 10),
  ('KPI_04-1', 'KPI_04', 1, 'Khách hàng tiềm năng hợp lệ', 'CAO', 35),
  ('KPI_04-2', 'KPI_04', 2, 'Chi phí / khách hàng tiềm năng (đồng)', 'THAP', 20),
  ('KPI_04-3', 'KPI_04', 3, 'Doanh thu bán online (đồng)', 'CAO', 25),
  ('KPI_04-4', 'KPI_04', 4, 'Bài đăng đúng kế hoạch', 'CAO', 10),
  ('KPI_04-5', 'KPI_04', 5, 'Chất lượng nội dung (PGĐ Kinh doanh chấm)', 'DINH_TINH', 10),
  ('KPI_05-1', 'KPI_05', 1, 'Chi phí trực tiếp thực tế / dự toán', 'THAP', 25),
  ('KPI_05-2', 'KPI_05', 2, 'Tỷ lệ công trình đúng tiến độ', 'CAO', 20),
  ('KPI_05-3', 'KPI_05', 3, 'Tỷ lệ cây sống trong bảo hành', 'CAO', 15),
  ('KPI_05-4', 'KPI_05', 4, 'Tỷ lệ dịch vụ duy trì đúng lịch, không giảm trừ', 'CAO', 15),
  ('KPI_05-5', 'KPI_05', 5, 'Chênh lệch kiểm kê kho, vườn ươm', 'THAP', 10),
  ('KPI_05-6', 'KPI_05', 6, 'Không TNLĐ, không bị xử phạt an toàn - môi trường', 'DAT', 15),
  ('KPI_06-1', 'KPI_06', 1, 'Tiến độ hoàn thành hạng mục đúng hạn', 'CAO', 30),
  ('KPI_06-2', 'KPI_06', 2, 'Nghiệm thu đạt lần đầu', 'CAO', 20),
  ('KPI_06-3', 'KPI_06', 3, 'Chi phí nhân công / định mức', 'THAP', 20),
  ('KPI_06-4', 'KPI_06', 4, 'Tuân thủ an toàn (không vi phạm)', 'DAT', 15),
  ('KPI_06-5', 'KPI_06', 5, 'Hồ sơ, nhật ký đầy đủ', 'DINH_TINH', 15),
  ('KPI_07-1', 'KPI_07', 1, 'Tỷ lệ lượt chăm sóc đúng lịch', 'CAO', 30),
  ('KPI_07-2', 'KPI_07', 2, 'Số cây phải thay ngoài kế hoạch', 'THAP', 25),
  ('KPI_07-3', 'KPI_07', 3, 'Số phản ánh của khách hàng', 'THAP', 20),
  ('KPI_07-4', 'KPI_07', 4, 'Vật tư sử dụng / định mức', 'THAP', 15),
  ('KPI_07-5', 'KPI_07', 5, 'Phiếu chăm sóc có xác nhận khách hàng', 'DINH_TINH', 10),
  ('KPI_08-1', 'KPI_08', 1, 'Ngày công thực tế / kế hoạch', 'CAO', 30),
  ('KPI_08-2', 'KPI_08', 2, 'Chất lượng công việc (tổ trưởng chấm)', 'DINH_TINH', 30),
  ('KPI_08-3', 'KPI_08', 3, 'Tuân thủ an toàn, bảo hộ', 'DAT', 20),
  ('KPI_08-4', 'KPI_08', 4, 'Giữ gìn công cụ, vật tư', 'DINH_TINH', 20),
  ('KPI_09-1', 'KPI_09', 1, 'Chênh lệch kiểm kê / giá trị tồn', 'THAP', 30),
  ('KPI_09-2', 'KPI_09', 2, 'Tỷ lệ cây hao hụt tại vườn', 'THAP', 25),
  ('KPI_09-3', 'KPI_09', 3, 'Tỷ lệ phiếu xuất đáp ứng đúng hẹn', 'CAO', 20),
  ('KPI_09-4', 'KPI_09', 4, 'Cập nhật thẻ kho, phiếu trong ngày', 'DAT', 15),
  ('KPI_09-5', 'KPI_09', 5, 'Hư hỏng cây do vận chuyển (số cây)', 'THAP', 10),
  ('KPI_10-1', 'KPI_10', 1, 'Tỷ lệ giao đúng hẹn', 'CAO', 35),
  ('KPI_10-2', 'KPI_10', 2, 'Hư hỏng cây do vận chuyển (số cây)', 'THAP', 25),
  ('KPI_10-3', 'KPI_10', 3, 'Nhiên liệu thực tế / định mức', 'THAP', 20),
  ('KPI_10-4', 'KPI_10', 4, 'Không vi phạm giao thông', 'DAT', 20),
  ('KPI_11-1', 'KPI_11', 1, 'Nộp báo cáo thuế, BHXH đúng hạn, không bị phạt', 'DAT', 25),
  ('KPI_11-2', 'KPI_11', 2, 'Báo cáo quản trị, phân bổ LN trước ngày 10', 'DAT', 25),
  ('KPI_11-3', 'KPI_11', 3, 'Chênh lệch quỹ khi kiểm kê (đồng)', 'THAP', 15),
  ('KPI_11-4', 'KPI_11', 4, 'Đối chiếu công nợ đúng hạn', 'CAO', 15),
  ('KPI_11-5', 'KPI_11', 5, 'Lương chi đúng ngày 05, không sai sót', 'DAT', 10),
  ('KPI_11-6', 'KPI_11', 6, 'Hồ sơ lưu trữ đầy đủ', 'DINH_TINH', 10),
  ('KPI_12-1', 'KPI_12', 1, 'Hồ sơ nhân sự, hợp đồng đầy đủ', 'DAT', 25),
  ('KPI_12-2', 'KPI_12', 2, 'Đăng ký, điều chỉnh BHXH đúng hạn', 'DAT', 25),
  ('KPI_12-3', 'KPI_12', 3, 'Chênh lệch quỹ tiền mặt (đồng)', 'THAP', 20),
  ('KPI_12-4', 'KPI_12', 4, 'Văn bản cấp số, lưu đúng quy định', 'DINH_TINH', 15),
  ('KPI_12-5', 'KPI_12', 5, 'Hậu cần, bảo hộ cấp phát đúng hạn', 'DINH_TINH', 15)
ON CONFLICT ("id") DO NOTHING;

-- Bộ chỉ tiêu mặc định theo chức danh (theo tên vị trí trong 02.9); chức danh khác chọn bộ chỉ tiêu khi lập phiếu
UPDATE "JobPosition" SET "kpiTemplateCode" = 'KPI_01' WHERE "id" = 'GD';
UPDATE "JobPosition" SET "kpiTemplateCode" = 'KPI_02' WHERE "id" = 'PGD_KD';
UPDATE "JobPosition" SET "kpiTemplateCode" = 'KPI_03' WHERE "id" = 'NV_KD_DA';
UPDATE "JobPosition" SET "kpiTemplateCode" = 'KPI_04' WHERE "id" = 'NV_MKT';
UPDATE "JobPosition" SET "kpiTemplateCode" = 'KPI_05' WHERE "id" = 'PGD_KT';
UPDATE "JobPosition" SET "kpiTemplateCode" = 'KPI_06' WHERE "id" = 'GS_KS';
UPDATE "JobPosition" SET "kpiTemplateCode" = 'KPI_07' WHERE "id" = 'TO_TRUONG';
UPDATE "JobPosition" SET "kpiTemplateCode" = 'KPI_08' WHERE "id" IN ('KTV', 'CN_CS', 'LDPT');
UPDATE "JobPosition" SET "kpiTemplateCode" = 'KPI_09' WHERE "id" = 'THU_KHO';
UPDATE "JobPosition" SET "kpiTemplateCode" = 'KPI_10' WHERE "id" = 'LAI_XE';
UPDATE "JobPosition" SET "kpiTemplateCode" = 'KPI_11' WHERE "id" = 'KT_TH';
UPDATE "JobPosition" SET "kpiTemplateCode" = 'KPI_12' WHERE "id" = 'HC_NS';
