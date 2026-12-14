import { describe, expect, it } from 'vitest'
import { parseDateOnly } from '@/lib/rules/dates'
import {
  claimDeadlines,
  claimNeedsDirector,
  claimOutsidePolicy,
  deliveryClaimDeadline,
  formatRetailNumber,
  mustSignContract,
  suggestWarrantyGroup,
  warrantyDaysFor,
  warrantyUntil,
} from '@/lib/rules/retail'

const d = (s: string) => parseDateOnly(s)!
const settings = { retailWarrantyLargeDays: 90, retailWarrantySmallDays: 30 }

describe('Bán lẻ, bảo hành cây (QC-KD-02)', () => {
  it('Điều 6.1: thời hạn bảo hành theo nhóm', () => {
    expect(warrantyDaysFor('CAY_LON', settings)).toBe(90)
    expect(warrantyDaysFor('CAY_NHO', settings)).toBe(30)
    expect(warrantyDaysFor('HOA_THEO_MUA', settings)).toBe(0)
    expect(warrantyDaysFor('CHAU_VAT_TU', settings)).toBe(0)
    expect(warrantyUntil(d('2026-12-13'), 90)).toEqual(d('2027-03-13'))
    expect(warrantyUntil(d('2026-12-13'), 0)).toBeNull()
    expect(suggestWarrantyGroup('CX')).toBe('CAY_LON')
    expect(suggestWarrantyGroup('CC')).toBe('CAY_NHO')
    expect(suggestWarrantyGroup('DV')).toBeNull()
  })

  it('Điều 1.2: tổ chức từ 50 triệu (chưa VAT) ký hợp đồng 03.1; cá nhân không giới hạn', () => {
    expect(mustSignContract({ organization: true, subtotal: 50_000_000 }, 50_000_000)).toBe(true)
    expect(mustSignContract({ organization: true, subtotal: 49_999_999 }, 50_000_000)).toBe(false)
    expect(mustSignContract({ organization: false, subtotal: 80_000_000 }, 50_000_000)).toBe(false)
  })

  it('Điều 5.2: báo lỗi giao hàng trong 48 giờ, tính từ cuối ngày giao (giờ Việt Nam)', () => {
    // Giao 13/12/2026: hạn 24h00 ngày 15/12/2026 giờ Việt Nam = 17h00 ngày 15/12 UTC
    expect(deliveryClaimDeadline(d('2026-12-13')).toISOString()).toBe('2026-12-15T17:00:00.000Z')
    const delivery = d('2026-12-13')
    expect(claimOutsidePolicy('LOI_GIAO', new Date('2026-12-15T16:59:00Z'), d('2026-12-15'), delivery, null)).toBe(false)
    expect(claimOutsidePolicy('LOI_GIAO', new Date('2026-12-15T17:01:00Z'), d('2026-12-16'), delivery, null)).toBe(true)
  })

  it('Điều 6, 8.2: bảo hành ngoài thời hạn hoặc nhóm không bảo hành là ngoài Chính sách', () => {
    const delivery = d('2026-12-13')
    const at = new Date('2027-01-10T03:00:00Z')
    expect(claimOutsidePolicy('BAO_HANH', at, d('2027-01-10'), delivery, { warrantyDays: 30 })).toBe(false)
    expect(claimOutsidePolicy('BAO_HANH', at, d('2027-01-13'), delivery, { warrantyDays: 30 })).toBe(true)
    expect(claimOutsidePolicy('BAO_HANH', at, d('2027-01-10'), delivery, { warrantyDays: 0 })).toBe(true)
    expect(claimNeedsDirector('THAY_CAY', false)).toBe(false)
    expect(claimNeedsDirector('THAY_CAY', true)).toBe(true)
    expect(claimNeedsDirector('HOAN_TIEN', false)).toBe(true)
    expect(claimNeedsDirector('KHONG_BAO_HANH', true)).toBe(false)
  })

  it('Điều 6.2, 7.2, 5.2: hạn kết luận 03, thay cây 05, hoàn tiền 07 ngày làm việc (nghỉ Chủ nhật)', () => {
    // Thứ Sáu 18/12/2026
    const due = claimDeadlines(d('2026-12-18'))
    expect(due.conclude).toEqual(d('2026-12-22'))
    expect(due.replace).toEqual(d('2026-12-24'))
    expect(due.refund).toEqual(d('2026-12-26'))
  })

  it('Phụ lục 01: số Phiếu bảo hành', () => {
    expect(formatRetailNumber(7, 2027)).toBe('007/2027/PBH/VDR')
  })
})
