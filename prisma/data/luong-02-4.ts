/**
 * Thang lương, bảng lương (Phụ lục 01) và Lương chức danh (Điều 3b) theo Quy chế tiền lương, tiền thưởng, phúc lợi
 * (hồ sơ 02.4), mức lương tối thiểu vùng II 5.080.000 đồng/tháng (từ 01/01/2027).
 * Số liệu chép nguyên văn từ văn bản; migration 20261214200000_nhan_su_hop_dong_lao_dong nạp vào bảng PayGrade, JobPosition.
 * Khi Nhà nước điều chỉnh lương tối thiểu vùng, sửa tại phần mềm theo quy chế sửa đổi, không sửa tệp này.
 */
export const MIN_WAGE_REGION_II_2027 = 5_080_000

export type PayGradeData = { code: string; name: string; steps: number[] }

export const PAY_GRADES: PayGradeData[] = [
  { code: 'B1', name: 'Giám đốc', steps: [10_160_000, 10_414_000, 10_668_000] },
  { code: 'B2', name: 'Phó Giám đốc', steps: [9_618_000, 9_872_000, 10_126_000] },
  { code: 'B3', name: 'Kế toán trưởng (khi bổ nhiệm)', steps: [7_451_000, 7_807_000, 8_163_000, 8_519_000, 8_875_000, 9_231_000] },
  { code: 'C1', name: 'Trưởng phòng Kinh doanh - Marketing; Trưởng phòng Kỹ thuật - Thi công', steps: [6_773_000, 7_129_000, 7_485_000, 7_841_000, 8_197_000, 8_553_000] },
  { code: 'C2', name: 'Trưởng phòng Hành chính - Kế toán; Phó phòng Kinh doanh; Phó phòng Kỹ thuật - Thi công', steps: [6_604_000, 6_960_000, 7_316_000, 7_672_000, 8_028_000, 8_384_000] },
  { code: 'C3', name: 'Giám sát công trình, Kỹ sư cảnh quan; Tổ trưởng kinh doanh', steps: [6_435_000, 6_791_000, 7_147_000, 7_503_000, 7_859_000, 8_215_000] },
  { code: 'C4', name: 'Tổ trưởng thi công; Tổ trưởng chăm sóc - môi trường; Kế toán tổng hợp; Thủ kho - quản lý vườn ươm', steps: [6_096_000, 6_452_000, 6_808_000, 7_164_000, 7_520_000, 7_876_000] },
  { code: 'C5', name: 'Tổ phó thi công; Tổ phó chăm sóc - môi trường', steps: [5_588_000, 5_944_000, 6_300_000, 6_656_000, 7_012_000, 7_368_000] },
  { code: 'D1', name: 'Nhân viên kế toán', steps: [5_453_000, 5_656_000, 5_859_000, 6_062_000, 6_316_000, 6_570_000] },
  { code: 'D2', name: 'Nhân viên kinh doanh, marketing, hành chính - nhân sự - thủ quỹ; Kỹ thuật viên cây xanh', steps: [5_419_000, 5_622_000, 5_825_000, 6_028_000, 6_282_000, 6_536_000] },
  { code: 'D3', name: 'Lái xe, nhân viên giao nhận', steps: [5_385_000, 5_537_000, 5_689_000, 5_943_000] },
  { code: 'D4', name: 'Nhân viên bán hàng; thủ kho cửa hàng', steps: [5_351_000, 5_554_000, 5_757_000, 5_960_000, 6_163_000, 6_366_000] },
  { code: 'D5', name: 'Công nhân, lao động phổ thông; nhân viên chăm sóc cây xanh, vệ sinh môi trường, tạp vụ, bảo vệ', steps: [5_080_000, 5_436_000, 5_639_000, 5_842_000, 6_096_000, 6_350_000] },
]

/** Khối theo bảng Điều 3b: BGĐ, KD (Kinh doanh), KT (Kỹ thuật - Thi công), KV (Kho - vườn ươm), HCKT (Hành chính - Kế toán) */
export type JobPositionData = { id: string; department: 'BGD' | 'KD' | 'KT' | 'KV' | 'HCKT'; name: string; coefficient: number; titleSalary: number; gradeCode: string }

export const JOB_POSITIONS: JobPositionData[] = [
  { id: 'GD', department: 'BGD', name: 'Giám đốc', coefficient: 3.6, titleSalary: 18_288_000, gradeCode: 'B1' },
  { id: 'PGD_KT', department: 'BGD', name: 'Phó Giám đốc phụ trách Kỹ thuật - Thi công', coefficient: 3.276, titleSalary: 16_642_000, gradeCode: 'B2' },
  { id: 'PGD_KD', department: 'BGD', name: 'Phó Giám đốc phụ trách Kinh doanh', coefficient: 3.276, titleSalary: 16_642_000, gradeCode: 'B2' },
  { id: 'KTT', department: 'HCKT', name: 'Kế toán trưởng (khi bổ nhiệm)', coefficient: 3.06, titleSalary: 15_545_000, gradeCode: 'B3' },
  { id: 'TP_KD', department: 'KD', name: 'Trưởng phòng Kinh doanh - Marketing (khi bổ nhiệm)', coefficient: 2.7, titleSalary: 13_716_000, gradeCode: 'C1' },
  { id: 'PP_KD', department: 'KD', name: 'Phó phòng Kinh doanh', coefficient: 2.43, titleSalary: 12_344_000, gradeCode: 'C2' },
  { id: 'TT_KD', department: 'KD', name: 'Tổ trưởng kinh doanh', coefficient: 2.025, titleSalary: 10_287_000, gradeCode: 'C3' },
  { id: 'NV_KD_DA', department: 'KD', name: 'Nhân viên kinh doanh dự án - HORECA', coefficient: 1.755, titleSalary: 8_915_000, gradeCode: 'D2' },
  { id: 'NV_MKT', department: 'KD', name: 'Nhân viên Marketing - bán hàng online', coefficient: 1.485, titleSalary: 7_544_000, gradeCode: 'D2' },
  { id: 'NV_BH', department: 'KD', name: 'Nhân viên bán hàng', coefficient: 1.485, titleSalary: 7_544_000, gradeCode: 'D4' },
  { id: 'TP_KT', department: 'KT', name: 'Trưởng phòng Kỹ thuật - Thi công (khi bổ nhiệm)', coefficient: 2.7, titleSalary: 13_716_000, gradeCode: 'C1' },
  { id: 'PP_KT', department: 'KT', name: 'Phó phòng Kỹ thuật - Thi công', coefficient: 2.43, titleSalary: 12_344_000, gradeCode: 'C2' },
  { id: 'GS_KS', department: 'KT', name: 'Giám sát công trình / Kỹ sư cảnh quan', coefficient: 2.16, titleSalary: 10_973_000, gradeCode: 'C3' },
  { id: 'TO_TRUONG', department: 'KT', name: 'Tổ trưởng thi công; Tổ trưởng chăm sóc - môi trường', coefficient: 1.89, titleSalary: 9_601_000, gradeCode: 'C4' },
  { id: 'TO_PHO', department: 'KT', name: 'Tổ phó thi công; Tổ phó chăm sóc - môi trường', coefficient: 1.62, titleSalary: 8_230_000, gradeCode: 'C5' },
  { id: 'THU_KHO', department: 'KV', name: 'Thủ kho - quản lý vườn ươm', coefficient: 1.62, titleSalary: 8_230_000, gradeCode: 'C4' },
  { id: 'LAI_XE', department: 'KV', name: 'Lái xe - giao nhận', coefficient: 1.566, titleSalary: 7_955_000, gradeCode: 'D3' },
  { id: 'KTV', department: 'KT', name: 'Kỹ thuật viên cây xanh', coefficient: 1.485, titleSalary: 7_544_000, gradeCode: 'D2' },
  { id: 'CN_CS', department: 'KT', name: 'Công nhân chăm sóc cây xanh - vệ sinh môi trường', coefficient: 1.35, titleSalary: 6_858_000, gradeCode: 'D5' },
  { id: 'LDPT', department: 'KT', name: 'Lao động phổ thông, phụ việc', coefficient: 1.215, titleSalary: 6_172_000, gradeCode: 'D5' },
  { id: 'TP_HCKT', department: 'HCKT', name: 'Trưởng phòng Hành chính - Kế toán (khi bổ nhiệm)', coefficient: 2.412, titleSalary: 12_253_000, gradeCode: 'C2' },
  { id: 'KT_TH', department: 'HCKT', name: 'Kế toán tổng hợp (phụ trách kế toán)', coefficient: 1.6884, titleSalary: 8_577_000, gradeCode: 'C4' },
  { id: 'NV_KT', department: 'HCKT', name: 'Nhân viên kế toán', coefficient: 1.3266, titleSalary: 6_739_000, gradeCode: 'D1' },
  { id: 'HC_NS', department: 'HCKT', name: 'Hành chính - Nhân sự - Thủ quỹ', coefficient: 1.4472, titleSalary: 7_352_000, gradeCode: 'D2' },
]
