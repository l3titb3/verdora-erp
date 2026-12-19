import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildDocx, para, pngSize, signatureTable, TEXT_WIDTH } from '@/lib/docx'
import { unzip } from '@/lib/ooxml'

describe('tệp Word', () => {
  const logo = readFileSync('public/logo-verdora.png')
  const file = buildDocx({
    sections: [
      { orientation: 'portrait', blocks: [para([{ text: 'BẢNG TỔNG HỢP & <kiểm tra>', bold: true }], { align: 'center' }), signatureTable(TEXT_WIDTH.portrait, { title: 'NGƯỜI LẬP' }, { title: 'GIÁM ĐỐC' })] },
      { orientation: 'landscape', blocks: [{ kind: 'table', widths: [1000, 2000], rows: [{ header: true, cells: [{ text: 'A' }, { text: 'B' }] }, { cells: [{ text: 'Cộng', colSpan: 2 }] }] }] },
    ],
    letterhead: { companyName: 'Công ty TNHH Thử', lines: ['MST: 0000'], logo: { data: logo, ...pngSize(logo)!, heightMm: 19 } },
    footer: { code: 'DT-VDR-2026-001', title: 'Dự toán' },
  })
  const parts = unzip(file)

  it('đủ các phần, có logo, 2 khổ giấy', () => {
    for (const n of ['[Content_Types].xml', 'word/document.xml', 'word/styles.xml', 'word/header1.xml', 'word/header2.xml', 'word/footer1.xml', 'word/footer2.xml', 'word/media/logo.png']) expect(parts.has(n)).toBe(true)
    const doc = parts.get('word/document.xml')!.toString('utf8')
    expect(doc).toContain('BẢNG TỔNG HỢP &amp; &lt;kiểm tra&gt;')
    expect(doc).toContain('w:orient="landscape"')
    expect(doc).toContain('w:left="1701"')
    expect(parts.get('word/footer1.xml')!.toString('utf8')).toContain('NUMPAGES')
  })

  it('đọc kích thước PNG', () => {
    expect(pngSize(logo)).toEqual({ widthPx: 277, heightPx: 360 })
  })
})
