import { describe, expect, it } from 'vitest'
import { matchImportRows, normalizeUnit, parseQuantitySheet, type SheetCell } from '@/lib/rules/estimate-import'
import { buildXlsx } from '@/lib/xlsx'
import { readXlsxFirstSheet, rowsFromPastedText } from '@/lib/xlsx-read'

describe('đọc tệp Excel', () => {
  it('đọc lại đúng tệp do phần mềm ghi (chữ có dấu, số thập phân)', () => {
    const buf = buildXlsx([
      {
        name: 'KL',
        rows: [
          { kind: 'header', cells: ['Hạng mục', 'Mã hiệu', 'Nội dung', 'ĐVT', 'Khối lượng'] },
          { cells: ['Tuyến N1', 'AB.25123', 'Đào móng & <rãnh>', '100m3', 1.2345] },
        ],
      },
    ])
    const rows = readXlsxFirstSheet(buf)
    expect(rows[0]).toEqual(['Hạng mục', 'Mã hiệu', 'Nội dung', 'ĐVT', 'Khối lượng'])
    expect(rows[1]).toEqual(['Tuyến N1', 'AB.25123', 'Đào móng & <rãnh>', '100m3', 1.2345])
  })

  it('tệp không phải zip thì báo lỗi', () => {
    expect(() => readXlsxFirstSheet(Buffer.from('khong phai excel'))).toThrow()
  })

  it('bảng dán từ Excel tách bằng Tab', () => {
    expect(rowsFromPastedText('Mã hiệu\tKhối lượng\nAB.1\t2,5')).toEqual([
      ['Mã hiệu', 'Khối lượng'],
      ['AB.1', '2,5'],
    ])
  })
})

describe('đọc khối lượng', () => {
  const sheet: SheetCell[][] = [
    ['BẢNG KHỐI LƯỢNG'],
    [],
    ['STT', 'Mã hiệu', 'Nội dung công việc', 'Đơn vị', 'Khối lượng', 'Diễn giải'],
    [1, 2, 3, 4, 5, 6],
    ['I', null, 'TUYẾN N1', null, null, null],
    [1, 'AB.25123', 'Đào móng', '100m3', 1.23456, '10 x 12,3'],
    [2, 'BG', 'Cây chà là', 'cây', 24, null],
    ['II', null, 'TUYẾN D2', null, null, null],
    [3, 'AF.11213', 'Bê tông lót', 'm3', '3,5', null],
  ]

  it('nhận tiêu đề cột, bỏ dòng đánh số cột, lấy dòng nhóm làm hạng mục, làm tròn 4 chữ số', () => {
    const r = parseQuantitySheet(sheet)
    expect(r.errors).toEqual([])
    expect(r.rows).toEqual([
      { row: 6, section: 'TUYẾN N1', code: 'AB.25123', name: 'Đào móng', unit: '100m3', quantity: 1.2346, note: '10 x 12,3' },
      { row: 7, section: 'TUYẾN N1', code: 'BG', name: 'Cây chà là', unit: 'cây', quantity: 24, note: null },
      { row: 9, section: 'TUYẾN D2', code: 'AF.11213', name: 'Bê tông lót', unit: 'm3', quantity: 3.5, note: null },
    ])
  })

  it('báo lỗi khối lượng trống, âm, "1.234" không rõ dấu thập phân', () => {
    const r = parseQuantitySheet([['Mã hiệu', 'Khối lượng'], ['A', null], ['B', -1], ['C', '1.234'], ['D', 'abc']])
    expect(r.rows).toEqual([])
    expect(r.errors).toHaveLength(4)
    expect(r.errors[2]).toContain('không rõ dấu thập phân')
  })

  it('không có tiêu đề thì báo lỗi', () => {
    expect(parseQuantitySheet([['a', 'b']]).errors[0]).toContain('Mã hiệu')
  })

  it('có cột hạng mục thì dùng cột đó', () => {
    const r = parseQuantitySheet([['Hạng mục', 'Mã hiệu', 'Khối lượng'], ['N1', 'X', 1], [null, 'Y', 2], ['D2', 'Z', 3]])
    expect(r.rows.map((x) => x.section)).toEqual(['N1', 'N1', 'D2'])
  })
})

describe('ghép mã với định mức, báo giá đã duyệt', () => {
  const norms = [
    { id: 'n1', code: 'AB.25123', unit: '100m3', setCode: 'TT38-2026-PL2' },
    { id: 'n2', code: 'AF.11213', unit: 'm3', setCode: 'TT38-2026-PL2' },
    { id: 'n3', code: 'AF.11213', unit: 'm3', setCode: 'KHAC' },
  ]
  const items = [
    { id: 'i1', code: 'CX-CHALA', name: 'Cây chà là', unit: 'cây', supplier: 'NCC A' },
    { id: 'i2', code: 'CO-LAGUNG', name: 'Cỏ lá gừng', unit: 'm2', supplier: 'NCC A' },
  ]
  const row = (code: string, extra: Partial<{ name: string; unit: string }> = {}) => ({ row: 5, section: null, code, name: extra.name ?? null, unit: extra.unit ?? null, quantity: 1, note: null })

  it('mã định mức, mã tài nguyên báo giá, mã BG theo tên', () => {
    const r = matchImportRows([row('ab.25123', { unit: '100 m³' }), row('CX-CHALA'), row('BG', { name: 'cây chà  là' })], norms, items)
    expect(r.errors).toEqual([])
    expect(r.matched.map((m) => (m.kind === 'DINH_MUC' ? m.normId : m.itemId))).toEqual(['n1', 'i1', 'i1'])
  })

  it('báo lỗi mã trùng nhiều bộ, đơn vị khác, mã chưa có', () => {
    const r = matchImportRows([row('AF.11213'), row('AB.25123', { unit: 'm3' }), row('ZZ.1'), row('BG')], norms, items)
    expect(r.matched).toEqual([])
    expect(r.errors).toHaveLength(4)
    expect(r.errors[1]).toContain('khác đơn vị định mức')
  })

  it('so đơn vị bỏ khoảng trắng, chuẩn m3', () => {
    expect(normalizeUnit('100 m³')).toBe(normalizeUnit('100m3'))
    expect(normalizeUnit('m2')).not.toBe(normalizeUnit('m3'))
    // Dốc Đá Trắng: định mức SB.82220 ghi "1m2", bảng khối lượng ghi "m2"
    expect(normalizeUnit('1m2')).toBe(normalizeUnit('m2'))
    expect(normalizeUnit('1 m²')).toBe(normalizeUnit('m2'))
    expect(normalizeUnit('100m3')).not.toBe(normalizeUnit('m3'))
    expect(normalizeUnit('10m')).not.toBe(normalizeUnit('m'))
  })
})
