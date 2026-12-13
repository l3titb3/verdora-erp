import { describe, expect, it } from 'vitest'
import { parseDateOnly } from '@/lib/rules/dates'
import {
  assess,
  assessDeadline,
  hoursToClosing,
  parseCriteria,
  parseVnDateTime,
  prepareDeadline,
  TENDER_CRITERIA,
  tenderAlerts,
  toVnDateTimeInput,
} from '@/lib/rules/tender'

const d = (s: string) => parseDateOnly(s)!

describe('Theo dõi đấu thầu (QT-KD-02)', () => {
  it('mục 4: Phiếu đánh giá có đúng 08 tiêu chí', () => {
    expect(TENDER_CRITERIA).toHaveLength(8)
    expect(TENDER_CRITERIA[0]).toBe('Ngành nghề đăng ký, điều kiện chuyên ngành phù hợp')
  })

  it('mục 4: tổng hợp phiếu, đủ 08 tiêu chí, tiêu chí không đạt', () => {
    const empty = parseCriteria(null)
    expect(assess(empty)).toEqual({ complete: false, passed: 0, failed: [] })
    const c = parseCriteria(TENDER_CRITERIA.map((_, i) => ({ ok: i !== 1, note: i === 1 ? 'Chưa có hợp đồng tương tự' : '' })))
    expect(assess(c)).toEqual({ complete: true, passed: 7, failed: [2] })
    expect(c[1].note).toBe('Chưa có hợp đồng tương tự')
    expect(parseCriteria([{ ok: 'x', note: 5 }])[0]).toEqual({ ok: null, note: '' })
  })

  it('bước 2: đánh giá sơ bộ trong 02 ngày từ khi phát hành HSMT', () => {
    expect(assessDeadline(d('2026-12-14'))).toEqual(d('2026-12-16'))
    expect(assessDeadline(null)).toBeNull()
  })

  it('bước 5: hoàn thành hồ sơ trước hạn đóng thầu tối thiểu 01 ngày', () => {
    expect(prepareDeadline(d('2026-12-28'))).toEqual(d('2026-12-27'))
  })

  it('thời điểm đóng thầu hiểu theo giờ Việt Nam', () => {
    const closing = parseVnDateTime('2026-12-28T09:00')!
    expect(closing.toISOString()).toBe('2026-12-28T02:00:00.000Z')
    expect(toVnDateTimeInput(closing)).toBe('2026-12-28T09:00')
    expect(parseVnDateTime('28/12/2026')).toBeNull()
    expect(hoursToClosing(closing, new Date('2026-12-27T02:00:00Z'))).toBe(24)
  })

  it('cảnh báo: quá hạn đánh giá, đến hạn hoàn thành hồ sơ, đã qua giờ đóng thầu', () => {
    const closingAt = parseVnDateTime('2026-12-28T09:00')!
    const base = { issuedDate: d('2026-12-14'), closingAt, closingDate: d('2026-12-28'), assessedAt: null, decidedAt: null }
    expect(tenderAlerts({ ...base, status: 'THEO_DOI' }, d('2026-12-16'), new Date('2026-12-16T03:00:00Z'))).toEqual([])
    expect(tenderAlerts({ ...base, status: 'THEO_DOI' }, d('2026-12-17'), new Date('2026-12-17T03:00:00Z'))).toEqual(['Quá hạn đánh giá sơ bộ (02 ngày từ khi phát hành HSMT)'])
    const decided = { ...base, status: 'THAM_DU' as const, decidedAt: new Date('2026-12-15T03:00:00Z') }
    expect(tenderAlerts(decided, d('2026-12-26'), new Date('2026-12-26T03:00:00Z'))).toEqual([])
    expect(tenderAlerts(decided, d('2026-12-27'), new Date('2026-12-27T03:00:00Z'))).toEqual(['Đến hạn hoàn thành hồ sơ dự thầu (trước đóng thầu 01 ngày)'])
    expect(tenderAlerts(decided, d('2026-12-28'), new Date('2026-12-28T02:30:00Z'))).toEqual(['Đã qua giờ đóng thầu, chưa ghi nộp hồ sơ'])
    expect(tenderAlerts({ ...decided, status: 'DA_NOP' }, d('2026-12-28'), new Date('2026-12-28T02:30:00Z'))).toEqual([])
  })
})
