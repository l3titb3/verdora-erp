import { escapeXml, zip, type ZipEntry } from './ooxml'

/**
 * Ghi tệp Word (.docx) tối giản, không cần thư viện ngoài, theo chuẩn trình bày VERDORA (Ken chốt 11-12/12/2026):
 * khổ A4, lề trên 20, dưới 20, trái 30, phải 15 mm (NĐ 30/2020/NĐ-CP), đầu trang, chân trang cách mép 8 mm;
 * thân văn bản Times New Roman 13; đầu trang: logo, tên công ty 11pt đậm xanh 2E5E3A, dòng thông tin 9pt, vạch xanh dưới;
 * chân trang 8pt: vạch mảnh xanh, trái "mã | tên văn bản", phải "Trang x/y".
 */

export type DocxRun = { text: string; bold?: boolean; italic?: boolean; size?: number; color?: string; underline?: boolean }
export type DocxAlign = 'left' | 'center' | 'right' | 'both'
export type DocxPara = {
  kind: 'p'
  runs: DocxRun[] | string
  align?: DocxAlign
  bold?: boolean
  italic?: boolean
  size?: number
  /** Khoảng cách sau đoạn, pt */
  after?: number
  before?: number
  indentFirst?: boolean
  keepNext?: boolean
  pageBreakBefore?: boolean
}
export type DocxCell = {
  text?: string | DocxRun[]
  paras?: DocxPara[]
  align?: DocxAlign
  bold?: boolean
  italic?: boolean
  size?: number
  colSpan?: number
  vMerge?: 'restart' | 'continue'
  shade?: string
}
export type DocxRow = { cells: DocxCell[]; header?: boolean; bold?: boolean; cantSplit?: boolean }
export type DocxTable = { kind: 'table'; widths: number[]; rows: DocxRow[]; size?: number; borders?: boolean }
export type DocxBlock = DocxPara | DocxTable
export type DocxSection = { orientation: 'portrait' | 'landscape'; blocks: DocxBlock[] }
export type DocxLogo = { data: Buffer; widthPx: number; heightPx: number; heightMm: number }
export type DocxLetterhead = { companyName: string; lines: string[]; slogan?: string | null; logo?: DocxLogo }
export type DocxOptions = { sections: DocxSection[]; letterhead: DocxLetterhead; footer: { code: string; title: string }; title?: string; creator?: string }

const GREEN = '2E5E3A'
const GREY = '555555'
/** Khổ A4 (twip) và lề theo chuẩn: 1 mm = 56,7 twip */
const A4_SHORT = 11906
const A4_LONG = 16838
const MARGIN = { top: 1134, bottom: 1134, left: 1701, right: 850, header: 454, footer: 454 }
export const TEXT_WIDTH = { portrait: A4_SHORT - MARGIN.left - MARGIN.right, landscape: A4_LONG - MARGIN.left - MARGIN.right }

const halfPt = (pt: number) => Math.round(pt * 2)

function runXml(r: DocxRun, base: { bold?: boolean; italic?: boolean; size?: number } = {}): string {
  const bold = r.bold ?? base.bold
  const italic = r.italic ?? base.italic
  const size = r.size ?? base.size
  const props = [
    bold ? '<w:b/>' : '',
    italic ? '<w:i/>' : '',
    r.underline ? '<w:u w:val="single"/>' : '',
    r.color ? `<w:color w:val="${r.color}"/>` : '',
    size ? `<w:sz w:val="${halfPt(size)}"/><w:szCs w:val="${halfPt(size)}"/>` : '',
  ].join('')
  // Xuống dòng trong một ô: tách theo \n
  const parts = r.text.split('\n')
  const body = parts.map((t, i) => `${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${escapeXml(t)}</w:t>`).join('')
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${body}</w:r>`
}

function paraXml(p: DocxPara, inherit: { size?: number; bold?: boolean; italic?: boolean; align?: DocxAlign } = {}): string {
  const runs = typeof p.runs === 'string' ? [{ text: p.runs }] : p.runs
  const align = p.align ?? inherit.align
  const ppr = [
    p.keepNext ? '<w:keepNext/>' : '',
    p.pageBreakBefore ? '<w:pageBreakBefore/>' : '',
    `<w:spacing w:before="${Math.round((p.before ?? 0) * 20)}" w:after="${Math.round((p.after ?? 0) * 20)}"/>`,
    p.indentFirst ? '<w:ind w:firstLine="567"/>' : '',
    align ? `<w:jc w:val="${align}"/>` : '',
  ].join('')
  const base = { bold: p.bold ?? inherit.bold, italic: p.italic ?? inherit.italic, size: p.size ?? inherit.size }
  return `<w:p><w:pPr>${ppr}</w:pPr>${runs.map((r) => runXml(r, base)).join('')}</w:p>`
}

function tableXml(t: DocxTable): string {
  const borders = t.borders === false ? 'none' : 'single'
  const b = (side: string) => `<w:${side} w:val="${borders}" w:sz="4" w:space="0" w:color="000000"/>`
  const total = t.widths.reduce((s, w) => s + w, 0)
  const grid = t.widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')
  let rowsXml = ''
  for (const row of t.rows) {
    let col = 0
    const cells = row.cells
      .map((c) => {
        const span = c.colSpan ?? 1
        const w = t.widths.slice(col, col + span).reduce((s, x) => s + x, 0)
        col += span
        const tcPr = [
          `<w:tcW w:w="${w}" w:type="dxa"/>`,
          span > 1 ? `<w:gridSpan w:val="${span}"/>` : '',
          c.vMerge ? `<w:vMerge w:val="${c.vMerge}"/>` : '',
          c.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${c.shade}"/>` : '',
          '<w:vAlign w:val="center"/>',
        ].join('')
        const inherit = { size: c.size ?? t.size, bold: c.bold ?? row.bold, italic: c.italic, align: c.align }
        const paras = c.paras?.length ? c.paras : [{ kind: 'p' as const, runs: typeof c.text === 'string' ? [{ text: c.text }] : (c.text ?? []) }]
        return `<w:tc><w:tcPr>${tcPr}</w:tcPr>${paras.map((p) => paraXml(p, inherit)).join('')}</w:tc>`
      })
      .join('')
    const trPr = [row.header ? '<w:tblHeader/>' : '', row.cantSplit !== false ? '<w:cantSplit/>' : ''].join('')
    rowsXml += `<w:tr>${trPr ? `<w:trPr>${trPr}</w:trPr>` : ''}${cells}</w:tr>`
  }
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/><w:tblLayout w:type="fixed"/>` +
    `<w:tblBorders>${b('top')}${b('left')}${b('bottom')}${b('right')}${b('insideH')}${b('insideV')}</w:tblBorders>` +
    '<w:tblCellMar><w:left w:w="57" w:type="dxa"/><w:right w:w="57" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
    `<w:tblGrid>${grid}</w:tblGrid>${rowsXml}</w:tbl>`
  )
}

function blockXml(b: DocxBlock): string {
  // Sau bảng cần một đoạn để Word không gộp hai bảng liền nhau
  return b.kind === 'p' ? paraXml(b) : `${tableXml(b)}<w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>`
}

function sectPr(orientation: 'portrait' | 'landscape'): string {
  const land = orientation === 'landscape'
  const h = land ? 2 : 1
  return (
    '<w:sectPr>' +
    `<w:headerReference w:type="default" r:id="rIdHeader${h}"/><w:footerReference w:type="default" r:id="rIdFooter${h}"/>` +
    `<w:pgSz w:w="${land ? A4_LONG : A4_SHORT}" w:h="${land ? A4_SHORT : A4_LONG}"${land ? ' w:orient="landscape"' : ''}/>` +
    `<w:pgMar w:top="${MARGIN.top}" w:right="${MARGIN.right}" w:bottom="${MARGIN.bottom}" w:left="${MARGIN.left}" w:header="${MARGIN.header}" w:footer="${MARGIN.footer}" w:gutter="0"/>` +
    '</w:sectPr>'
  )
}

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"'

function documentXml(sections: DocxSection[]): string {
  let body = ''
  sections.forEach((s, i) => {
    const blocks = s.blocks.map(blockXml).join('')
    const last = i === sections.length - 1
    // Section không phải cuối: sectPr nằm trong pPr của đoạn cuối section
    body += last ? `${blocks}${sectPr(s.orientation)}` : `${blocks}<w:p><w:pPr>${sectPr(s.orientation)}</w:pPr></w:p>`
  })
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}</w:body></w:document>`
}

function logoXml(logo: DocxLogo): string {
  const cy = Math.round(logo.heightMm * 36000)
  const cx = Math.round((cy * logo.widthPx) / logo.heightPx)
  return (
    '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">' +
    `<wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="1" name="Logo"/>` +
    '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>' +
    '<pic:nvPicPr><pic:cNvPr id="1" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr>' +
    '<pic:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'
  )
}

/** Đầu trang 3 cột: logo | khối thông tin căn giữa | cột trống cân đối (1247 | phần còn lại | 1247 dxa) */
function headerXml(l: DocxLetterhead, width: number): string {
  const side = 1247
  const mid = width - side * 2
  const p = (runs: DocxRun[], after = 0) => paraXml({ kind: 'p', runs, align: 'center', after })
  const info = [
    p([{ text: l.companyName.toUpperCase(), bold: true, size: 11, color: GREEN }]),
    ...l.lines.map((t) => p([{ text: t, size: 9 }])),
    ...(l.slogan ? [p([{ text: l.slogan, size: 9, italic: true }])] : []),
  ].join('')
  const cell = (w: number, content: string, align = 'center') => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${content || `<w:p><w:pPr><w:jc w:val="${align}"/></w:pPr></w:p>`}</w:tc>`
  const logo = l.logo ? `<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${logoXml(l.logo)}</w:p>` : ''
  const table =
    `<w:tbl><w:tblPr><w:tblW w:w="${width}" w:type="dxa"/><w:tblLayout w:type="fixed"/>` +
    `<w:tblBorders><w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:bottom w:val="single" w:sz="12" w:space="0" w:color="${GREEN}"/><w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/></w:tblBorders>` +
    '<w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
    `<w:tblGrid><w:gridCol w:w="${side}"/><w:gridCol w:w="${mid}"/><w:gridCol w:w="${side}"/></w:tblGrid>` +
    `<w:tr>${cell(side, logo)}${cell(mid, info)}${cell(side, '')}</w:tr></w:tbl>`
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}>${table}<w:p><w:pPr><w:spacing w:after="0"/><w:rPr><w:sz w:val="8"/></w:rPr></w:pPr></w:p></w:hdr>`
}

function footerXml(f: { code: string; title: string }, width: number): string {
  const rpr = (extra: string) => `<w:rPr>${extra}<w:sz w:val="16"/><w:szCs w:val="16"/></w:rPr>`
  const t = (text: string, extra = '') => `<w:r>${rpr(extra)}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`
  const field = (instr: string) => `<w:fldSimple w:instr="${instr}"><w:r>${rpr(`<w:b/><w:color w:val="${GREY}"/>`)}<w:t>1</w:t></w:r></w:fldSimple>`
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}><w:p><w:pPr>` +
    `<w:pBdr><w:top w:val="single" w:sz="4" w:space="1" w:color="${GREEN}"/></w:pBdr>` +
    `<w:tabs><w:tab w:val="right" w:pos="${width}"/></w:tabs><w:spacing w:after="0"/></w:pPr>` +
    t(f.code, `<w:b/><w:color w:val="${GREEN}"/>`) +
    t(' | ') +
    t(f.title, `<w:i/><w:color w:val="808080"/>`) +
    `<w:r>${rpr('')}<w:tab/></w:r>` +
    t('Trang ', `<w:b/><w:color w:val="${GREY}"/>`) +
    field(' PAGE ') +
    t('/', `<w:b/><w:color w:val="${GREY}"/>`) +
    field(' NUMPAGES ') +
    '</w:p></w:ftr>'
  )
}

const STYLES_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
  '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/>' +
  '<w:sz w:val="26"/><w:szCs w:val="26"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault>' +
  '<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
  '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
  '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
  '</w:styles>'

export function buildDocx(o: DocxOptions): Buffer {
  const hasLogo = !!o.letterhead.logo
  const headerRels = hasLogo
    ? '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/></Relationships>'
    : null
  const files: ZipEntry[] = [
    {
      name: '[Content_Types].xml',
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
          '<Default Extension="png" ContentType="image/png"/>' +
          '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
          '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
          [1, 2].map((i) => `<Override PartName="/word/header${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>`).join('') +
          [1, 2].map((i) => `<Override PartName="/word/footer${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>`).join('') +
          '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
      ),
    },
    {
      name: '_rels/.rels',
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
          '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>',
      ),
    },
    {
      name: 'docProps/core.xml',
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">' +
          `<dc:title>${escapeXml(o.title ?? '')}</dc:title><dc:creator>${escapeXml(o.creator ?? '')}</dc:creator></cp:coreProperties>`,
      ),
    },
    {
      name: 'word/_rels/document.xml.rels',
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
          [1, 2].map((i) => `<Relationship Id="rIdHeader${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header${i}.xml"/>`).join('') +
          [1, 2].map((i) => `<Relationship Id="rIdFooter${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer${i}.xml"/>`).join('') +
          '</Relationships>',
      ),
    },
    { name: 'word/styles.xml', data: Buffer.from(STYLES_XML) },
    { name: 'word/document.xml', data: Buffer.from(documentXml(o.sections)) },
    { name: 'word/header1.xml', data: Buffer.from(headerXml(o.letterhead, TEXT_WIDTH.portrait)) },
    { name: 'word/header2.xml', data: Buffer.from(headerXml(o.letterhead, TEXT_WIDTH.landscape)) },
    { name: 'word/footer1.xml', data: Buffer.from(footerXml(o.footer, TEXT_WIDTH.portrait)) },
    { name: 'word/footer2.xml', data: Buffer.from(footerXml(o.footer, TEXT_WIDTH.landscape)) },
  ]
  if (headerRels && o.letterhead.logo) {
    files.push({ name: 'word/_rels/header1.xml.rels', data: Buffer.from(headerRels) }, { name: 'word/_rels/header2.xml.rels', data: Buffer.from(headerRels) }, { name: 'word/media/logo.png', data: o.letterhead.logo.data })
  }
  return zip(files)
}

/** Kích thước ảnh PNG (điểm ảnh) đọc từ khối IHDR */
export function pngSize(buf: Buffer): { widthPx: number; heightPx: number } | null {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return null
  return { widthPx: buf.readUInt32BE(16), heightPx: buf.readUInt32BE(20) }
}

/** Đoạn văn nhanh */
export const para = (runs: DocxRun[] | string, opts: Omit<DocxPara, 'kind' | 'runs'> = {}): DocxPara => ({ kind: 'p', runs, ...opts })

/** Ô chữ ký 2 cột, không viền */
export function signatureTable(width: number, left: { title: string; note?: string; name?: string } | null, right: { title: string; note?: string; name?: string }): DocxTable {
  const cell = (s: { title: string; note?: string; name?: string } | null): DocxCell =>
    s
      ? {
          align: 'center',
          paras: [
            para([{ text: s.title, bold: true }], { align: 'center' }),
            para([{ text: s.note ?? '(Ký, ghi rõ họ tên)', italic: true }], { align: 'center', after: 60 }),
            para([{ text: s.name ?? '', bold: true }], { align: 'center' }),
          ],
        }
      : { text: '' }
  const half = Math.floor(width / 2)
  return { kind: 'table', borders: false, widths: [half, width - half], rows: [{ cells: [cell(left), cell(right)] }] }
}
