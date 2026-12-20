import { roundQuantity } from './estimate'

/**
 * Mẫu cấu kiện cây xanh (mẫu giao diện Ken duyệt 20/12/2026, mục 1B): nhập số giàn, số cây hoặc diện tích, phần mềm
 * tự sinh các dòng công tác với khối lượng và diễn giải. Hệ số lấy theo công thức khối lượng của file dự toán KCN Dốc Đá
 * Trắng (bản 11.11, sheet "2. KL dao ho - gian HG"): nhập 44 giàn ra đúng khối lượng tuyến N1, nhập 68 ra đúng tuyến D2.
 * Riêng đắp đất móng giàn là hệ số quy đổi từ khối lượng file nguồn (0,6248 100m3 cho 44 giàn = 1,42 m3/giàn).
 * Mã định mức phải có trong danh mục đã duyệt; dòng cây, cọc chọn từ báo giá nhà cung cấp đã duyệt.
 */

export type TemplateRow =
  | { type: 'NORM'; code: string; purpose: string; unit: string; formula: string; qty: (n: number) => number; section: string }
  | { type: 'PLANT' | 'STAKE'; purpose: string; unit: string; formula: string; qty: (n: number) => number; section: string; optional?: boolean }

export type Template = { key: string; name: string; description: string; inputLabel: string; inputUnit: string; rows: TemplateRow[]; plantLabel?: string; stakeLabel?: string; note: string }

const n100 = (k: number) => (n: number) => (n * k) / 100
const norm = (code: string, purpose: string, unit: string, formula: string, qty: (n: number) => number, section: string): TemplateRow => ({ type: 'NORM', code, purpose, unit, formula, qty, section })

const GIAN_HO = 'Hố trồng hoa giấy'
const GIAN_MONG = 'Móng giàn hoa giấy'
const GIAN_KHUNG = 'Khung giàn hoa giấy'

export const TEMPLATES: Template[] = [
  {
    key: 'GIAN_HOA_GIAY',
    name: 'Giàn hoa giấy trên nền đá',
    description: 'Hố trồng, móng bê tông cốt thép, đỉnh móng, khung thép, cây hoa giấy',
    inputLabel: 'Số giàn',
    inputUnit: 'giàn',
    plantLabel: 'Cây hoa giấy (báo giá đã duyệt), 1 cây mỗi giàn',
    rows: [
      norm('AB.25123', 'Đào hố trồng hoa giấy, đất cấp III', '100m3', 'N × 0,1215 / 100', n100(0.1215), GIAN_HO),
      norm('AB.51812', 'Phá đá hố trồng hoa giấy, đá cấp IV', '100m3', 'N × 0,5265 / 100', n100(0.5265), GIAN_HO),
      norm('AB.55311', 'Xúc đá hố trồng lên phương tiện', '100m3', 'Bằng khối lượng phá đá hố: N × 0,5265 / 100', n100(0.5265), GIAN_HO),
      norm('AB.56411', 'Vận chuyển đá hố trồng, ô tô 12 tấn, cự ly ≤ 1000 m', '100m3', 'Bằng khối lượng phá đá hố: N × 0,5265 / 100', n100(0.5265), GIAN_HO),
      norm('AB.41433', 'Vận chuyển đất hố trồng, ô tô 10 tấn, cự ly ≤ 1000 m', '100m3', 'Bằng khối lượng đào hố: N × 0,1215 / 100', n100(0.1215), GIAN_HO),
      norm('AB.51812', 'Phá đá móng giàn, đá cấp IV', '100m3', 'N × 1,7 × 1 × (1,7 - 0,15) / 100', (n) => (n * 1.7 * 1 * 1.55) / 100, GIAN_MONG),
      norm('AB.55311', 'Xúc đá móng giàn lên phương tiện', '100m3', 'Bằng khối lượng phá đá móng: N × 1,7 × 1 × 1,55 / 100', (n) => (n * 1.7 * 1 * 1.55) / 100, GIAN_MONG),
      norm('AB.56411', 'Vận chuyển đá móng giàn, ô tô 12 tấn, cự ly ≤ 1000 m', '100m3', 'Bằng khối lượng phá đá móng: N × 1,7 × 1 × 1,55 / 100', (n) => (n * 1.7 * 1 * 1.55) / 100, GIAN_MONG),
      norm('AB.25123', 'Đào móng giàn phần đất, đất cấp III', '100m3', 'N × 1,7 × 1 × 0,15 / 100', (n) => (n * 1.7 * 1 * 0.15) / 100, GIAN_MONG),
      norm('AF.11110', 'Bê tông lót móng đá 2x4 mác 100', 'm3', 'N × 1,7 × 1 × 0,1', (n) => n * 1.7 * 1 * 0.1, GIAN_MONG),
      norm('AF.11210', 'Bê tông móng đá 1x2 mác 250', 'm3', 'N × (1,7 × 1 × 0,6 + 0,7 × 0,4 × 1,15)', (n) => n * (1.7 * 1 * 0.6 + 0.7 * 0.4 * 1.15), GIAN_MONG),
      norm('AF.89441', 'Ván khuôn móng giàn', '100m2', 'N × (2 × 2,7 × 0,6 + 2 × 1,1 × 1,15) / 100', (n) => (n * (2 * 2.7 * 0.6 + 2 * 1.1 * 1.15)) / 100, GIAN_MONG),
      norm('AB.65120', 'Đắp đất móng giàn, đầm cầm tay', '100m3', 'N × 1,42 / 100 (hệ số quy đổi từ file nguồn)', n100(1.42), GIAN_MONG),
      norm('AF.61110', 'Cốt thép móng đường kính ≤ 10 mm', 'tấn', 'N × (14,21 + 13,8) / 1000', (n) => (n * (14.21 + 13.8)) / 1000, GIAN_MONG),
      norm('AF.61120', 'Cốt thép móng đường kính > 10 mm', 'tấn', 'N × 55,3 / 1000', (n) => (n * 55.3) / 1000, GIAN_MONG),
      norm('AI.11132', 'Gia công đỉnh móng giàn', 'tấn', 'N × (22,61 + 3,52) / 1000', (n) => (n * (22.61 + 3.52)) / 1000, GIAN_MONG),
      norm('AI.61111', 'Lắp dựng đỉnh móng giàn', 'tấn', 'N × (22,61 + 3,52) / 1000', (n) => (n * (22.61 + 3.52)) / 1000, GIAN_MONG),
      norm('SB.82220', 'Sơn mạ kẽm đỉnh móng', 'm2', 'N × 0,4 × 0,7', (n) => n * 0.4 * 0.7, GIAN_MONG),
      norm('AI.11911', 'Gia công khung giàn hoa giấy', 'tấn', 'N × (63,71 + 9,93 + 55,5 + 5,71) / 1000', (n) => (n * (63.71 + 9.93 + 55.5 + 5.71)) / 1000, GIAN_KHUNG),
      norm('AI.63311', 'Lắp dựng khung giàn hoa giấy', 'tấn', 'N × (63,71 + 9,93 + 55,5 + 5,71) / 1000', (n) => (n * (63.71 + 9.93 + 55.5 + 5.71)) / 1000, GIAN_KHUNG),
      { type: 'PLANT', purpose: 'Cây hoa giấy trồng giàn', unit: 'cây', formula: 'N', qty: (n) => n, section: GIAN_KHUNG },
    ],
    note: 'Đối chiếu: nhập 44 giàn ra đúng khối lượng các dòng giàn của tuyến N1, nhập 68 ra đúng tuyến D2 (file KCN Dốc Đá Trắng bản 11.11, sheet 2). File nguồn gộp gia công và lắp dựng đỉnh móng, khung giàn trên một dòng; phần mềm tách thành hai mã, cùng khối lượng.',
  },
  {
    key: 'HO_CAY_BONG_MAT',
    name: 'Hố trồng cây bóng mát',
    description: 'Đào hố đất cấp III, vận chuyển đất, cây, cọc chống 4 cọc mỗi cây',
    inputLabel: 'Số cây',
    inputUnit: 'cây',
    plantLabel: 'Cây bóng mát (báo giá đã duyệt)',
    stakeLabel: 'Cọc chống (báo giá đã duyệt), 4 cọc mỗi cây; bỏ trống nếu giá cây đã gồm cọc',
    rows: [
      norm('AB.25123', 'Đào hố trồng cây bóng mát, đất cấp III', '100m3', 'N × 0,4027 / 100', n100(0.4027), 'Hố trồng cây bóng mát'),
      norm('AB.41433', 'Vận chuyển đất hố trồng, ô tô 10 tấn, cự ly ≤ 1000 m', '100m3', 'Bằng khối lượng đào hố: N × 0,4027 / 100', n100(0.4027), 'Hố trồng cây bóng mát'),
      { type: 'PLANT', purpose: 'Cây bóng mát', unit: 'cây', formula: 'N', qty: (n) => n, section: 'Cây trồng' },
      { type: 'STAKE', purpose: 'Cọc chống cây', unit: 'cọc', formula: 'N × 4', qty: (n) => n * 4, section: 'Cây trồng', optional: true },
    ],
    note: 'Hệ số đào hố 0,4027 m3 mỗi cây theo công thức file KCN Dốc Đá Trắng bản 11.11.',
  },
  {
    key: 'THAM_CO_NEN_DA',
    name: 'Thảm cỏ, cây viền trên nền đá',
    description: 'Đào đá dày 0,1 m, vận chuyển đá, trồng cỏ hoặc cây viền',
    inputLabel: 'Diện tích',
    inputUnit: 'm2',
    plantLabel: 'Cỏ hoặc cây viền (báo giá đã duyệt, đơn vị m2)',
    rows: [
      norm('AB.51911', 'Đào đá cấp IV nền trồng bằng máy, dày 0,1 m', '100m3', 'S × 0,1 / 100', n100(0.1), 'Thảm cỏ nền đá'),
      norm('AB.56411', 'Vận chuyển đá nền trồng, ô tô 12 tấn, cự ly ≤ 1000 m', '100m3', 'Bằng khối lượng đào đá: S × 0,1 / 100', n100(0.1), 'Thảm cỏ nền đá'),
      { type: 'PLANT', purpose: 'Cỏ, cây viền trồng nền đá', unit: 'm2', formula: 'S', qty: (n) => n, section: 'Thảm cỏ nền đá' },
    ],
    note: 'Đối chiếu: cỏ trồng trên nền đá tuyến N1 là 5.321,46 m2, tuyến D2 là 6.022,37 m2.',
  },
  {
    key: 'THAM_CO_NEN_DAT',
    name: 'Thảm cỏ, cây viền trên nền đất',
    description: 'Đào nền đất dày 0,1 m, vận chuyển đất, trồng cỏ hoặc cây viền',
    inputLabel: 'Diện tích',
    inputUnit: 'm2',
    plantLabel: 'Cỏ hoặc cây viền (báo giá đã duyệt, đơn vị m2)',
    rows: [
      norm('AB.31133', 'Đào nền đất cấp III, dày 0,1 m', '100m3', 'S × 0,1 / 100', n100(0.1), 'Thảm cỏ nền đất'),
      norm('AB.41433', 'Vận chuyển đất nền trồng, ô tô 10 tấn, cự ly ≤ 1000 m', '100m3', 'Bằng khối lượng đào nền: S × 0,1 / 100', n100(0.1), 'Thảm cỏ nền đất'),
      { type: 'PLANT', purpose: 'Cỏ, cây viền trồng nền đất', unit: 'm2', formula: 'S', qty: (n) => n, section: 'Thảm cỏ nền đất' },
    ],
    note: 'Đối chiếu: cỏ trồng trên nền đất tuyến D2 là 9.854,84 m2. Cây viền tính theo mét dài thì quy đổi rộng 1 m như file nguồn.',
  },
]

export function findTemplate(key: string | null): Template | null {
  return TEMPLATES.find((t) => t.key === key) ?? null
}

const fmt = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 4 })

/** Khối lượng (làm tròn 4 chữ số thập phân) và diễn giải của từng dòng mẫu cho đầu vào N */
export function expandTemplate(t: Template, n: number) {
  const symbol = t.inputUnit === 'm2' ? 'S' : 'N'
  return t.rows.map((r) => ({
    row: r,
    quantity: roundQuantity(r.qty(n)),
    note: `${r.purpose}: ${r.formula} (${symbol} = ${fmt(n)} ${t.inputUnit})`,
  }))
}
