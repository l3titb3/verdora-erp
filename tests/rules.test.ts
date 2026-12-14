import { describe, expect, it } from 'vitest'
import { formatVnd, roundVnd, vndInWords } from '@/lib/rules/money'
import { computeTotals, grossMarginPercent, priceFromCost } from '@/lib/rules/pricing'
import {
  addWorkingDays,
  officeMinutesBetween,
  parseDateOnly,
  todayVN,
} from '@/lib/rules/dates'
import {
  canApproveQuote,
  contractApprovalStep,
  contractSignerLevel,
  creditLimitError,
  hdtvContractThreshold,
  needsProjectCode,
  quoteApprovalLevel,
} from '@/lib/rules/approval'
import {
  brokerEntitlement,
  brokerFeeForApproval,
  brokerQuote,
  brokerStandardRate,
  canApprovePayout,
  canConfirmRegistration,
  contractBrokerRate,
  needsChairApproval,
  payoutApproverLevel,
  salesPointsExcluded,
} from '@/lib/rules/brokerage'
import { selfApprovalMonth } from '@/lib/rules/self-approval'
import { agingBucket, isDeliveryOnHold, summarizeAging } from '@/lib/rules/aging'
import { firstResponseLate } from '@/lib/rules/followups'
import {
  formatContractNumber,
  formatProjectCode,
  formatQuoteNumber,
} from '@/lib/rules/numbering'

// Thông số VERDORA (QT-KD-01 03.6; Điều lệ Điều 12.2.d; vốn điều lệ 1 tỷ đồng tạm thay tổng tài sản)
const base = {
  quoteGdThreshold: 50_000_000,
  pgdSignLimit: 100_000_000,
  gdSignLimit: 250_000_000,
  pgdCreditLimit: 30_000_000,
  totalAssets: 1_000_000_000,
  hdtvContractPct: 50,
}
/** Chưa bổ nhiệm PGĐ Kinh doanh (hiện trạng) */
const settings = { ...base, hasPgdKinhDoanh: false }
/** Khi đã bổ nhiệm PGĐ Kinh doanh */
const withPgd = { ...base, hasPgdKinhDoanh: true }
const d = (s: string) => parseDateOnly(s)!

describe('Tiền', () => {
  it('làm tròn và định dạng VND', () => {
    expect(roundVnd(1234.5)).toBe(1235)
    expect(formatVnd(194400000)).toBe('194.400.000')
  })

  it('đọc số tiền bằng chữ', () => {
    expect(vndInWords(0)).toBe('Không đồng')
    expect(vndInWords(15)).toBe('Mười lăm đồng')
    expect(vndInWords(21)).toBe('Hai mươi mốt đồng')
    expect(vndInWords(105)).toBe('Một trăm linh năm đồng')
    expect(vndInWords(1_005_000)).toBe('Một triệu không trăm linh năm nghìn đồng')
    expect(vndInWords(38_880_000)).toBe('Ba mươi tám triệu tám trăm tám mươi nghìn đồng')
    expect(vndInWords(194_400_000)).toBe('Một trăm chín mươi tư triệu bốn trăm nghìn đồng')
    expect(vndInWords(2_000_000_000)).toBe('Hai tỷ đồng')
  })
})

describe('Giá và biên lợi nhuận', () => {
  it('tính tổng báo giá, VAT và biên LN gộp', () => {
    const t = computeTotals(
      [
        { quantity: 12, unitPrice: 520_000, unitCost: 280_000 },
        { quantity: 150, unitPrice: 60_000, unitCost: 35_000 },
      ],
      8,
    )
    expect(t.subtotal).toBe(15_240_000)
    expect(t.vatAmount).toBe(1_219_200)
    expect(t.total).toBe(16_459_200)
    expect(t.costTotal).toBe(8_610_000)
    expect(t.grossMargin).toBe(43.5)
  })

  it('giá bán từ giá vốn theo QT-KD-01', () => {
    expect(priceFromCost(280_000, 45)).toBe(509_091)
    expect(grossMarginPercent(0, 100)).toBe(0)
  })
})

describe('Phê duyệt báo giá (QT-KD-01 bước 4, 5)', () => {
  const none = { contributionMargin: null, contributionFloor: null }
  it('chưa bổ nhiệm PGĐ Kinh doanh: Giám đốc duyệt mọi báo giá', () => {
    const r = quoteApprovalLevel({ ...none, total: 10_000_000, marginAfterBroker: 45, floorMargin: 30 }, settings)
    expect(r.level).toBe('GIAM_DOC')
    expect(r.reasons).toHaveLength(0)
  })

  it('khi có PGĐ Kinh doanh: PGĐ duyệt báo giá đạt sàn, dưới 50 triệu (gồm VAT)', () => {
    expect(quoteApprovalLevel({ ...none, total: 49_999_999, marginAfterBroker: 32, floorMargin: 30 }, withPgd).level).toBe('PGD_KINH_DOANH')
    const r = quoteApprovalLevel({ ...none, total: 50_000_000, marginAfterBroker: 40, floorMargin: 30 }, withPgd)
    expect(r.level).toBe('GIAM_DOC')
    expect(r.reasons[0]).toContain('50 triệu')
  })

  it('bán lẻ: biên LN gộp dưới 30% thì Giám đốc duyệt', () => {
    const r = quoteApprovalLevel({ ...none, total: 20_000_000, marginAfterBroker: 25, floorMargin: 30 }, withPgd)
    expect(r.level).toBe('GIAM_DOC')
    expect(r.reasons[0]).toContain('dưới mức sàn 30%')
  })

  it('mảng phân bổ lợi nhuận: xét theo biên LNĐG sàn (Quy chế 05.1 Điều 5)', () => {
    const r = quoteApprovalLevel({ total: 40_000_000, marginAfterBroker: 25, floorMargin: null, contributionMargin: 11, contributionFloor: 15 }, withPgd)
    expect(r.level).toBe('GIAM_DOC')
    expect(r.reasons[0]).toContain('Biên LNĐG 11%')
    expect(quoteApprovalLevel({ total: 40_000_000, marginAfterBroker: 32, floorMargin: null, contributionMargin: 18, contributionFloor: 15 }, withPgd).level).toBe('PGD_KINH_DOANH')
  })

  it('mảng chưa có sàn (vật tư nông nghiệp, biển hiệu, thiết kế): Giám đốc duyệt', () => {
    const r = quoteApprovalLevel({ ...none, total: 5_000_000, marginAfterBroker: 60, floorMargin: null }, withPgd)
    expect(r.level).toBe('GIAM_DOC')
    expect(r.reasons[0]).toContain('chưa có biên lợi nhuận sàn')
  })

  it('gói thầu vốn nhà nước: không áp sàn chung, Giám đốc duyệt riêng', () => {
    const r = quoteApprovalLevel({ total: 30_000_000, marginAfterBroker: 5, floorMargin: null, contributionMargin: -9, contributionFloor: 15, stateFunded: true }, withPgd)
    expect(r.level).toBe('GIAM_DOC')
    expect(r.reasons).toHaveLength(1)
    expect(r.reasons[0]).toContain('vốn nhà nước')
  })

  it('quyền duyệt theo vai trò', () => {
    const pgd = { id: 'a', role: 'PGD_KINH_DOANH' as const, isChairman: false }
    const gd = { id: 'b', role: 'GIAM_DOC' as const, isChairman: false }
    const ct = { id: 'c', role: 'CHU_TICH_HDTV' as const, isChairman: true }
    expect(canApproveQuote(pgd, 'PGD_KINH_DOANH')).toBe(true)
    expect(canApproveQuote(pgd, 'GIAM_DOC')).toBe(false)
    expect(canApproveQuote(gd, 'GIAM_DOC')).toBe(true)
    expect(canApproveQuote(ct, 'GIAM_DOC')).toBe(false)
  })
})

describe('Ký hợp đồng (QT-KD-01 bước 7; Điều lệ Điều 12.2.d; Quy chế tài chính Điều 8)', () => {
  it('chưa có PGĐ: Giám đốc ký dưới 250 triệu; từ 250 triệu Chủ tịch HĐTV phê duyệt', () => {
    expect(contractSignerLevel('MUA_BAN', 50_000_000, settings)).toBe('GIAM_DOC')
    expect(contractSignerLevel('THI_CONG', 249_999_999, settings)).toBe('GIAM_DOC')
    expect(contractSignerLevel('THI_CONG', 250_000_000, settings)).toBe('CHU_TICH')
    expect(contractSignerLevel('THIET_KE', 30_000_000, settings)).toBe('GIAM_DOC')
  })

  it('từ 50% tổng tài sản (500 triệu khi tạm lấy vốn điều lệ): HĐTV thông qua', () => {
    expect(hdtvContractThreshold(settings)).toBe(500_000_000)
    expect(contractSignerLevel('CHAM_SOC', 499_999_999, settings)).toBe('CHU_TICH')
    expect(contractSignerLevel('CHAM_SOC', 500_000_000, settings)).toBe('HDTV')
    expect(contractSignerLevel('THI_CONG', 900_000_000, { ...settings, totalAssets: 2_000_000_000 })).toBe('CHU_TICH')
  })

  it('khách hàng, nhà cung cấp là người có liên quan: HĐTV chấp thuận dù giá trị nhỏ', () => {
    expect(contractSignerLevel('MUA_BAN', 5_000_000, settings, { relatedParty: true })).toBe('HDTV')
  })

  it('khi có PGĐ Kinh doanh: ký mua bán, cho thuê, chăm sóc dưới 100 triệu theo ủy quyền', () => {
    expect(contractSignerLevel('MUA_BAN', 99_999_999, withPgd)).toBe('PGD_KINH_DOANH')
    expect(contractSignerLevel('CHAM_SOC', 100_000_000, withPgd)).toBe('GIAM_DOC')
    expect(contractSignerLevel('THI_CONG', 50_000_000, withPgd)).toBe('GIAM_DOC')
    expect(contractSignerLevel('VSMT', 50_000_000, withPgd)).toBe('GIAM_DOC')
    expect(contractSignerLevel('THIET_KE', 50_000_000, withPgd)).toBe('GIAM_DOC')
  })

  it('cấp Chủ tịch, HĐTV: Giám đốc đề xuất rồi Chủ tịch HĐTV phê duyệt', () => {
    const gd = { id: 'gd', role: 'GIAM_DOC' as const, isChairman: false }
    const ct = { id: 'ct', role: 'CHU_TICH_HDTV' as const, isChairman: true }
    for (const signerLevel of ['CHU_TICH', 'HDTV'] as const) {
      expect(contractApprovalStep(gd, { signerLevel, proposedAt: null })).toBe('PROPOSE')
      expect(contractApprovalStep(ct, { signerLevel, proposedAt: null })).toBeNull()
      expect(contractApprovalStep(ct, { signerLevel, proposedAt: new Date() })).toBe('APPROVE')
      expect(contractApprovalStep(gd, { signerLevel, proposedAt: new Date() })).toBeNull()
    }
    expect(contractApprovalStep(ct, { signerLevel: 'GIAM_DOC', proposedAt: null })).toBeNull()
  })

  it('cấp mã công trình theo mảng và giá trị', () => {
    expect(needsProjectCode({ allocatesProfit: true, projectCodeMinValue: 20_000_000 }, 20_000_000)).toBe(true)
    expect(needsProjectCode({ allocatesProfit: true, projectCodeMinValue: 50_000_000 }, 40_000_000)).toBe(false)
    expect(needsProjectCode({ allocatesProfit: false, projectCodeMinValue: null }, 90_000_000)).toBe(false)
  })
})

describe('Chi phí môi giới, phát triển khách hàng (QC-KD-01)', () => {
  const seg = {
    THI_CONG: { floorMargin: 15, contributionFloor: 15, largeOrderMinValue: null, brokerRate: 5, brokerRenewalRate: null },
    CHAM_SOC: { floorMargin: 25, contributionFloor: 20, largeOrderMinValue: null, brokerRate: 5, brokerRenewalRate: 2 },
    VSMT: { floorMargin: null, contributionFloor: 12, largeOrderMinValue: null, brokerRate: 3, brokerRenewalRate: 1 },
    BAN_BUON: { floorMargin: 10, contributionFloor: 10, largeOrderMinValue: 50_000_000, brokerRate: 3, brokerRenewalRate: null },
    BAN_LE: { floorMargin: 30, contributionFloor: null, largeOrderMinValue: null, brokerRate: null, brokerRenewalRate: null },
  }
  const s = { overheadRate: 14, brokerMinRate: 2 }

  it('mức chi theo mảng, tái ký, đơn lớn (Điều 4)', () => {
    expect(brokerStandardRate(seg.THI_CONG, 100_000_000, false)).toBe(5)
    expect(brokerStandardRate(seg.CHAM_SOC, 60_000_000, true)).toBe(2)
    expect(brokerStandardRate(seg.VSMT, 60_000_000, true)).toBe(1)
    expect(brokerStandardRate(seg.BAN_BUON, 49_000_000, false)).toBe(0)
    expect(brokerStandardRate(seg.BAN_BUON, 50_000_000, false)).toBe(3)
    expect(brokerStandardRate(seg.BAN_LE, 30_000_000, false)).toBe(0)
  })

  it('khoản chi tính vào dự toán; biên LNĐG = biên sau môi giới - chi phí chung 14% (năm 2027)', () => {
    // Thi công 100 triệu, giá vốn 60 triệu: biên gộp 40%, môi giới 5% -> 35%, LNĐG 21%
    const r = brokerQuote({ subtotal: 100_000_000, costTotal: 60_000_000, isRenewal: false, hasBroker: true }, seg.THI_CONG, s)
    expect(r.rate).toBe(5)
    expect(r.fee).toBe(5_000_000)
    expect(r.marginAfterBroker).toBe(35)
    expect(r.contributionMargin).toBe(21)
    expect(r.reduced).toBe(false)
  })

  it('không có người mang về: không phát sinh khoản chi', () => {
    const r = brokerQuote({ subtotal: 100_000_000, costTotal: 60_000_000, isRenewal: false, hasBroker: false }, seg.THI_CONG, s)
    expect(r.fee).toBe(0)
    expect(r.contributionMargin).toBe(26)
  })

  it('mức đầy đủ làm dưới sàn thì giảm tương ứng, không thấp hơn 2% (Điều 5.3)', () => {
    // Biên gộp 32%: trần = 32 - 14 - 15 = 3% -> mức chi 3%
    const r = brokerQuote({ subtotal: 100_000_000, costTotal: 68_000_000, isRenewal: false, hasBroker: true }, seg.THI_CONG, s)
    expect(r.rate).toBe(3)
    expect(r.reduced).toBe(true)
    expect(r.contributionMargin).toBe(15)
    // Biên gộp 30%: trần 1% < 2% -> giữ 2%, vẫn dưới sàn (trình Giám đốc)
    const low = brokerQuote({ subtotal: 100_000_000, costTotal: 70_000_000, isRenewal: false, hasBroker: true }, seg.THI_CONG, s)
    expect(low.rate).toBe(2)
    expect(low.contributionMargin).toBe(14)
    // Vệ sinh môi trường tái ký 1% thấp hơn 2%: giữ 1%
    const vs = brokerQuote({ subtotal: 100_000_000, costTotal: 90_000_000, isRenewal: true, hasBroker: true }, seg.VSMT, s)
    expect(vs.rate).toBe(1)
  })

  it('bán buôn dưới 50 triệu: không chi môi giới, không áp biên LNĐG sàn', () => {
    const r = brokerQuote({ subtotal: 40_000_000, costTotal: 30_000_000, isRenewal: false, hasBroker: true }, seg.BAN_BUON, s)
    expect(r.fee).toBe(0)
    expect(r.contributionFloor).toBeNull()
    expect(contractBrokerRate(3, seg.BAN_BUON, 45_000_000)).toBe(0)
    expect(contractBrokerRate(3, seg.BAN_BUON, 55_000_000)).toBe(3)
  })

  it('chi trả theo tiền thực thu (Điều 6)', () => {
    const p = { brokerFirstPct: 40, brokerDepositCap: 20 }
    // Phí 5 triệu, hợp đồng 108 triệu, cọc 32,4 triệu: đợt 1 = min(2 triệu, 6,48 triệu) = 2 triệu
    expect(brokerEntitlement({ fee: 5_000_000, contractTotal: 108_000_000, deposit: 32_400_000, collected: 32_400_000 }, p)).toEqual({ first: 2_000_000, entitled: 2_000_000 })
    // Thu thêm một nửa phần còn lại: hưởng thêm một nửa của 3 triệu
    expect(brokerEntitlement({ fee: 5_000_000, contractTotal: 108_000_000, deposit: 32_400_000, collected: 70_200_000 }, p).entitled).toBe(3_500_000)
    expect(brokerEntitlement({ fee: 5_000_000, contractTotal: 108_000_000, deposit: 32_400_000, collected: 108_000_000 }, p).entitled).toBe(5_000_000)
    // Đợt 1 không vượt 20% tiền cọc
    expect(brokerEntitlement({ fee: 5_000_000, contractTotal: 108_000_000, deposit: 5_000_000, collected: 5_000_000 }, p).first).toBe(1_000_000)
    // Chưa nhận cọc: chưa phát sinh quyền hưởng
    expect(brokerEntitlement({ fee: 5_000_000, contractTotal: 108_000_000, deposit: 0, collected: 50_000_000 }, p).entitled).toBe(0)
  })

  it('thẩm quyền duyệt chi, không tự duyệt (Điều 8.1)', () => {
    const gd = { id: 'gd', role: 'GIAM_DOC' as const, isChairman: false }
    const ct = { id: 'ct', role: 'CHU_TICH_HDTV' as const, isChairman: true }
    const ngoai = { kind: 'BEN_NGOAI' as const, userId: null, userRole: null, userIsChairman: false }
    const pgdkd = { kind: 'NOI_BO' as const, userId: 'pgd', userRole: 'PGD_KINH_DOANH' as const, userIsChairman: false }
    const chuTich = { kind: 'NOI_BO' as const, userId: 'ct', userRole: 'CHU_TICH_HDTV' as const, userIsChairman: true }
    const giamDoc = { kind: 'NOI_BO' as const, userId: 'gd', userRole: 'GIAM_DOC' as const, userIsChairman: false }
    expect(payoutApproverLevel(ngoai)).toBe('GIAM_DOC')
    expect(payoutApproverLevel(pgdkd)).toBe('CHU_TICH')
    expect(payoutApproverLevel(chuTich)).toBe('GIAM_DOC')
    expect(canApprovePayout(gd, ngoai)).toBe(true)
    expect(canApprovePayout(gd, pgdkd)).toBe(false)
    expect(canApprovePayout(ct, pgdkd)).toBe(true)
    expect(canApprovePayout(ct, chuTich)).toBe(false)
    expect(canApprovePayout(gd, chuTich)).toBe(true)
    expect(canApprovePayout(gd, giamDoc)).toBe(false)
    expect(canApprovePayout(ct, giamDoc)).toBe(true)
    expect(canConfirmRegistration(gd, giamDoc)).toBe(false)
    expect(canConfirmRegistration(ct, giamDoc)).toBe(true)
    expect(canConfirmRegistration(gd, pgdkd)).toBe(true)
  })

  it('hợp đồng môi giới bên ngoài từ 50 triệu cần CT HĐTV chấp thuận; điểm vai trò Kinh doanh', () => {
    expect(needsChairApproval('BEN_NGOAI', 50_000_000, { brokerChairLimit: 50_000_000 })).toBe(true)
    expect(needsChairApproval('BEN_NGOAI', 49_999_999, { brokerChairLimit: 50_000_000 })).toBe(false)
    expect(needsChairApproval('NOI_BO', 80_000_000, { brokerChairLimit: 50_000_000 })).toBe(false)
    // Dự kiến 900 triệu x 5% = 45 triệu nhưng hợp đồng ký 1,1 tỷ: khoản chi 55 triệu vẫn cần CT HĐTV chấp thuận
    expect(brokerFeeForApproval(seg.THI_CONG, 900_000_000, [55_000_000])).toBe(55_000_000)
    expect(brokerFeeForApproval(seg.THI_CONG, 1_200_000_000, [])).toBe(60_000_000)
    expect(salesPointsExcluded('u1', { kind: 'NOI_BO', userId: 'u1' })).toBe(true)
    expect(salesPointsExcluded('u2', { kind: 'NOI_BO', userId: 'u1' })).toBe(false)
    expect(salesPointsExcluded('u1', null)).toBe(false)
  })
})

describe('Hạn mức nợ (Điều 6 Quy chế tài chính)', () => {
  const pgd = { id: 'a', role: 'PGD_KINH_DOANH' as const, isChairman: false }
  const gd = { id: 'b', role: 'GIAM_DOC' as const, isChairman: false }
  it('khách lẻ không cho nợ', () => {
    expect(creditLimitError(gd, 'CA_NHAN', 1_000_000, settings)).not.toBeNull()
  })
  it('PGĐ Kinh doanh duyệt đến 30 triệu', () => {
    expect(creditLimitError(pgd, 'TO_CHUC', 30_000_000, settings)).toBeNull()
    expect(creditLimitError(pgd, 'TO_CHUC', 30_000_001, settings)).not.toBeNull()
    expect(creditLimitError(gd, 'TO_CHUC', 80_000_000, settings)).toBeNull()
  })
})

describe('Tuổi nợ (file 04.3, sheet Cong no)', () => {
  const asOf = d('2026-11-30')
  const rows = [
    { amount: 194_400_000, paidAmount: 194_400_000, dueDate: d('2026-10-15') },
    { amount: 38_880_000, paidAmount: 0, dueDate: d('2026-11-10') },
    { amount: 48_600_000, paidAmount: 32_400_000, dueDate: d('2026-11-10') },
    { amount: 64_800_000, paidAmount: 0, dueDate: d('2026-12-05') },
  ]

  it('khớp số liệu ví dụ trong file Excel', () => {
    expect(agingBucket(rows[0], asOf)).toBe('DA_THU_DU')
    expect(agingBucket(rows[1], asOf)).toBe('QH_1_30')
    const s = summarizeAging(rows, asOf)
    expect(s.totalOutstanding).toBe(119_880_000)
    expect(s.TRONG_HAN).toBe(64_800_000)
    expect(s.QH_1_30).toBe(55_080_000)
    expect(s.over30).toBe(0)
    expect(s.over30Ratio).toBe(0)
  })

  it('tạm dừng giao hàng khi quá hạn trên 30 ngày', () => {
    expect(isDeliveryOnHold(rows, asOf)).toBe(false)
    expect(isDeliveryOnHold(rows, d('2026-12-11'))).toBe(true)
  })
})

describe('Ngày làm việc và giờ hành chính', () => {
  it('bỏ qua Chủ nhật khi cộng ngày làm việc', () => {
    // 10/10/2026 là Thứ Bảy -> +2 ngày làm việc = Thứ Ba 13/10
    expect(addWorkingDays(d('2026-10-10'), 2).toISOString().slice(0, 10)).toBe('2026-10-13')
  })

  it('đếm phút giờ hành chính theo giờ Việt Nam', () => {
    // Thứ Hai 12/10/2026 11:20 -> 13:40 giờ VN: 10 phút buổi sáng + 10 phút buổi chiều
    const start = new Date('2026-10-12T04:20:00Z')
    const end = new Date('2026-10-12T06:40:00Z')
    expect(officeMinutesBetween(start, end)).toBe(20)
  })

  it('khách nhắn ngoài giờ không tính trễ cho đến giờ làm việc', () => {
    // Chủ nhật 11/10/2026 20:00 giờ VN, phản hồi Thứ Hai 07:40
    const received = new Date('2026-10-11T13:00:00Z')
    const contact = new Date('2026-10-12T00:40:00Z')
    expect(firstResponseLate(received, contact, contact)).toBe(false)
  })

  it('ngày hôm nay theo giờ Việt Nam', () => {
    expect(todayVN(new Date('2026-10-12T18:30:00Z')).toISOString().slice(0, 10)).toBe('2026-10-13')
  })
})

describe('Đánh số chứng từ', () => {
  it('theo mẫu biểu của công ty', () => {
    expect(formatQuoteNumber(7, 2026)).toBe('007/2026/BG-VDR')
    expect(formatContractNumber('MUA_BAN', 12, 2026, 'KH-0003')).toBe('012/2026/HĐMB/VDR-KH0003')
    // 06.1: HĐxx/VDR-[viết tắt đối tác]; bỏ dấu tiếng Việt
    expect(formatContractNumber('THIET_KE', 3, 2027, 'Đông Á')).toBe('003/2027/HĐTK/VDR-DONGA')
    expect(formatContractNumber('THI_CONG', 1, 2027, 'VGC')).toBe('001/2027/HĐTC/VDR-VGC')
    expect(formatProjectCode(1, 2026)).toBe('CT-2026-001')
  })
})

describe('Kiểm soát tự lập, tự duyệt', () => {
  it('kỳ theo tháng; sai định dạng thì lấy tháng hiện tại', () => {
    const now = d('2026-12-01')
    const r = selfApprovalMonth('2027-02', now)
    expect(r.value).toBe('2027-02')
    expect(r.from.toISOString().slice(0, 10)).toBe('2027-02-01')
    expect(r.to.toISOString().slice(0, 10)).toBe('2027-03-01')
    expect(selfApprovalMonth('2027-13', now).value).toBe('2026-12')
    expect(selfApprovalMonth(undefined, now).to.toISOString().slice(0, 10)).toBe('2027-01-01')
  })
})

import {
  PROJECT_STEPS,
  belowSurvivalStandard,
  currentStep,
  isStepOverdue,
  nextWarrantyCheck,
  stepDeadline,
  survivalRate,
  warrantyCheckOverdue,
  warrantyEnd,
} from '@/lib/rules/project'

/** Mức ban đầu của các ngưỡng công trình (Thiết lập), theo QT-KT-01 mục 4, bước 8, 9; 01.3 Điều 8, 11.3; 05.1 Điều 4.3 */
const LIM = { offBudgetApprovalLimit: 2_000_000, offBudgetChairReport: 10_000_000, overrunReportPct: 5, warrantyReservePct: 3, settlementDays: 10, minSurvivalRate: 95, warrantyCheckDays: 15 }

describe('Tiến độ công trình (QT-KT-01, hồ sơ 03.6)', () => {
  const d = (s: string) => parseDateOnly(s)!
  const dates = { codeDate: d('2027-03-01'), startDate: d('2027-03-10'), acceptedDate: d('2027-04-20') }

  it('có đủ 10 bước theo mục 2 QT-KT-01', () => {
    expect(PROJECT_STEPS.map((s) => s.step)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(PROJECT_STEPS[8].standard).toBe('Tỷ lệ cây sống ≥ 95%')
  })

  it('hạn từng bước: bước 1 trong 02 ngày sau khi có mã; bước 2, 4 trước khởi công; bước 6 trước nghiệm thu với khách 01 ngày; bước 8 trong 10 ngày sau nghiệm thu', () => {
    const recs = [{ step: 7, plannedDate: d('2027-04-18'), doneDate: null }, { step: 3, plannedDate: d('2027-03-08'), doneDate: null }]
    expect(stepDeadline(1, dates, recs, LIM)).toEqual(d('2027-03-03'))
    expect(stepDeadline(2, dates, recs, LIM)).toEqual(d('2027-03-09'))
    expect(stepDeadline(4, dates, recs, LIM)).toEqual(d('2027-03-09'))
    expect(stepDeadline(6, dates, recs, LIM)).toEqual(d('2027-04-17'))
    expect(stepDeadline(8, dates, recs, LIM)).toEqual(d('2027-04-30'))
    // Bước không có hạn cố định: theo kế hoạch tiến độ
    expect(stepDeadline(3, dates, recs, LIM)).toEqual(d('2027-03-08'))
    expect(stepDeadline(5, dates, recs, LIM)).toBeNull()
  })

  it('quá hạn khi chưa xong và đã qua hạn; bước đang làm là bước nhỏ nhất chưa xong', () => {
    const recs = [{ step: 1, plannedDate: null, doneDate: d('2027-03-02') }]
    expect(isStepOverdue(1, dates, recs, d('2027-03-05'), LIM)).toBe(false)
    expect(isStepOverdue(2, dates, recs, d('2027-03-09'), LIM)).toBe(false)
    expect(isStepOverdue(2, dates, recs, d('2027-03-10'), LIM)).toBe(true)
    expect(currentStep(recs)).toBe(2)
    expect(currentStep(PROJECT_STEPS.map((s) => ({ step: s.step, plannedDate: null, doneDate: d('2027-05-01') })))).toBeNull()
  })

  it('tỷ lệ cây sống tối thiểu 95%', () => {
    expect(survivalRate(200, 8)).toBe(96)
    expect(survivalRate(120, 7)).toBe(94.2)
    expect(belowSurvivalStandard(96, LIM)).toBe(false)
    expect(belowSurvivalStandard(94.2, LIM)).toBe(true)
    expect(belowSurvivalStandard(95, LIM)).toBe(false)
    expect(() => survivalRate(0, 0)).toThrow()
    expect(() => survivalRate(10, 11)).toThrow()
  })

  it('kiểm tra bảo hành 15 ngày/lần đến hết thời hạn bảo hành', () => {
    expect(warrantyEnd(d('2027-04-20'), 90)).toEqual(d('2027-07-19'))
    expect(nextWarrantyCheck(d('2027-04-20'), 90, [], LIM)).toEqual(d('2027-05-05'))
    expect(nextWarrantyCheck(d('2027-04-20'), 90, [d('2027-05-04')], LIM)).toEqual(d('2027-05-19'))
    expect(nextWarrantyCheck(d('2027-04-20'), 90, [d('2027-07-10')], LIM)).toBeNull()
    expect(nextWarrantyCheck(d('2027-04-20'), null, [], LIM)).toBeNull()
    expect(warrantyCheckOverdue(d('2027-04-20'), 90, [], d('2027-05-05'), LIM)).toBe(false)
    expect(warrantyCheckOverdue(d('2027-04-20'), 90, [], d('2027-05-06'), LIM)).toBe(true)
  })

  it('ngưỡng lấy từ Thiết lập: đổi số ngày, tỷ lệ thì hạn và cảnh báo đổi theo', () => {
    const lim = { ...LIM, settlementDays: 7, minSurvivalRate: 97, warrantyCheckDays: 10 }
    expect(stepDeadline(8, dates, [], lim)).toEqual(d('2027-04-27'))
    expect(belowSurvivalStandard(96, lim)).toBe(true)
    expect(nextWarrantyCheck(d('2027-04-20'), 90, [], lim)).toEqual(d('2027-04-30'))
  })
})

import {
  collectedExVat,
  costNeedsApproval,
  costNeedsChairReport,
  mustReportOverrun,
  overrunPercent,
  projectProfit,
  projectRates,
} from '@/lib/rules/settlement'

describe('Dự toán - quyết toán công trình (05.1 Điều 3, 5; mô hình 05.3; QT-KT-01 mục 4)', () => {
  it('khớp dòng ví dụ CT-2026-001 của sheet "Cong trinh" 05.3 khi dùng chi phí chung 14%', () => {
    // E 300.000.000; F 130.000.000; G 50.000.000; H 12.000.000; I = 3% E; J 0; đã thu 300.000.000.
    // Cột M của 05.3 tự giảm mức chi môi giới 5% để giữ biên sàn 15%: MIN(15.000.000, MAX(6.000.000, 12.000.000)) = 12.000.000
    const r = projectProfit({
      revenue: 300_000_000,
      costs: { VAT_TU: 130_000_000, NHAN_CONG: 50_000_000, MAY_VC: 12_000_000, KHAC: 0 },
      warrantyReserve: true,
      warrantyReservePct: 3,
      brokerFee: 12_000_000,
      overheadRate: 14,
      contributionFloor: 15,
      collected: 300_000_000,
    })
    expect(r.reserve).toBe(9_000_000)
    expect(r.directCost).toBe(213_000_000)
    expect(r.gross).toBe(87_000_000)
    expect(r.overhead).toBe(42_000_000)
    expect(r.contribution).toBe(45_000_000)
    expect(r.margin).toBeCloseTo(15)
    expect(r.meetsFloor).toBe(true)
    expect(r.contributionCollected).toBe(45_000_000)
    // Không đạt sàn: không tính LNĐG đã thu
    const low = projectProfit({ revenue: 300_000_000, costs: { VAT_TU: 130_000_000, NHAN_CONG: 50_000_000, MAY_VC: 12_000_000, KHAC: 0 }, warrantyReserve: true, warrantyReservePct: 3, brokerFee: 15_000_000, overheadRate: 14, contributionFloor: 15, collected: 300_000_000 })
    expect(low.contribution).toBe(42_000_000)
    expect(low.meetsFloor).toBe(false)
    expect(low.contributionCollected).toBe(0)
  })

  it('LNĐG chỉ tính phần doanh thu đã thu tiền', () => {
    const r = projectProfit({ revenue: 45_000_000, costs: { VAT_TU: 5_000_000, NHAN_CONG: 18_000_000, MAY_VC: 1_500_000, KHAC: 0 }, warrantyReserve: false, warrantyReservePct: 3, brokerFee: 0, overheadRate: 14, contributionFloor: 12, collected: 30_000_000 })
    expect(r.contribution).toBe(14_200_000)
    expect(r.meetsFloor).toBe(true)
    expect(r.collectedRatio).toBeCloseTo(2 / 3)
    expect(r.contributionCollected).toBe(9_466_667)
    expect(collectedExVat(32_400_000, { value: 30_000_000, total: 32_400_000 })).toBe(30_000_000)
  })

  it('mua ngoài dự toán quá 2.000.000 đồng/lần chờ Giám đốc duyệt; từ 10 triệu báo cáo CT HĐTV', () => {
    expect(costNeedsApproval({ inBudget: false, amount: 2_000_000 }, LIM)).toBe(false)
    expect(costNeedsApproval({ inBudget: false, amount: 2_000_001 }, LIM)).toBe(true)
    expect(costNeedsApproval({ inBudget: true, amount: 50_000_000 }, LIM)).toBe(false)
    expect(costNeedsChairReport({ inBudget: false, amount: 10_000_000 }, LIM)).toBe(true)
    expect(costNeedsChairReport({ inBudget: false, amount: 9_999_999 }, LIM)).toBe(false)
  })

  it('tổng chi vượt dự toán từ 5% phải báo cáo Giám đốc', () => {
    expect(overrunPercent(100_000_000, 104_000_000)).toBe(4)
    expect(mustReportOverrun(100_000_000, 104_999_999, LIM)).toBe(false)
    expect(mustReportOverrun(100_000_000, 105_000_000, LIM)).toBe(true)
    expect(overrunPercent(0, 1)).toBeNull()
    expect(mustReportOverrun(100_000_000, 104_000_000, { overrunReportPct: 4 })).toBe(true)
  })

  it('công trình đã chốt quyết toán giữ tỷ lệ chi phí chung, dự phòng bảo hành lúc chốt; chưa chốt dùng Thiết lập', () => {
    const company = { overheadRate: 16, warrantyReservePct: 4 }
    expect(projectRates(null, company)).toEqual({ overheadRate: 16, warrantyReservePct: 4 })
    expect(projectRates({ settledAt: null, settledOverheadRate: null, settledWarrantyPct: null }, company)).toEqual({ overheadRate: 16, warrantyReservePct: 4 })
    expect(projectRates({ settledAt: new Date('2027-05-01T00:00:00Z'), settledOverheadRate: 14, settledWarrantyPct: 3 }, company)).toEqual({ overheadRate: 14, warrantyReservePct: 3 })
  })
})
