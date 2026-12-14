import { describe, expect, it } from 'vitest'
import { inflateRawSync } from 'node:zlib'
import { parseDateOnly } from '@/lib/rules/dates'
import { defaultPeriod, isoWeek, monthPeriod, parsePeriod, shiftPeriod, weekPeriod, weekStart } from '@/lib/rules/report-period'
import { buildXlsx, safeSheetName } from '@/lib/xlsx'
import { reportToSheets, type ReportData } from '@/lib/report-format'

const d = (s: string) => parseDateOnly(s)!

/** Đọc các tệp trong gói zip (đủ cho kiểm thử: không có data descriptor, không zip64) */
function unzip(buf: Buffer): Record<string, string> {
  const out: Record<string, string> = {}
  let p = 0
  while (buf.readUInt32LE(p) === 0x04034b50) {
    const method = buf.readUInt16LE(p + 8)
    const size = buf.readUInt32LE(p + 18)
    const nameLen = buf.readUInt16LE(p + 26)
    const extra = buf.readUInt16LE(p + 28)
    const name = buf.subarray(p + 30, p + 30 + nameLen).toString('utf8')
    const data = buf.subarray(p + 30 + nameLen + extra, p + 30 + nameLen + extra + size)
    out[name] = (method === 8 ? inflateRawSync(data) : data).toString('utf8')
    p += 30 + nameLen + extra + size
  }
  return out
}

describe('Kỳ báo cáo (01.1: giao ban thứ Hai; báo cáo tháng trước ngày 03 tháng sau)', () => {
  it('tuần bắt đầu thứ Hai, hạn là buổi giao ban thứ Hai tuần sau', () => {
    // 13/12/2026 là Chủ nhật
    expect(weekStart(d('2026-12-13'))).toEqual(d('2026-12-07'))
    expect(weekStart(d('2026-12-07'))).toEqual(d('2026-12-07'))
    const p = weekPeriod(d('2026-12-10'))
    expect(p.start).toEqual(d('2026-12-07'))
    expect(p.end).toEqual(d('2026-12-13'))
    expect(p.deadline).toEqual(d('2026-12-14'))
    expect(p.key).toBe('2026-12-07')
    expect(p.label).toBe('Tuần 50/2026 (07/12/2026 - 13/12/2026)')
  })

  it('số tuần ISO ở ranh giới năm', () => {
    expect(isoWeek(d('2026-12-31'))).toEqual({ week: 53, year: 2026 })
    expect(isoWeek(d('2027-01-03'))).toEqual({ week: 53, year: 2026 })
    expect(isoWeek(d('2027-01-04'))).toEqual({ week: 1, year: 2027 })
  })

  it('tháng: từ ngày 01 đến ngày cuối tháng, hạn ngày 03 tháng sau', () => {
    const p = monthPeriod(d('2027-02-15'))
    expect(p.start).toEqual(d('2027-02-01'))
    expect(p.end).toEqual(d('2027-02-28'))
    expect(p.deadline).toEqual(d('2027-03-03'))
    expect(monthPeriod(d('2026-12-05')).deadline).toEqual(d('2027-01-03'))
  })

  it('kỳ mặc định là kỳ vừa kết thúc; mã kỳ sai dùng kỳ mặc định', () => {
    const today = d('2026-12-13')
    expect(defaultPeriod('tuan', today).start).toEqual(d('2026-11-30'))
    expect(defaultPeriod('thang', today).key).toBe('2026-11')
    expect(parsePeriod('thang', '2027-13', today).key).toBe('2026-11')
    expect(parsePeriod('thang', '2027-01', today).label).toBe('Tháng 01/2027')
    expect(parsePeriod('tuan', '2026-12-09', today).key).toBe('2026-12-07')
    expect(shiftPeriod(monthPeriod(d('2026-12-01')), 1).key).toBe('2027-01')
    expect(shiftPeriod(weekPeriod(d('2026-12-07')), -1).key).toBe('2026-11-30')
  })
})

describe('Xuất Excel', () => {
  it('tên trang tính hợp lệ', () => {
    expect(safeSheetName('Công nợ [tháng] 12/2026: chi tiết dài hơn ba mươi mốt ký tự')).toHaveLength(31)
    expect(safeSheetName('a/b')).toBe('a b')
  })

  it('gói xlsx có đủ phần, giữ số tiền dạng số và chữ tiếng Việt', () => {
    const report: ReportData = {
      period: monthPeriod(d('2026-12-01')),
      companyName: 'Công ty TNHH VERDORA',
      scope: 'Toàn công ty',
      generatedAt: '08:00 02/01/2027',
      generatedBy: 'Giám đốc',
      sheets: [
        {
          name: 'Doanh so',
          title: 'Doanh số',
          blocks: [
            {
              title: 'Danh sách hợp đồng ký',
              columns: [
                { header: 'Số hợp đồng', style: 'text', width: 20 },
                { header: 'Giá trị chưa VAT', style: 'money', width: 18 },
              ],
              rows: [['01/2026/HĐTC-VDR', 80_000_000]],
              total: ['Cộng', 80_000_000],
            },
            { title: 'Theo nhân viên', columns: [{ header: 'Nhân viên', style: 'text', width: 20 }], rows: [], empty: 'Không có hợp đồng ký trong kỳ.' },
          ],
        },
      ],
    }
    const files = unzip(buildXlsx(reportToSheets(report), { title: 'Báo cáo' }))
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining(['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']),
    )
    expect(files['xl/workbook.xml']).toContain('<sheet name="Doanh so"')
    const sheet = files['xl/worksheets/sheet1.xml']
    expect(sheet).toContain('BÁO CÁO KẾT QUẢ KINH DOANH THÁNG: DOANH SỐ')
    expect(sheet).toContain('Hạn báo cáo: 03/01/2027')
    expect(sheet).toMatch(/<c r="B\d+" s="4"><v>80000000<\/v><\/c>/)
    expect(sheet).toMatch(/<c r="B\d+" s="8"><v>80000000<\/v><\/c>/)
    expect(sheet).toContain('Không có hợp đồng ký trong kỳ.')
    expect(sheet).toContain('01/2026/HĐTC-VDR')
  })
})
