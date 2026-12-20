import { notFound } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { estimateScope } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { estimateNumberLabel, loadEstimate, summarizeEstimate } from '@/lib/queries/estimate'
import { KIND_LABEL } from '@/lib/rules/estimate'
import { formatPercent, formatVnd, vndInWords } from '@/lib/rules/money'
import { buildDocx, para, signatureTable, TEXT_WIDTH, type DocxBlock, type DocxRow, type DocxTable } from '@/lib/docx'
import { companyLetterhead, docxResponse } from '@/lib/docx-company'
import { transportFormula } from '@/lib/rules/transport'
import { groupByItem, itemSummaries } from '@/lib/rules/estimate-pricing'

const q4 = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 4 })
const pad = (n: number) => String(n).padStart(2, '0')

/**
 * Tải dự toán dạng Word theo chuẩn trình bày công ty (giai đoạn 2): cùng nội dung bản in
 * (Bảng tổng hợp theo Bảng 3.8 Phụ lục III TT 36/2026/TT-BXD, bảng chi tiết, bảng tổng hợp vật tư); bảng chi tiết khổ ngang.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return new Response('Chưa đăng nhập', { status: 401 })
  if (user.mustChangePassword) return new Response('Cần đổi mật khẩu trước', { status: 403 })
  const { id } = await params
  const visible = await prisma.estimate.findFirst({ where: { AND: [{ id }, estimateScope(user)] }, select: { id: true } })
  if (!visible) notFound()
  const [e, company] = await Promise.all([loadEstimate(id), getCompany()])
  const { totals, lines, materials, usesTestTable, referenceSets } = summarizeEstimate(e, company.estimatePriceStaleMonths)
  const label = estimateNumberLabel(e)
  const approved = e.status === 'DA_DUYET'
  const d = e.estimateDate
  const W = TEXT_WIDTH.portrait
  const WL = TEXT_WIDTH.landscape
  const red = 'C00000'

  const banners: DocxBlock[] = [
    ...(!approved ? [para([{ text: 'BẢN NHÁP - DỰ TOÁN CHƯA ĐƯỢC GIÁM ĐỐC DUYỆT', bold: true, color: red }], { align: 'center', after: 6 })] : []),
    ...(usesTestTable ? [para([{ text: 'DÙNG BẢNG GIÁ THỬ NGHIỆM - CHỈ ĐỂ KIỂM TRA PHẦN MỀM, KHÔNG GỬI KHÁCH HÀNG', bold: true, color: red }], { align: 'center', after: 6 })] : []),
  ]
  const leftW = Math.round(W * 0.42)
  const nationalHeader: DocxTable = {
    kind: 'table',
    borders: false,
    widths: [leftW, W - leftW],
    rows: [
      {
        cells: [
          { align: 'center', paras: [para([{ text: company.name.toUpperCase(), bold: true, size: 12 }], { align: 'center' }), para(`Số: ${label}`, { align: 'center', before: 4, size: 12 })] },
          {
            align: 'center',
            paras: [
              para([{ text: 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', bold: true, size: 12 }], { align: 'center' }),
              para([{ text: 'Độc lập - Tự do - Hạnh phúc', bold: true }], { align: 'center' }),
              para([{ text: `Khánh Hòa, ngày ${pad(d.getUTCDate())} tháng ${pad(d.getUTCMonth() + 1)} năm ${d.getUTCFullYear()}`, italic: true }], { align: 'center', before: 6 }),
            ],
          },
        ],
      },
    ],
  }
  const base = e.overheadBase === 'NC' ? 'NC' : 'T'
  const sumRows: Array<[string, string, string, number, boolean?]> = [
    ['1', 'Chi phí vật liệu', 'VL', totals.vl],
    ['2', 'Chi phí nhân công', 'NC', totals.nc],
    ['3', 'Chi phí máy thi công', 'M', totals.m],
    ['', 'Chi phí trực tiếp', 'T = VL + NC + M', totals.direct, true],
    ['4', 'Chi phí chung', `C = ${base} x ${formatPercent(e.overheadRate, 2)}`, totals.overhead],
    ['5', 'Chi phí một số công việc không xác định được khối lượng từ thiết kế', `TT = T x ${formatPercent(e.undefinedRate, 2)}`, totals.undefinedWork],
    ['', 'Chi phí gián tiếp', 'GT = C + TT', totals.indirect, true],
    ['6', 'Thu nhập chịu thuế tính trước', `TL = (T + GT) x ${formatPercent(e.profitRate, 2)}`, totals.profit],
    ['', 'Chi phí xây dựng trước thuế', 'GXDTT = T + GT + TL', totals.beforeVat, true],
    ['7', 'Thuế giá trị gia tăng', `GTGT = GXDTT x ${formatPercent(e.vatRate, 0)}`, totals.vat],
    ['', 'Chi phí xây dựng sau thuế', 'GXD = GXDTT + GTGT', totals.afterVat, true],
    ['8', 'Chi phí nhà tạm để ở và điều hành thi công', `LT = GXDTT x ${formatPercent(e.campRate, 2)} x (1 + GTGT)`, totals.camp],
  ]
  const sumWidths = [600, 4100, 2655, W - 600 - 4100 - 2655]
  const summary: DocxTable = {
    kind: 'table',
    size: 12,
    widths: sumWidths,
    rows: [
      { header: true, bold: true, cells: ['STT', 'Khoản mục chi phí', 'Cách tính', 'Giá trị (đồng)'].map((t) => ({ text: t, align: 'center' as const, shade: 'E3EFE5' })) },
      ...sumRows.map(([n, name, how, v, bold]) => ({ bold, cells: [{ text: n, align: 'center' as const }, { text: name }, { text: how, size: 11 }, { text: formatVnd(v), align: 'right' as const }] })),
      { bold: true, cells: [{ text: '' }, { text: 'TỔNG CỘNG (GXD + LT)', colSpan: 2 }, { text: formatVnd(totals.total), align: 'right' }] },
    ],
  }
  // Tổng hợp theo hạng mục khi dự toán có từ 2 hạng mục (mỗi hạng mục tính riêng theo cùng tỷ lệ)
  const rates = { overheadBase: e.overheadBase === 'NC' ? 'NC' : 'T', overheadRate: e.overheadRate, undefinedRate: e.undefinedRate, profitRate: e.profitRate, campRate: e.campRate, vatRate: e.vatRate } as const
  const itemRows = e.items.length >= 2 ? itemSummaries(e.items, lines, rates) : []
  const itemBlocks: DocxBlock[] = itemRows.length
    ? [
        para([{ text: 'TỔNG HỢP THEO HẠNG MỤC', bold: true }], { before: 6, after: 3, keepNext: true }),
        {
          kind: 'table',
          size: 11,
          widths: [600, W - 600 - 3 * 1800, 1800, 1800, 1800],
          rows: [
            { header: true, bold: true, cells: ['STT', 'Hạng mục', 'Trực tiếp T', 'Trước thuế GXDTT', 'Tổng cộng (GXD + LT)'].map((x) => ({ text: x, align: 'center' as const, shade: 'E3EFE5' })) },
            ...itemRows.map((g, i) => ({ cells: [{ text: String(i + 1), align: 'center' as const }, { text: g.name }, ...[g.totals.direct, g.totals.beforeVat, g.totals.total].map((v) => ({ text: formatVnd(v), align: 'right' as const }))] })),
            { bold: true, cells: [{ text: '' }, { text: 'Cả công trình' }, ...[totals.direct, totals.beforeVat, totals.total].map((v) => ({ text: formatVnd(v), align: 'right' as const }))] },
          ],
        },
        para('Cộng các hạng mục có thể lệch vài đồng so với dòng "Cả công trình" do làm tròn đến đồng từng khoản.', { size: 11, after: 6 }),
      ]
    : []
  const normSets = [...new Set(e.lines.map((l) => l.norm?.normSet.code).filter(Boolean))].join(', ') || '-'
  const basis =
    `Căn cứ: Thông tư 36/2026/TT-BXD (phương pháp, tỷ lệ chi phí); định mức ${normSets};` +
    (e.laborTable ? ` nhân công: ${e.laborTable.name};` : '') +
    (e.machineTable ? ` ca máy: ${e.machineTable.name};` : '') +
    (e.materialTable ? ` vật liệu: ${e.materialTable.name};` : '') +
    (e.lines.some((l) => l.kind === 'BAO_GIA') ? ' cây xanh, vật tư khác theo báo giá nhà cung cấp.' : '') +
    (e.lines.some((l) => l.kind === 'VAN_CHUYEN') ? ' Cước vận chuyển vật liệu đến hiện trường theo loại xe, cự ly, đơn giá cước người lập nhập, nguồn ghi tại từng dòng.' : '')
  const sign = (width: number) => signatureTable(width, { title: 'NGƯỜI LẬP', name: e.createdBy.name }, { title: 'GIÁM ĐỐC', note: '(Ký, ghi rõ họ tên, đóng dấu)', name: approved ? company.director : undefined })

  const section1: DocxBlock[] = [
    ...banners,
    nationalHeader,
    para([{ text: 'BẢNG TỔNG HỢP DỰ TOÁN CHI PHÍ XÂY DỰNG', bold: true, size: 14 }], { align: 'center', before: 12, after: 6 }),
    ...(e.projectName ? [para(`Dự án: ${e.projectName}`)] : []),
    para([{ text: 'Công trình: ' }, { text: e.title, bold: true }]),
    ...(e.items.length ? [para(`Hạng mục: ${e.items.map((i) => i.name).join('; ')}`)] : e.item ? [para(`Hạng mục: ${e.item}`)] : []),
    ...(e.location ? [para(`Địa điểm: ${e.location}${e.region ? ` (${e.region})` : ''}`)] : []),
    para(basis, { size: 12, after: 6, align: 'both' }),
    summary,
    para([{ text: `Bằng chữ: ${vndInWords(totals.total)}.`, italic: true }], { after: 6 }),
    ...itemBlocks,
    ...(e.rateNote ? [para(`Tỷ lệ chi phí: ${e.rateNote}`, { size: 12, align: 'both' })] : []),
    ...(e.campRate > 0 ? [para('Khoản nhà tạm tính GXDTT x tỷ lệ x (1 + thuế suất GTGT) theo Bảng 3.8; đối chiếu bản gốc Phụ lục III trước khi phát hành.', { size: 12 })] : []),
    ...referenceSets.map((s) => para(`Ghi chú: dùng định mức tham khảo "${s}" do tỉnh Khánh Hòa chưa ban hành định mức riêng.`, { size: 12 })),
    para('', { after: 6 }),
    sign(W),
  ]

  // Bảng chi tiết khổ ngang
  const dw = [500, 1200, 3587, 700, 1100, 1100, 1100, 1100, 1300, 1300, 1300]
  const detailRows: DocxRow[] = [
    {
      header: true,
      bold: true,
      cells: [
        { text: 'STT', vMerge: 'restart', align: 'center', shade: 'E3EFE5' },
        { text: 'Mã hiệu', vMerge: 'restart', align: 'center', shade: 'E3EFE5' },
        { text: 'Nội dung công việc', vMerge: 'restart', align: 'center', shade: 'E3EFE5' },
        { text: 'ĐVT', vMerge: 'restart', align: 'center', shade: 'E3EFE5' },
        { text: 'Khối lượng', vMerge: 'restart', align: 'center', shade: 'E3EFE5' },
        { text: 'Đơn giá (đồng)', colSpan: 3, align: 'center', shade: 'E3EFE5' },
        { text: 'Thành tiền (đồng)', colSpan: 3, align: 'center', shade: 'E3EFE5' },
      ],
    },
    {
      header: true,
      bold: true,
      cells: [
        ...Array.from({ length: 5 }, () => ({ vMerge: 'continue' as const, shade: 'E3EFE5' })),
        ...['VL', 'NC', 'Máy', 'VL', 'NC', 'Máy'].map((t) => ({ text: t, align: 'center' as const, shade: 'E3EFE5' })),
      ],
    },
  ]
  // Có hạng mục: dòng tiêu đề hạng mục kèm cộng VL, NC, máy; trong hạng mục chèn dòng nhóm công việc; STT liên tục
  const groups = e.items.length ? groupByItem(e.items, lines).filter((g) => g.lines.length) : [{ id: null, name: '', lines }]
  let stt = 0
  for (const g of groups) {
    if (g.name) {
      const s = g.lines.reduce((acc, l) => ({ vl: acc.vl + l.amountVl, nc: acc.nc + l.amountNc, m: acc.m + l.amountM }), { vl: 0, nc: 0, m: 0 })
      detailRows.push({ bold: true, cells: [{ text: '' }, { text: `Hạng mục: ${g.name}`, colSpan: 7, shade: 'F2F2F2' }, ...[s.vl, s.nc, s.m].map((v) => ({ text: formatVnd(v), align: 'right' as const, shade: 'F2F2F2' }))] })
    }
    let section: string | null | undefined
    for (const l of g.lines) {
      if (l.section && l.section !== section) detailRows.push({ bold: true, cells: [{ text: '' }, { text: l.section, colSpan: 10 }] })
      section = l.section
      const notes = [
        l.quantityNote,
        l.kVl !== 1 || l.kNc !== 1 || l.kM !== 1 ? `Hệ số VL ${l.kVl}, NC ${l.kNc}, máy ${l.kM}: ${l.adjustReason ?? ''}` : null,
        l.kind === 'VAN_CHUYEN' ? transportFormula(l.transport) : null,
        l.source ? `Giá: ${l.source}` : null,
      ].filter((x): x is string => !!x)
      detailRows.push({
        cells: [
          { text: String(++stt), align: 'center' },
          { text: l.code },
          { paras: [para(l.name), ...notes.map((n) => para([{ text: n, italic: true }]))] },
          { text: l.unit, align: 'center' },
          { text: q4(l.quantity), align: 'right' },
          ...[l.unitVl, l.unitNc, l.unitM, l.amountVl, l.amountNc, l.amountM].map((v) => ({ text: formatVnd(v), align: 'right' as const })),
        ],
      })
    }
  }
  detailRows.push({ bold: true, cells: [{ text: '' }, { text: 'Cộng', colSpan: 7 }, ...[totals.vl, totals.nc, totals.m].map((v) => ({ text: formatVnd(v), align: 'right' as const }))] })

  const mw = [600, 1500, 6187, 900, 1500, 1700, 1900]
  const matRows: DocxRow[] = [{ header: true, bold: true, cells: ['STT', 'Mã', 'Tên', 'ĐVT', 'Khối lượng', 'Đơn giá', 'Thành tiền'].map((t) => ({ text: t, align: 'center' as const, shade: 'E3EFE5' })) }]
  for (const k of ['VL', 'NC', 'MAY'] as const) {
    const rowsK = materials.filter((m) => m.kind === k)
    if (!rowsK.length) continue
    matRows.push({ bold: true, cells: [{ text: '' }, { text: KIND_LABEL[k], colSpan: 6 }] })
    rowsK.forEach((m, i) =>
      matRows.push({
        cells: [
          { text: String(i + 1), align: 'center' },
          { text: m.code },
          { text: m.name },
          { text: m.unit, align: 'center' },
          { text: q4(m.quantity), align: 'right' },
          { text: m.price === null ? '-' : formatVnd(m.price), align: 'right' },
          { text: formatVnd(m.amount), align: 'right' },
        ],
      }),
    )
  }

  const section2: DocxBlock[] = [
    ...banners,
    para([{ text: 'BẢNG DỰ TOÁN CHI TIẾT', bold: true, size: 14 }], { align: 'center', after: 6 }),
    para([{ text: 'Công trình: ' }, { text: e.title, bold: true }, { text: `  -  Dự toán số ${label}` }], { after: 6 }),
    { kind: 'table', size: 10, widths: dw, rows: detailRows },
    para([{ text: 'BẢNG TỔNG HỢP VẬT LIỆU, NHÂN CÔNG, MÁY THI CÔNG', bold: true, size: 14 }], { align: 'center', before: 12, after: 6, keepNext: true }),
    { kind: 'table', size: 11, widths: mw, rows: matRows },
    para('Không gồm thành phần tính theo tỷ lệ % (vật liệu khác, máy khác). Tổng bảng này có thể lệch vài đồng so với bảng chi tiết do làm tròn từng dòng.', { size: 11, after: 6 }),
    sign(WL),
  ]

  const file = buildDocx({
    sections: [
      { orientation: 'portrait', blocks: section1 },
      { orientation: 'landscape', blocks: section2 },
    ],
    letterhead: await companyLetterhead(company),
    footer: { code: label, title: 'Dự toán chi phí xây dựng' },
    title: `Dự toán ${label}`,
    creator: company.name,
  })
  return docxResponse(file, `Du toan ${label}.docx`)
}
