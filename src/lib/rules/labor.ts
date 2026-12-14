import { addDays, addWorkingDays, diffDays } from './dates'
import { roundVnd } from './money'

/**
 * Hồ sơ nhân viên, hợp đồng lao động.
 * Căn cứ: Bộ luật Lao động 45/2019/QH14 (BLLĐ) Điều 20, 24 - 27, 35, 45; Quy chế tiền lương, tiền thưởng, phúc lợi (02.4)
 * Điều 3a, 3c khoản 4, Điều 4, Điều 7a; bộ mẫu hợp đồng 02.6 (HĐ-NS-01, 01A, 02, 05); Điều lệ Điều 12 khoản 2 điểm đ.
 */

export const LABOR_KINDS = ['THU_VIEC', 'XAC_DINH', 'KHONG_XAC_DINH', 'CONG_TRINH', 'PHU_LUC'] as const
export type LaborKind = (typeof LABOR_KINDS)[number]

export const LABOR_KIND_LABEL: Record<LaborKind, string> = {
  THU_VIEC: 'Hợp đồng thử việc (HĐ-NS-02)',
  XAC_DINH: 'HĐLĐ xác định thời hạn (HĐ-NS-01)',
  KHONG_XAC_DINH: 'HĐLĐ không xác định thời hạn (HĐ-NS-01)',
  CONG_TRINH: 'HĐLĐ theo công trình (HĐ-NS-01A)',
  PHU_LUC: 'Phụ lục hợp đồng lao động (HĐ-NS-05)',
}

/** Ký hiệu số văn bản theo bộ mẫu 02.6 */
export const LABOR_NUMBER_SUFFIX: Record<LaborKind, string> = {
  THU_VIEC: 'HĐTHV-VDR',
  XAC_DINH: 'HĐLĐ-VDR',
  KHONG_XAC_DINH: 'HĐLĐ-VDR',
  CONG_TRINH: 'HĐLĐ-CT-VDR',
  PHU_LUC: 'PLHĐLĐ-VDR',
}

/** Khóa bộ đếm số văn bản: HĐLĐ xác định và không xác định thời hạn dùng chung một dãy số */
export function laborCounterKey(kind: LaborKind, year: number): string {
  return `${LABOR_NUMBER_SUFFIX[kind]}-${year}`
}

export function formatLaborNumber(kind: LaborKind, seq: number, year: number): string {
  return `${String(seq).padStart(3, '0')}/${year}/${LABOR_NUMBER_SUFFIX[kind]}`
}

/** Lý do chấm dứt (Điều 34 BLLĐ) */
export const TERMINATION_REASONS = ['HET_HAN', 'THOA_THUAN', 'NLD_DON_PHUONG', 'NSDLD_DON_PHUONG', 'THU_VIEC_KHONG_DAT', 'KHAC'] as const
export const TERMINATION_REASON_LABEL: Record<(typeof TERMINATION_REASONS)[number], string> = {
  HET_HAN: 'Hết hạn hợp đồng',
  THOA_THUAN: 'Hai bên thỏa thuận chấm dứt',
  NLD_DON_PHUONG: 'Người lao động đơn phương chấm dứt',
  NSDLD_DON_PHUONG: 'Công ty đơn phương chấm dứt',
  THU_VIEC_KHONG_DAT: 'Thử việc không đạt',
  KHAC: 'Lý do khác (ghi chú)',
}

export const DEPARTMENT_LABEL: Record<string, string> = {
  BGD: 'Ban Giám đốc',
  KD: 'Phòng Kinh doanh - Marketing',
  KT: 'Phòng Kỹ thuật - Thi công',
  KV: 'Kho - vườn ươm',
  HCKT: 'Phòng Hành chính - Kế toán',
}

/** Hợp đồng lao động xác định thời hạn (điểm b khoản 1 Điều 20 BLLĐ), gồm hợp đồng theo công trình (Mẫu HĐ-NS-01A) */
export const FIXED_TERM_KINDS: LaborKind[] = ['XAC_DINH', 'CONG_TRINH']
/** Hợp đồng lao động (không gồm hợp đồng thử việc, phụ lục) */
export const EMPLOYMENT_KINDS: LaborKind[] = ['XAC_DINH', 'KHONG_XAC_DINH', 'CONG_TRINH']

/** Thời hạn tối đa hợp đồng xác định thời hạn: không quá 36 tháng (điểm b khoản 1 Điều 20 BLLĐ) */
export const MAX_FIXED_TERM_MONTHS = 36

/** Thời gian thử việc tối đa theo công việc (Điều 25 BLLĐ; Mẫu HĐ-NS-02 Điều 1) */
export const PROBATION_LEVELS = ['QUAN_LY_DN', 'CAO_DANG', 'TRUNG_CAP', 'KHAC'] as const
export type ProbationLevel = (typeof PROBATION_LEVELS)[number]
export const PROBATION_LEVEL_LABEL: Record<ProbationLevel, string> = {
  QUAN_LY_DN: 'Người quản lý doanh nghiệp: không quá 180 ngày',
  CAO_DANG: 'Trình độ cao đẳng trở lên: không quá 60 ngày',
  TRUNG_CAP: 'Trung cấp, công nhân kỹ thuật, nhân viên nghiệp vụ: không quá 30 ngày',
  KHAC: 'Công việc khác: không quá 06 ngày làm việc',
}

/** Lương thử việc bằng 85% Lương HĐLĐ của công việc (02.4 Điều 4.2; Điều 26 BLLĐ: ít nhất 85%) */
export const PROBATION_PAY_PERCENT = 85

/** Người sử dụng lao động thông báo bằng văn bản ít nhất 15 ngày trước ngày hợp đồng xác định thời hạn hết hạn (khoản 1 Điều 45 BLLĐ) */
export const EXPIRY_NOTICE_DAYS = 15
/** Hết hạn mà người lao động vẫn làm việc: trong 30 ngày phải ký hợp đồng mới (điểm a, b khoản 2 Điều 20 BLLĐ) */
export const RENEWAL_GRACE_DAYS = 30

export function addMonths(d: Date, months: number): Date {
  const r = new Date(d.getTime())
  const day = r.getUTCDate()
  r.setUTCDate(1)
  r.setUTCMonth(r.getUTCMonth() + months)
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate()
  r.setUTCDate(Math.min(day, last))
  return r
}

/** Ngày cuối cùng được phép của thời hạn n tháng tính từ ngày bắt đầu (bắt đầu 01/03 → 36 tháng kết thúc 28/02 năm thứ 3) */
export function lastDayOfTerm(start: Date, months: number): Date {
  return addDays(addMonths(start, months), -1)
}

export function maxProbationEnd(start: Date, level: ProbationLevel): Date {
  switch (level) {
    case 'QUAN_LY_DN':
      return addDays(start, 179)
    case 'CAO_DANG':
      return addDays(start, 59)
    case 'TRUNG_CAP':
      return addDays(start, 29)
    case 'KHAC':
      // 06 ngày làm việc tính cả ngày bắt đầu (ngày nghỉ hằng tuần là Chủ nhật)
      return addWorkingDays(start, 5)
  }
}

export type LaborDoc = {
  id?: string
  kind: LaborKind
  status: 'NHAP' | 'DA_KY' | 'CHAM_DUT'
  startDate: Date
  endDate: Date | null
  positionId: string
  gradeCode: string
  step: number
  salary: number
  allowance: number
  terminatedAt?: Date | null
}

export type ContractInput = {
  kind: LaborKind
  startDate: Date
  endDate: Date | null
  probationLevel: ProbationLevel | null
  positionId: string
  /** Hợp đồng đã ký trước đó của cùng người lao động */
  previous: LaborDoc[]
}

/**
 * Kiểm tra loại, thời hạn hợp đồng mới. Trả về thông báo lỗi, hoặc null khi hợp lệ.
 * Khoản 2 Điều 20 BLLĐ: hợp đồng xác định thời hạn chỉ được ký thêm 01 lần; lần thứ ba phải là hợp đồng không xác định thời hạn
 * (02.4 Điều 3c khoản 4, Điều 7a khoản 1; Mẫu HĐ-NS-01A). Các trường hợp ngoại lệ của Điều 20 (giám đốc doanh nghiệp có vốn nhà nước,
 * người lao động cao tuổi, lao động nước ngoài, thành viên ban lãnh đạo công đoàn) không áp dụng cho Công ty hiện nay.
 */
export function checkContract(i: ContractInput): string | null {
  if (i.kind === 'PHU_LUC') return 'Phụ lục lập từ hợp đồng đang hiệu lực'
  if (i.kind === 'KHONG_XAC_DINH') {
    if (i.endDate) return 'Hợp đồng không xác định thời hạn không ghi ngày kết thúc'
    return null
  }
  if (!i.endDate) return 'Nhập ngày kết thúc hợp đồng'
  if (i.endDate < i.startDate) return 'Ngày kết thúc trước ngày bắt đầu'
  if (i.kind === 'THU_VIEC') {
    if (!i.probationLevel) return 'Chọn loại công việc để xác định thời gian thử việc tối đa'
    if (i.endDate > maxProbationEnd(i.startDate, i.probationLevel)) return `Thời gian thử việc vượt mức tối đa (${PROBATION_LEVEL_LABEL[i.probationLevel]}; Điều 25 BLLĐ)`
    if (i.previous.some((p) => p.kind === 'THU_VIEC' && p.positionId === i.positionId)) return 'Chỉ thử việc 01 lần đối với một công việc (Điều 25 BLLĐ; 02.4 Điều 4.2)'
    return null
  }
  if (i.endDate > lastDayOfTerm(i.startDate, MAX_FIXED_TERM_MONTHS)) return 'Hợp đồng xác định thời hạn không quá 36 tháng (điểm b khoản 1 Điều 20 BLLĐ)'
  if (fixedTermCount(i.previous) >= 2) {
    return 'Người lao động đã ký 02 hợp đồng xác định thời hạn: nếu tiếp tục làm việc phải ký hợp đồng không xác định thời hạn (khoản 2 Điều 20 BLLĐ)'
  }
  return null
}

/** Số hợp đồng xác định thời hạn đã ký với người lao động (kể cả đã chấm dứt), Phòng HCKT theo dõi (02.4 Điều 7a khoản 1) */
export function fixedTermCount(docs: Pick<LaborDoc, 'kind' | 'status'>[]): number {
  return docs.filter((d) => FIXED_TERM_KINDS.includes(d.kind) && d.status !== 'NHAP').length
}

/** Lương theo hợp đồng: mức của bậc trong thang lương; thử việc bằng 85% (02.4 Điều 3a khoản 2, Điều 4.2) */
export function contractSalary(kind: LaborKind, stepAmount: number): number {
  return kind === 'THU_VIEC' ? roundVnd((stepAmount * PROBATION_PAY_PERCENT) / 100) : stepAmount
}

export type SignerRule = { signer: 'GIAM_DOC' | 'CHU_TICH_HDTV'; needsResolution: boolean; basis: string }

/**
 * Người ký phía Công ty:
 * - Giám đốc: HĐTV quyết định ký và chấm dứt hợp đồng (Điều lệ Điều 12.2.đ); Chủ tịch HĐTV ký theo nghị quyết HĐTV.
 * - Phó Giám đốc là thành viên hoặc người có liên quan của thành viên: Giám đốc ký sau khi HĐTV chấp thuận (02.4 Điều 3c khoản 4).
 * - Chức danh khác: Giám đốc ký (Điều lệ Điều 14.2.e).
 */
export function laborSigner(positionId: string, relatedToMember: boolean): SignerRule {
  if (positionId === 'GD') return { signer: 'CHU_TICH_HDTV', needsResolution: true, basis: 'HĐTV quyết định ký hợp đồng với Giám đốc (Điều lệ Điều 12.2.đ); Chủ tịch HĐTV ký theo nghị quyết' }
  if ((positionId === 'PGD_KT' || positionId === 'PGD_KD') && relatedToMember) {
    return { signer: 'GIAM_DOC', needsResolution: true, basis: 'Phó Giám đốc là thành viên hoặc người có liên quan của thành viên: HĐTV chấp thuận trước khi ký (02.4 Điều 3c khoản 4)' }
  }
  return { signer: 'GIAM_DOC', needsResolution: false, basis: 'Giám đốc ký hợp đồng nhân danh Công ty (Điều lệ Điều 14.2.e)' }
}

/** Thời hạn người lao động báo trước khi đơn phương chấm dứt (Điều 35 BLLĐ; Mẫu HĐ-NS-01 Điều 7.5) */
export function employeeNoticeText(doc: Pick<LaborDoc, 'kind' | 'startDate' | 'endDate'>): string {
  if (doc.kind === 'THU_VIEC') return 'Trong thời gian thử việc, mỗi bên hủy bỏ không cần báo trước (Điều 27 BLLĐ)'
  if (doc.kind === 'KHONG_XAC_DINH' || !doc.endDate) return 'Ít nhất 45 ngày'
  return doc.endDate >= lastDayOfTerm(doc.startDate, 12) ? 'Ít nhất 30 ngày' : 'Ít nhất 03 ngày làm việc'
}

/** Văn bản đang hiệu lực tại ngày: hợp đồng đã ký (chưa chấm dứt) và các phụ lục đã ký có hiệu lực đến ngày đó */
export function effectiveTerms(docs: LaborDoc[], date: Date): LaborDoc | null {
  const active = docs.filter((d) => d.status !== 'NHAP' && d.kind !== 'PHU_LUC' && d.startDate <= date && (() => { const e = effectiveEnd(d); return !e || e >= date })())
  if (!active.length) return null
  const base = active.reduce((a, b) => (b.startDate > a.startDate ? b : a))
  const addenda = docs
    .filter((d) => d.kind === 'PHU_LUC' && d.status === 'DA_KY' && d.startDate >= base.startDate && d.startDate <= date && (!base.endDate || d.startDate <= base.endDate))
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
  const last = addenda.at(-1)
  return last ? { ...base, positionId: last.positionId, gradeCode: last.gradeCode, step: last.step, salary: last.salary, allowance: last.allowance } : base
}

/** Kỳ xét nâng bậc: 36 tháng kể từ ngày xếp bậc gần nhất; rút ngắn 24 tháng khi KPI bình quân từ 100 điểm (02.4 Điều 4.3) */
export function stepReviewDates(lastGradedAt: Date): { standard: Date; shortened: Date } {
  return { standard: addMonths(lastGradedAt, 36), shortened: addMonths(lastGradedAt, 24) }
}

/** Ngày xếp bậc gần nhất: ngày hiệu lực của văn bản gần nhất làm thay đổi nhóm hoặc bậc lương */
export function lastGradedAt(docs: LaborDoc[]): Date | null {
  const signed = docs.filter((d) => d.status !== 'NHAP' && d.kind !== 'THU_VIEC').sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
  let at: Date | null = null
  let prev: { gradeCode: string; step: number } | null = null
  for (const d of signed) {
    if (!prev || prev.gradeCode !== d.gradeCode || prev.step !== d.step) at = d.startDate
    prev = { gradeCode: d.gradeCode, step: d.step }
  }
  return at
}

export type LaborAlert = { level: 'red' | 'amber' | 'blue'; text: string }

/** Cảnh báo theo hợp đồng của một nhân viên đang làm việc tại ngày hôm nay */
export function laborAlerts(docs: LaborDoc[], today: Date, warnDays: number, maxStep: number | null): LaborAlert[] {
  const alerts: LaborAlert[] = []
  const signed = docs.filter((d) => d.status !== 'NHAP')
  const current = effectiveTerms(docs, today)
  const latestEnd = signed.filter((d) => d.kind !== 'PHU_LUC').reduce<LaborDoc | null>((a, b) => (!a || b.startDate > a.startDate ? b : a), null)

  if (!current) {
    if (latestEnd?.status === 'CHAM_DUT') {
      alerts.push({ level: 'amber', text: 'Hợp đồng đã chấm dứt: ghi ngày nghỉ việc hoặc ký hợp đồng mới' })
    } else if (latestEnd?.endDate && latestEnd.endDate < today && FIXED_TERM_KINDS.includes(latestEnd.kind)) {
      const late = diffDays(today, latestEnd.endDate)
      alerts.push(
        late > RENEWAL_GRACE_DAYS
          ? { level: 'red', text: `Hợp đồng hết hạn ${late} ngày mà chưa ký hợp đồng mới: quá 30 ngày thì hợp đồng đã ký trở thành không xác định thời hạn (điểm b khoản 2 Điều 20 BLLĐ)` }
          : { level: 'red', text: `Hợp đồng đã hết hạn: ký hợp đồng mới trong 30 ngày kể từ ngày hết hạn, chậm nhất ${fmt(addDays(latestEnd.endDate, RENEWAL_GRACE_DAYS))}, hoặc chấm dứt (khoản 2 Điều 20 BLLĐ)` },
      )
    } else if (latestEnd?.kind === 'THU_VIEC' && latestEnd.endDate && latestEnd.endDate < today) {
      alerts.push({ level: 'red', text: 'Đã hết thời gian thử việc: thông báo kết quả; đạt yêu cầu thì ký hợp đồng lao động (Điều 27 BLLĐ; BM-NS-07)' })
    } else {
      alerts.push({ level: 'amber', text: 'Chưa có hợp đồng đã ký đang hiệu lực' })
    }
    return alerts
  }
  if (current.kind === 'THU_VIEC' && current.endDate) {
    alerts.push({ level: 'blue', text: `Đang thử việc đến ${fmt(current.endDate)}: đánh giá theo BM-NS-07, thông báo kết quả khi kết thúc (Điều 27 BLLĐ)` })
  }
  if (FIXED_TERM_KINDS.includes(current.kind) && current.endDate) {
    const left = diffDays(current.endDate, today)
    if (left <= warnDays) {
      const third = fixedTermCount(docs) >= 2
      alerts.push({
        level: 'amber',
        text:
          `Hợp đồng hết hạn ${fmt(current.endDate)} (còn ${left} ngày): thông báo bằng văn bản trước ${fmt(addDays(current.endDate, -EXPIRY_NOTICE_DAYS))} (khoản 1 Điều 45 BLLĐ)` +
          (third ? '; nếu tiếp tục sử dụng phải ký hợp đồng không xác định thời hạn (khoản 2 Điều 20 BLLĐ)' : ''),
      })
    }
  }
  const graded = lastGradedAt(docs)
  if (graded && current.kind !== 'THU_VIEC' && (maxStep === null || current.step < maxStep)) {
    const { standard, shortened } = stepReviewDates(graded)
    if (diffDays(shortened, today) <= warnDays) {
      alerts.push({ level: 'blue', text: `Xét nâng bậc: đủ 24 tháng từ ${fmt(shortened)} nếu KPI bình quân từ 100 điểm; đủ 36 tháng từ ${fmt(standard)} nếu từ 85 điểm (02.4 Điều 4.3)` })
    }
  }
  return alerts
}

function fmt(d: Date): string {
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`
}

/** Ngày cuối thực tế của văn bản: ngày chấm dứt (nếu có) hoặc ngày kết thúc; null là không thời hạn */
export function effectiveEnd(d: Pick<LaborDoc, 'endDate' | 'terminatedAt'>): Date | null {
  if (d.terminatedAt && (!d.endDate || d.terminatedAt < d.endDate)) return d.terminatedAt
  return d.endDate
}

/** Hợp đồng đã ký (không gồm phụ lục) trùng thời gian với hợp đồng mới: mỗi thời điểm chỉ có một hợp đồng với người lao động */
export function overlappingDoc<T extends LaborDoc>(previous: T[], start: Date, end: Date | null): T | null {
  for (const p of previous) {
    if (p.kind === 'PHU_LUC' || p.status === 'NHAP') continue
    const pEnd = effectiveEnd(p)
    const startsBeforeOtherEnds = !pEnd || start <= pEnd
    const otherStartsBeforeEnd = !end || p.startDate <= end
    if (startsBeforeOtherEnds && otherStartsBeforeEnd) return p
  }
  return null
}
