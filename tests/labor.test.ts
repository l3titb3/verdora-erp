import { describe, expect, it } from 'vitest'
import { parseDateOnly } from '@/lib/rules/dates'
import {
  checkContract,
  contractSalary,
  effectiveTerms,
  employeeNoticeText,
  fixedTermCount,
  formatLaborNumber,
  laborAlerts,
  laborSigner,
  lastDayOfTerm,
  lastGradedAt,
  maxProbationEnd,
  overlappingDoc,
  stepReviewDates,
  type LaborDoc,
} from '@/lib/rules/labor'
import { JOB_POSITIONS, MIN_WAGE_REGION_II_2027, PAY_GRADES } from '../prisma/data/luong-02-4'

const d = (s: string) => parseDateOnly(s)!
const doc = (o: Partial<LaborDoc>): LaborDoc => ({
  kind: 'XAC_DINH',
  status: 'DA_KY',
  startDate: d('2027-01-01'),
  endDate: d('2027-12-31'),
  positionId: 'KTV',
  gradeCode: 'D2',
  step: 1,
  salary: 5_419_000,
  allowance: 0,
  ...o,
})

describe('Thang lương, Lương chức danh (02.4 Điều 3a, 3b, Phụ lục 01)', () => {
  it('bậc 1 nhóm D5 bằng lương tối thiểu vùng II; bậc 1 Giám đốc bằng 200%; nhóm B có 03 bậc, nhóm C 06 bậc, D3 04 bậc', () => {
    const g = Object.fromEntries(PAY_GRADES.map((x) => [x.code, x]))
    expect(g.D5.steps[0]).toBe(MIN_WAGE_REGION_II_2027)
    expect(g.B1.steps[0]).toBe(2 * MIN_WAGE_REGION_II_2027)
    expect(g.B1.steps).toHaveLength(3)
    expect(g.B2.steps).toHaveLength(3)
    for (const c of ['B3', 'C1', 'C2', 'C3', 'C4', 'C5']) expect(g[c].steps).toHaveLength(6)
    expect(g.D3.steps).toHaveLength(4)
  })

  it('mỗi bậc tăng đúng tỷ lệ % lương tối thiểu vùng, làm tròn nghìn đồng (B: 5%, B3 và nhóm C: 7%)', () => {
    const inc = (code: string) => {
      const s = PAY_GRADES.find((x) => x.code === code)!.steps
      return s.slice(1).map((v, i) => v - s[i])
    }
    expect(inc('B1')).toEqual([254_000, 254_000])
    for (const c of ['B3', 'C1', 'C2', 'C3', 'C4', 'C5']) expect(inc(c)).toEqual(Array(5).fill(356_000))
    // D5: +7%, 4%, 4%, 5%, 5%
    expect(inc('D5')).toEqual([356_000, 203_000, 203_000, 254_000, 254_000])
  })

  it('Lương chức danh = hệ số x lương tối thiểu vùng II, làm tròn nghìn đồng; mã thang lương có trong Phụ lục 01; đủ 24 chức danh', () => {
    expect(JOB_POSITIONS).toHaveLength(24)
    for (const p of JOB_POSITIONS) {
      expect(Math.round((p.coefficient * MIN_WAGE_REGION_II_2027) / 1000) * 1000).toBe(p.titleSalary)
      expect(PAY_GRADES.some((g) => g.code === p.gradeCode)).toBe(true)
    }
    const gd = JOB_POSITIONS.find((p) => p.id === 'GD')!
    expect(gd.titleSalary).toBe(18_288_000)
  })
})

describe('Hợp đồng lao động (BLLĐ Điều 20, 25, 26; 02.4; mẫu 02.6)', () => {
  it('số văn bản theo bộ mẫu 02.6', () => {
    expect(formatLaborNumber('XAC_DINH', 3, 2027)).toBe('003/2027/HĐLĐ-VDR')
    expect(formatLaborNumber('CONG_TRINH', 12, 2027)).toBe('012/2027/HĐLĐ-CT-VDR')
    expect(formatLaborNumber('THU_VIEC', 1, 2027)).toBe('001/2027/HĐTHV-VDR')
    expect(formatLaborNumber('PHU_LUC', 1, 2027)).toBe('001/2027/PLHĐLĐ-VDR')
  })

  it('hợp đồng xác định thời hạn không quá 36 tháng', () => {
    expect(lastDayOfTerm(d('2027-03-01'), 36)).toEqual(d('2030-02-28'))
    const base = { kind: 'XAC_DINH' as const, startDate: d('2027-03-01'), probationLevel: null, positionId: 'KTV', previous: [] }
    expect(checkContract({ ...base, endDate: d('2030-02-28') })).toBeNull()
    expect(checkContract({ ...base, endDate: d('2030-03-01') })).toMatch(/36 tháng/)
    expect(checkContract({ ...base, endDate: null })).toMatch(/ngày kết thúc/)
    expect(checkContract({ ...base, kind: 'KHONG_XAC_DINH', endDate: null })).toBeNull()
  })

  it('chỉ ký thêm 01 lần hợp đồng xác định thời hạn; lần thứ ba phải không xác định thời hạn (khoản 2 Điều 20 BLLĐ; 02.4 Điều 7a)', () => {
    const prev = [doc({ kind: 'CONG_TRINH', status: 'CHAM_DUT' }), doc({ startDate: d('2028-01-01'), endDate: d('2028-12-31') })]
    expect(fixedTermCount(prev)).toBe(2)
    // Thử việc và bản nháp không tính
    expect(fixedTermCount([...prev.slice(0, 1), doc({ kind: 'THU_VIEC' }), doc({ status: 'NHAP' })])).toBe(1)
    const base = { startDate: d('2029-01-01'), probationLevel: null, positionId: 'KTV', previous: prev }
    expect(checkContract({ ...base, kind: 'XAC_DINH', endDate: d('2029-12-31') })).toMatch(/không xác định thời hạn/)
    expect(checkContract({ ...base, kind: 'CONG_TRINH', endDate: d('2029-06-30') })).toMatch(/không xác định thời hạn/)
    expect(checkContract({ ...base, kind: 'KHONG_XAC_DINH', endDate: null })).toBeNull()
    expect(checkContract({ ...base, previous: prev.slice(0, 1), kind: 'XAC_DINH', endDate: d('2029-12-31') })).toBeNull()
  })

  it('thời gian thử việc tối đa theo công việc; chỉ thử việc 01 lần với một công việc (Điều 25 BLLĐ)', () => {
    expect(maxProbationEnd(d('2027-03-01'), 'CAO_DANG')).toEqual(d('2027-04-29'))
    expect(maxProbationEnd(d('2027-03-01'), 'TRUNG_CAP')).toEqual(d('2027-03-30'))
    expect(maxProbationEnd(d('2027-03-01'), 'QUAN_LY_DN')).toEqual(d('2027-08-27'))
    // 01/03/2027 là thứ Hai: 06 ngày làm việc đến thứ Bảy 06/3
    expect(maxProbationEnd(d('2027-03-01'), 'KHAC')).toEqual(d('2027-03-06'))
    const base = { kind: 'THU_VIEC' as const, startDate: d('2027-03-01'), positionId: 'NV_KD_DA', previous: [] }
    expect(checkContract({ ...base, probationLevel: 'CAO_DANG', endDate: d('2027-04-29') })).toBeNull()
    expect(checkContract({ ...base, probationLevel: 'CAO_DANG', endDate: d('2027-04-30') })).toMatch(/vượt mức tối đa/)
    expect(checkContract({ ...base, probationLevel: null, endDate: d('2027-03-30') })).toMatch(/loại công việc/)
    expect(checkContract({ ...base, probationLevel: 'CAO_DANG', endDate: d('2027-03-30'), previous: [doc({ kind: 'THU_VIEC', positionId: 'NV_KD_DA' })] })).toMatch(/01 lần/)
  })

  it('lương thử việc bằng 85% lương của công việc (02.4 Điều 4.2)', () => {
    expect(contractSalary('THU_VIEC', 5_419_000)).toBe(4_606_150)
    expect(contractSalary('XAC_DINH', 5_419_000)).toBe(5_419_000)
  })

  it('người ký: hợp đồng với Giám đốc do HĐTV quyết định, Chủ tịch HĐTV ký; PGĐ là người có liên quan cần HĐTV chấp thuận', () => {
    expect(laborSigner('GD', true)).toMatchObject({ signer: 'CHU_TICH_HDTV', needsResolution: true })
    expect(laborSigner('PGD_KD', true)).toMatchObject({ signer: 'GIAM_DOC', needsResolution: true })
    expect(laborSigner('PGD_KD', false)).toMatchObject({ signer: 'GIAM_DOC', needsResolution: false })
    expect(laborSigner('KTV', true)).toMatchObject({ signer: 'GIAM_DOC', needsResolution: false })
  })

  it('thời hạn người lao động báo trước (Điều 35 BLLĐ)', () => {
    expect(employeeNoticeText(doc({ kind: 'KHONG_XAC_DINH', endDate: null }))).toMatch(/45 ngày/)
    expect(employeeNoticeText(doc({ startDate: d('2027-01-01'), endDate: d('2027-12-31') }))).toMatch(/30 ngày/)
    expect(employeeNoticeText(doc({ startDate: d('2027-01-01'), endDate: d('2027-06-30') }))).toMatch(/03 ngày làm việc/)
  })

  it('điều khoản đang hiệu lực: hợp đồng đã ký cùng phụ lục gần nhất', () => {
    const docs = [
      doc({ kind: 'KHONG_XAC_DINH', endDate: null }),
      doc({ kind: 'PHU_LUC', startDate: d('2030-01-01'), endDate: null, step: 2, salary: 5_622_000 }),
      doc({ kind: 'PHU_LUC', status: 'NHAP', startDate: d('2031-01-01'), endDate: null, step: 3, salary: 5_825_000 }),
    ]
    expect(effectiveTerms(docs, d('2029-12-31'))?.step).toBe(1)
    expect(effectiveTerms(docs, d('2031-06-01'))).toMatchObject({ step: 2, salary: 5_622_000 })
    expect(lastGradedAt(docs)).toEqual(d('2030-01-01'))
    expect(stepReviewDates(d('2030-01-01'))).toEqual({ standard: d('2033-01-01'), shortened: d('2032-01-01') })
  })
})

describe('Cảnh báo hợp đồng lao động', () => {
  it('sắp hết hạn: nhắc thông báo trước 15 ngày (Điều 45 BLLĐ); lần thứ hai thì nhắc phải ký không xác định thời hạn', () => {
    const one = [doc({ endDate: d('2027-12-31') })]
    expect(laborAlerts(one, d('2027-11-30'), 30, 6)).toEqual([])
    const a = laborAlerts(one, d('2027-12-01'), 30, 6)
    expect(a[0].text).toMatch(/còn 30 ngày/)
    expect(a[0].text).toMatch(/16\/12\/2027/)
    const two = [doc({ status: 'CHAM_DUT', endDate: d('2026-12-31'), startDate: d('2026-01-01') }), doc({ endDate: d('2027-12-31') })]
    expect(laborAlerts(two, d('2027-12-20'), 30, 6)[0].text).toMatch(/không xác định thời hạn/)
  })

  it('hết hạn mà chưa ký hợp đồng mới: trong 30 ngày phải ký; quá 30 ngày thành hợp đồng không xác định thời hạn', () => {
    const one = [doc({ endDate: d('2027-12-31') })]
    expect(laborAlerts(one, d('2028-01-10'), 30, 6)[0].text).toMatch(/chậm nhất 30\/01\/2028/)
    expect(laborAlerts(one, d('2028-02-01'), 30, 6)[0].text).toMatch(/trở thành không xác định thời hạn/)
  })

  it('hợp đồng đã chấm dứt; không trùng thời gian giữa hai hợp đồng', () => {
    const t = [doc({ status: 'CHAM_DUT', terminatedAt: d('2027-06-30') })]
    expect(laborAlerts(t, d('2027-07-05'), 30, 6)[0].text).toMatch(/đã chấm dứt/)
    expect(overlappingDoc(t, d('2027-07-01'), null)).toBeNull()
    expect(overlappingDoc(t, d('2027-06-30'), null)).not.toBeNull()
    expect(overlappingDoc([doc({})], d('2026-06-01'), d('2026-12-31'))).toBeNull()
    expect(overlappingDoc([doc({ status: 'NHAP' })], d('2027-06-01'), null)).toBeNull()
  })

  it('đang thử việc; hết thử việc chưa ký hợp đồng', () => {
    const p = [doc({ kind: 'THU_VIEC', startDate: d('2027-03-01'), endDate: d('2027-04-29') })]
    expect(laborAlerts(p, d('2027-04-01'), 30, 6)[0]).toMatchObject({ level: 'blue' })
    expect(laborAlerts(p, d('2027-05-01'), 30, 6)[0].text).toMatch(/hết thời gian thử việc/)
  })

  it('đến kỳ xét nâng bậc; đã ở bậc cao nhất thì không nhắc (02.4 Điều 4.3)', () => {
    const docs = [doc({ kind: 'KHONG_XAC_DINH', endDate: null })]
    // Xếp bậc 01/01/2027: đủ 24 tháng ngày 01/01/2029, nhắc trước 30 ngày
    expect(laborAlerts(docs, d('2028-12-02'), 30, 6)[0].text).toMatch(/Xét nâng bậc/)
    expect(laborAlerts(docs, d('2028-12-01'), 30, 6)).toEqual([])
    expect(laborAlerts([doc({ kind: 'KHONG_XAC_DINH', endDate: null, step: 6 })], d('2028-12-02'), 30, 6)).toEqual([])
  })
})
