-- AlterTable
ALTER TABLE "CompanySetting" ADD COLUMN     "laborWarnDays" INTEGER NOT NULL DEFAULT 30;

-- CreateTable
CREATE TABLE "PayGrade" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "steps" DOUBLE PRECISION[],

    CONSTRAINT "PayGrade_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "JobPosition" (
    "id" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "coefficient" DOUBLE PRECISION NOT NULL,
    "titleSalary" DOUBLE PRECISION NOT NULL,
    "gradeCode" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "JobPosition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Employee" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "gender" TEXT,
    "birthDate" TIMESTAMP(3),
    "phone" TEXT,
    "positionId" TEXT NOT NULL,
    "userId" TEXT,
    "relatedToMember" BOOLEAN NOT NULL DEFAULT false,
    "startDate" TIMESTAMP(3) NOT NULL,
    "leftDate" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LaborContract" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "employeeId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "parentId" TEXT,
    "probationLevel" TEXT,
    "positionId" TEXT NOT NULL,
    "gradeCode" TEXT NOT NULL,
    "step" INTEGER NOT NULL,
    "salary" DOUBLE PRECISION NOT NULL,
    "allowance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "projectCode" TEXT,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "hdtvResolution" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NHAP',
    "signedAt" TIMESTAMP(3),
    "signedById" TEXT,
    "terminatedAt" TIMESTAMP(3),
    "terminationReason" TEXT,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LaborContract_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Employee_code_key" ON "Employee"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_userId_key" ON "Employee"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "LaborContract_number_key" ON "LaborContract"("number");

-- CreateIndex
CREATE INDEX "LaborContract_employeeId_idx" ON "LaborContract"("employeeId");

-- AddForeignKey
ALTER TABLE "JobPosition" ADD CONSTRAINT "JobPosition_gradeCode_fkey" FOREIGN KEY ("gradeCode") REFERENCES "PayGrade"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_positionId_fkey" FOREIGN KEY ("positionId") REFERENCES "JobPosition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LaborContract" ADD CONSTRAINT "LaborContract_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LaborContract" ADD CONSTRAINT "LaborContract_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "LaborContract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LaborContract" ADD CONSTRAINT "LaborContract_positionId_fkey" FOREIGN KEY ("positionId") REFERENCES "JobPosition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LaborContract" ADD CONSTRAINT "LaborContract_signedById_fkey" FOREIGN KEY ("signedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LaborContract" ADD CONSTRAINT "LaborContract_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Thang lương, bảng lương (02.4 Phụ lục 01) và Lương chức danh (02.4 Điều 3b), lương tối thiểu vùng II 5.080.000 đồng (prisma/data/luong-02-4.ts)
INSERT INTO "PayGrade" ("code", "name", "steps") VALUES
  ('B1', 'Giám đốc', ARRAY[10160000, 10414000, 10668000]::DOUBLE PRECISION[]),
  ('B2', 'Phó Giám đốc', ARRAY[9618000, 9872000, 10126000]::DOUBLE PRECISION[]),
  ('B3', 'Kế toán trưởng (khi bổ nhiệm)', ARRAY[7451000, 7807000, 8163000, 8519000, 8875000, 9231000]::DOUBLE PRECISION[]),
  ('C1', 'Trưởng phòng Kinh doanh - Marketing; Trưởng phòng Kỹ thuật - Thi công', ARRAY[6773000, 7129000, 7485000, 7841000, 8197000, 8553000]::DOUBLE PRECISION[]),
  ('C2', 'Trưởng phòng Hành chính - Kế toán; Phó phòng Kinh doanh; Phó phòng Kỹ thuật - Thi công', ARRAY[6604000, 6960000, 7316000, 7672000, 8028000, 8384000]::DOUBLE PRECISION[]),
  ('C3', 'Giám sát công trình, Kỹ sư cảnh quan; Tổ trưởng kinh doanh', ARRAY[6435000, 6791000, 7147000, 7503000, 7859000, 8215000]::DOUBLE PRECISION[]),
  ('C4', 'Tổ trưởng thi công; Tổ trưởng chăm sóc - môi trường; Kế toán tổng hợp; Thủ kho - quản lý vườn ươm', ARRAY[6096000, 6452000, 6808000, 7164000, 7520000, 7876000]::DOUBLE PRECISION[]),
  ('C5', 'Tổ phó thi công; Tổ phó chăm sóc - môi trường', ARRAY[5588000, 5944000, 6300000, 6656000, 7012000, 7368000]::DOUBLE PRECISION[]),
  ('D1', 'Nhân viên kế toán', ARRAY[5453000, 5656000, 5859000, 6062000, 6316000, 6570000]::DOUBLE PRECISION[]),
  ('D2', 'Nhân viên kinh doanh, marketing, hành chính - nhân sự - thủ quỹ; Kỹ thuật viên cây xanh', ARRAY[5419000, 5622000, 5825000, 6028000, 6282000, 6536000]::DOUBLE PRECISION[]),
  ('D3', 'Lái xe, nhân viên giao nhận', ARRAY[5385000, 5537000, 5689000, 5943000]::DOUBLE PRECISION[]),
  ('D4', 'Nhân viên bán hàng; thủ kho cửa hàng', ARRAY[5351000, 5554000, 5757000, 5960000, 6163000, 6366000]::DOUBLE PRECISION[]),
  ('D5', 'Công nhân, lao động phổ thông; nhân viên chăm sóc cây xanh, vệ sinh môi trường, tạp vụ, bảo vệ', ARRAY[5080000, 5436000, 5639000, 5842000, 6096000, 6350000]::DOUBLE PRECISION[])
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "JobPosition" ("id", "department", "name", "coefficient", "titleSalary", "gradeCode", "sortOrder") VALUES
  ('GD', 'BGD', 'Giám đốc', 3.6, 18288000, 'B1', 1),
  ('PGD_KT', 'BGD', 'Phó Giám đốc phụ trách Kỹ thuật - Thi công', 3.276, 16642000, 'B2', 2),
  ('PGD_KD', 'BGD', 'Phó Giám đốc phụ trách Kinh doanh', 3.276, 16642000, 'B2', 3),
  ('KTT', 'HCKT', 'Kế toán trưởng (khi bổ nhiệm)', 3.06, 15545000, 'B3', 4),
  ('TP_KD', 'KD', 'Trưởng phòng Kinh doanh - Marketing (khi bổ nhiệm)', 2.7, 13716000, 'C1', 5),
  ('PP_KD', 'KD', 'Phó phòng Kinh doanh', 2.43, 12344000, 'C2', 6),
  ('TT_KD', 'KD', 'Tổ trưởng kinh doanh', 2.025, 10287000, 'C3', 7),
  ('NV_KD_DA', 'KD', 'Nhân viên kinh doanh dự án - HORECA', 1.755, 8915000, 'D2', 8),
  ('NV_MKT', 'KD', 'Nhân viên Marketing - bán hàng online', 1.485, 7544000, 'D2', 9),
  ('NV_BH', 'KD', 'Nhân viên bán hàng', 1.485, 7544000, 'D4', 10),
  ('TP_KT', 'KT', 'Trưởng phòng Kỹ thuật - Thi công (khi bổ nhiệm)', 2.7, 13716000, 'C1', 11),
  ('PP_KT', 'KT', 'Phó phòng Kỹ thuật - Thi công', 2.43, 12344000, 'C2', 12),
  ('GS_KS', 'KT', 'Giám sát công trình / Kỹ sư cảnh quan', 2.16, 10973000, 'C3', 13),
  ('TO_TRUONG', 'KT', 'Tổ trưởng thi công; Tổ trưởng chăm sóc - môi trường', 1.89, 9601000, 'C4', 14),
  ('TO_PHO', 'KT', 'Tổ phó thi công; Tổ phó chăm sóc - môi trường', 1.62, 8230000, 'C5', 15),
  ('THU_KHO', 'KV', 'Thủ kho - quản lý vườn ươm', 1.62, 8230000, 'C4', 16),
  ('LAI_XE', 'KV', 'Lái xe - giao nhận', 1.566, 7955000, 'D3', 17),
  ('KTV', 'KT', 'Kỹ thuật viên cây xanh', 1.485, 7544000, 'D2', 18),
  ('CN_CS', 'KT', 'Công nhân chăm sóc cây xanh - vệ sinh môi trường', 1.35, 6858000, 'D5', 19),
  ('LDPT', 'KT', 'Lao động phổ thông, phụ việc', 1.215, 6172000, 'D5', 20),
  ('TP_HCKT', 'HCKT', 'Trưởng phòng Hành chính - Kế toán (khi bổ nhiệm)', 2.412, 12253000, 'C2', 21),
  ('KT_TH', 'HCKT', 'Kế toán tổng hợp (phụ trách kế toán)', 1.6884, 8577000, 'C4', 22),
  ('NV_KT', 'HCKT', 'Nhân viên kế toán', 1.3266, 6739000, 'D1', 23),
  ('HC_NS', 'HCKT', 'Hành chính - Nhân sự - Thủ quỹ', 1.4472, 7352000, 'D2', 24)
ON CONFLICT ("id") DO NOTHING;
