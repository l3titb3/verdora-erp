/**
 * Chấm điểm KPI cá nhân theo Quy chế đánh giá kết quả công việc (02.5, Quyết định 05/2026/QĐ-VDR) và tệp 02.9
 * "KPI phòng ban - cá nhân" (sheet Phiếu KPI_01 ... KPI_12, "Thang diem", "Tong hop thang").
 */

/** Loại chỉ tiêu (02.5 Điều 3; 02.9 cột "Loại": Cao, Thap, Dat, DinhTinh) */
export const KPI_KINDS = ['CAO', 'THAP', 'DAT', 'DINH_TINH'] as const
export type KpiKind = (typeof KPI_KINDS)[number]
export const KPI_KIND_LABEL: Record<KpiKind, string> = {
  CAO: 'Càng cao càng tốt',
  THAP: 'Càng thấp càng tốt',
  DAT: 'Đạt / Không đạt',
  DINH_TINH: 'Định tính (thang 1 - 5)',
}

/** Thang định tính: 5 = 110%; 4 = 100%; 3 = 85%; 2 = 60%; 1 = 0% (02.5 Điều 3) */
export const QUALITATIVE_RATE: Record<number, number> = { 1: 0, 2: 60, 3: 85, 4: 100, 5: 110 }

/** Xếp loại theo tổng điểm (02.5 Điều 4; 02.9 sheet "Thang diem") */
export const KPI_GRADES = [
  { min: 110, grade: 'A+', label: 'Xuất sắc' },
  { min: 100, grade: 'A', label: 'Hoàn thành tốt' },
  { min: 90, grade: 'B', label: 'Hoàn thành' },
  { min: 80, grade: 'C', label: 'Cơ bản hoàn thành' },
  { min: 70, grade: 'D', label: 'Cần cải thiện' },
  { min: 0, grade: 'E', label: 'Không hoàn thành' },
] as const

/** Phó Giám đốc: 70% điểm khối phụ trách + 30% điểm KPI Giám đốc (02.5 Điều 6a khoản 1; 02.9 "Tong hop thang") */
export const BOARD_OWN_WEIGHT = 0.7
export const BOARD_CEO_WEIGHT = 0.3

/** Xếp loại E từ 03 tháng trong 06 tháng liên tiếp: thường xuyên không hoàn thành công việc (02.5 Điều 4) */
export const POOR_MONTHS = 3
export const POOR_WINDOW = 6

/** Làm tròn 01 chữ số thập phân như hàm ROUND của Excel (nửa lên, tránh sai số dấu phẩy động) */
export function round1(v: number): number {
  return Math.sign(v) * Math.round(Math.abs(v) * 10 + 1e-9) / 10
}

/**
 * Tỷ lệ hoàn thành (%) của một chỉ tiêu (02.5 Điều 3; công thức cột G phiếu 02.9):
 * - Cao: Thực hiện / Kế hoạch, kế hoạch 0 thì 0%;
 * - Thấp: Kế hoạch / Thực hiện, thực hiện 0 thì đạt mức tối đa;
 * - Đạt: thực hiện từ 1 là 100%, còn lại 0%;
 * - Định tính: điểm 1 - 5 quy đổi theo thang.
 * Chưa nhập thực hiện thì 0%. Mỗi chỉ tiêu tối đa capPct (120%).
 */
export function completionRate(kind: KpiKind, plan: number | null, actual: number | null, capPct: number): number {
  if (actual === null) return 0
  if (kind === 'CAO') return !plan ? 0 : Math.min(capPct, (actual / plan) * 100)
  if (kind === 'THAP') return actual === 0 ? capPct : Math.min(capPct, ((plan ?? 0) / actual) * 100)
  if (kind === 'DAT') return actual >= 1 ? 100 : 0
  return QUALITATIVE_RATE[actual] ?? 0
}

export type KpiItemInput = { name: string; kind: KpiKind; weightPct: number; plan: number | null; actual: number | null }

/** Điểm chỉ tiêu = Tỷ lệ hoàn thành x Trọng số x 100, làm tròn 0,1; Tổng điểm = tổng điểm các chỉ tiêu */
export function scoreSheet(items: KpiItemInput[], capPct: number) {
  const rows = items.map((i) => {
    const rate = completionRate(i.kind, i.plan, i.actual, capPct)
    return { ...i, rate, points: round1((rate / 100) * i.weightPct) }
  })
  return { rows, total: round1(rows.reduce((s, r) => s + r.points, 0)) }
}

export function kpiGrade(score: number) {
  return KPI_GRADES.find((g) => score >= g.min) ?? KPI_GRADES[KPI_GRADES.length - 1]
}

/** Điểm KPI cá nhân của Phó Giám đốc */
export function boardScore(own: number, ceo: number): number {
  return round1(BOARD_OWN_WEIGHT * own + BOARD_CEO_WEIGHT * ceo)
}

/**
 * Kiểm tra bộ chỉ tiêu khi giao (02.5 Điều 2 khoản 2, 3):
 * - lỗi: tổng trọng số khác 100% (02.9 "Kiểm tra tổng trọng số"); trọng số không dương; chỉ tiêu Đạt, Định tính không cần kế hoạch,
 *   chỉ tiêu Cao, Thấp phải có kế hoạch;
 * - cảnh báo: ngoài 04 - 06 chỉ tiêu, chỉ tiêu dưới 10%, định tính quá 30% (Giám đốc quyết định khi giao).
 */
export function checkItems(items: Array<Pick<KpiItemInput, 'name' | 'kind' | 'weightPct' | 'plan'>>): { errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []
  if (!items.length) errors.push('Chưa có chỉ tiêu')
  const total = Math.round(items.reduce((s, i) => s + i.weightPct, 0) * 100) / 100
  if (items.length && total !== 100) errors.push(`Tổng trọng số ${total.toLocaleString('vi-VN')}%, phải bằng 100%`)
  for (const i of items) {
    if (!(i.weightPct > 0)) errors.push(`${i.name}: trọng số phải lớn hơn 0`)
    if ((i.kind === 'CAO' || i.kind === 'THAP') && (i.plan === null || i.plan < 0)) errors.push(`${i.name}: nhập kế hoạch`)
  }
  if (items.length && (items.length < 4 || items.length > 6)) warnings.push(`Có ${items.length} chỉ tiêu; quy chế quy định mỗi vị trí từ 04 đến 06 chỉ tiêu`)
  const small = items.filter((i) => i.weightPct > 0 && i.weightPct < 10)
  if (small.length) warnings.push(`Chỉ tiêu có trọng số dưới 10%: ${small.map((i) => i.name).join('; ')}`)
  const qualitative = items.filter((i) => i.kind === 'DINH_TINH').reduce((s, i) => s + i.weightPct, 0)
  if (qualitative > 30) warnings.push(`Chỉ tiêu định tính chiếm ${qualitative.toLocaleString('vi-VN')}% trọng số; quy chế quy định tối đa 30%`)
  return { errors, warnings }
}

/** Kiểm tra số thực hiện khi chấm */
export function checkActual(kind: KpiKind, actual: number | null): string | null {
  if (actual === null) return null
  if (actual < 0) return 'không được âm'
  if (kind === 'DAT' && actual !== 0 && actual !== 1) return 'nhập 1 (đạt) hoặc 0 (không đạt)'
  if (kind === 'DINH_TINH' && !(Number.isInteger(actual) && actual >= 1 && actual <= 5)) return 'nhập điểm 1 đến 5'
  return null
}

/** Chỉ tiêu giao trước ngày 05 hằng tháng (02.5 Điều 2 khoản 4) */
export function assignedLate(month: { year: number; month: number }, assignedOn: Date): boolean {
  return assignedOn.getTime() > Date.UTC(month.year, month.month - 1, 5)
}

const shift = (key: string, back: number) => {
  const [y, m] = key.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 - back, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

/** Xếp loại E 02 tháng liên tiếp (tháng đang xem và tháng trước): xem xét đào tạo lại, bố trí công việc phù hợp (02.5 Điều 4) */
export const POOR_CONSECUTIVE = 2
export function poorStreak(grades: Array<{ month: string; grade: string }>, upTo: string): number {
  const e = new Set(grades.filter((g) => g.grade === 'E').map((g) => g.month))
  let n = 0
  while (e.has(shift(upTo, n))) n++
  return n
}

/** Số tháng xếp loại E trong 06 tháng gần nhất (tính cả tháng đang xem) */
export function poorMonths(grades: Array<{ month: string; grade: string }>, upTo: string): number {
  const [y, m] = upTo.split('-').map(Number)
  const keys = new Set<string>()
  for (let i = 0; i < POOR_WINDOW; i++) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1))
    keys.add(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`)
  }
  return grades.filter((g) => keys.has(g.month) && g.grade === 'E').length
}
