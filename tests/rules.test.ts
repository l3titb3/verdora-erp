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
import { agingBucket, isDeliveryOnHold, summarizeAging } from '@/lib/rules/aging'
import { firstResponseLate } from '@/lib/rules/followups'
import {
  formatContractNumber,
  formatProjectCode,
  formatQuoteNumber,
} from '@/lib/rules/numbering'

const settings = {
  quoteGdThreshold: 100_000_000,
  pgdSignLimit: 200_000_000,
  gdSignLimit: 500_000_000,
  pgdCreditLimit: 30_000_000,
}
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
  const base = { contributionMargin: null, contributionFloor: null }
  it('PGĐ Kinh doanh duyệt khi đạt mức sàn và dưới 100 triệu', () => {
    const r = quoteApprovalLevel({ ...base, total: 50_000_000, marginAfterBroker: 32, floorMargin: 30 }, settings)
    expect(r.level).toBe('PGD_KINH_DOANH')
    expect(r.reasons).toHaveLength(0)
  })

  it('Giám đốc duyệt khi biên sau chi phí môi giới dưới mức sàn', () => {
    const r = quoteApprovalLevel({ ...base, total: 50_000_000, marginAfterBroker: 25, floorMargin: 30 }, settings)
    expect(r.level).toBe('GIAM_DOC')
  })

  it('Giám đốc duyệt khi biên LNĐG dưới sàn dù biên gộp đạt sàn', () => {
    const r = quoteApprovalLevel({ total: 80_000_000, marginAfterBroker: 25, floorMargin: 15, contributionMargin: 13, contributionFloor: 15 }, settings)
    expect(r.level).toBe('GIAM_DOC')
    expect(r.reasons[0]).toContain('Biên LNĐG 13%')
  })

  it('Giám đốc duyệt khi từ 100 triệu', () => {
    expect(quoteApprovalLevel({ ...base, total: 100_000_000, marginAfterBroker: 40, floorMargin: 30 }, settings).level).toBe('GIAM_DOC')
  })

  it('mảng chưa có biên gộp sàn nhưng có biên LNĐG sàn: xét theo biên LNĐG', () => {
    expect(quoteApprovalLevel({ ...base, total: 5_000_000, marginAfterBroker: 60, floorMargin: null }, settings).level).toBe('GIAM_DOC')
    expect(quoteApprovalLevel({ total: 50_000_000, marginAfterBroker: 30, floorMargin: null, contributionMargin: 18, contributionFloor: 12 }, settings).level).toBe('PGD_KINH_DOANH')
  })

  it('quyền duyệt theo vai trò', () => {
    const pgd = { id: 'a', role: 'PGD_KINH_DOANH' as const, isChairman: false }
    const gd = { id: 'b', role: 'GIAM_DOC' as const, isChairman: false }
    const nv = { id: 'c', role: 'NV_KINH_DOANH' as const, isChairman: false }
    expect(canApproveQuote(pgd, 'PGD_KINH_DOANH')).toBe(true)
    expect(canApproveQuote(pgd, 'GIAM_DOC')).toBe(false)
    expect(canApproveQuote(gd, 'GIAM_DOC')).toBe(true)
    expect(canApproveQuote(nv, 'PGD_KINH_DOANH')).toBe(false)
  })
})

describe('Ký hợp đồng (QT-KD-01 bước 7, GUQ 01, 02/2026)', () => {
  it('xác định cấp ký theo loại và giá trị', () => {
    expect(contractSignerLevel('MUA_BAN', 199_999_999, settings)).toBe('PGD_KINH_DOANH')
    expect(contractSignerLevel('MUA_BAN', 200_000_000, settings)).toBe('GIAM_DOC')
    expect(contractSignerLevel('THI_CONG', 150_000_000, settings)).toBe('GIAM_DOC')
    expect(contractSignerLevel('CHO_THUE', 499_000_000, settings)).toBe('GIAM_DOC')
    expect(contractSignerLevel('CHAM_SOC', 500_000_000, settings)).toBe('CHU_TICH')
  })

  it('hợp đồng vệ sinh môi trường do Giám đốc ký (GUQ 02/2026 bản Final không ủy quyền PGĐ KD)', () => {
    expect(contractSignerLevel('VSMT', 150_000_000, settings)).toBe('GIAM_DOC')
    expect(contractSignerLevel('CHAM_SOC', 150_000_000, settings)).toBe('PGD_KINH_DOANH')
  })

  it('hợp đồng từ 500 triệu: Giám đốc đề xuất rồi Chủ tịch HĐTV phê duyệt, ký', () => {
    const gd = { id: 'gd', role: 'GIAM_DOC' as const, isChairman: false }
    const ct = { id: 'ct', role: 'PGD_KY_THUAT' as const, isChairman: true }
    expect(contractApprovalStep(gd, { signerLevel: 'CHU_TICH', proposedAt: null })).toBe('PROPOSE')
    expect(contractApprovalStep(ct, { signerLevel: 'CHU_TICH', proposedAt: null })).toBeNull()
    expect(contractApprovalStep(ct, { signerLevel: 'CHU_TICH', proposedAt: new Date() })).toBe('APPROVE')
    expect(contractApprovalStep(gd, { signerLevel: 'CHU_TICH', proposedAt: new Date() })).toBeNull()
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
  const s = { overheadRate: 12, brokerMinRate: 2 }

  it('mức chi theo mảng, tái ký, đơn lớn (Điều 4)', () => {
    expect(brokerStandardRate(seg.THI_CONG, 100_000_000, false)).toBe(5)
    expect(brokerStandardRate(seg.CHAM_SOC, 60_000_000, true)).toBe(2)
    expect(brokerStandardRate(seg.VSMT, 60_000_000, true)).toBe(1)
    expect(brokerStandardRate(seg.BAN_BUON, 49_000_000, false)).toBe(0)
    expect(brokerStandardRate(seg.BAN_BUON, 50_000_000, false)).toBe(3)
    expect(brokerStandardRate(seg.BAN_LE, 30_000_000, false)).toBe(0)
  })

  it('khoản chi tính vào dự toán; biên LNĐG = biên sau môi giới - chi phí chung 12%', () => {
    // Thi công 100 triệu, giá vốn 60 triệu: biên gộp 40%, môi giới 5% -> 35%, LNĐG 23%
    const r = brokerQuote({ subtotal: 100_000_000, costTotal: 60_000_000, isRenewal: false, hasBroker: true }, seg.THI_CONG, s)
    expect(r.rate).toBe(5)
    expect(r.fee).toBe(5_000_000)
    expect(r.marginAfterBroker).toBe(35)
    expect(r.contributionMargin).toBe(23)
    expect(r.reduced).toBe(false)
  })

  it('không có người mang về: không phát sinh khoản chi', () => {
    const r = brokerQuote({ subtotal: 100_000_000, costTotal: 60_000_000, isRenewal: false, hasBroker: false }, seg.THI_CONG, s)
    expect(r.fee).toBe(0)
    expect(r.contributionMargin).toBe(28)
  })

  it('mức đầy đủ làm dưới sàn thì giảm tương ứng, không thấp hơn 2% (Điều 5.3)', () => {
    // Biên gộp 30%: trần LNĐG = 30 - 12 - 15 = 3% -> mức chi 3%
    const r = brokerQuote({ subtotal: 100_000_000, costTotal: 70_000_000, isRenewal: false, hasBroker: true }, seg.THI_CONG, s)
    expect(r.rate).toBe(3)
    expect(r.reduced).toBe(true)
    expect(r.contributionMargin).toBe(15)
    // Biên gộp 28%: trần 1% < 2% -> giữ 2%, vẫn dưới sàn (trình Giám đốc)
    const low = brokerQuote({ subtotal: 100_000_000, costTotal: 72_000_000, isRenewal: false, hasBroker: true }, seg.THI_CONG, s)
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
    const ct = { id: 'ct', role: 'PGD_KY_THUAT' as const, isChairman: true }
    const ngoai = { kind: 'BEN_NGOAI' as const, userId: null, userRole: null, userIsChairman: false }
    const pgdkd = { kind: 'NOI_BO' as const, userId: 'pgd', userRole: 'PGD_KINH_DOANH' as const, userIsChairman: false }
    const chuTich = { kind: 'NOI_BO' as const, userId: 'ct', userRole: 'PGD_KY_THUAT' as const, userIsChairman: true }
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
    expect(formatQuoteNumber(7, 2026)).toBe('007/2026/BG-LMT')
    expect(formatContractNumber('MUA_BAN', 12, 2026, 'KH-0003')).toBe('012/2026/HĐMB/LMT-KH0003')
    expect(formatProjectCode(1, 2026)).toBe('CT-2026-001')
  })
})
