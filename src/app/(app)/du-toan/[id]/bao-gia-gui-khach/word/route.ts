import { getCurrentUser } from '@/lib/auth'
import { estimateView } from '@/lib/queries/estimate-view'
import { customerQuoteFor } from '@/lib/queries/estimate-quote'
import { estimateNumberLabel } from '@/lib/queries/estimate'
import { formatPercent, formatVnd, vndInWords } from '@/lib/rules/money'
import { todayVN } from '@/lib/rules/dates'
import { buildDocx, para, TEXT_WIDTH, type DocxBlock, type DocxRow } from '@/lib/docx'
import { companyLetterhead, docxResponse } from '@/lib/docx-company'

const q4 = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 4 })
const pad = (n: number) => String(n).padStart(2, '0')

/**
 * Tải báo giá gửi khách dạng Word theo bố cục báo giá chuẩn Ken chốt 15/12/2026 (v11, báo giá Nút giao Ngọc Hội):
 * tiêu đề thư công ty, "BÁO GIÁ", số dưới tiêu đề, Kính gửi, Dự án, Địa điểm, bảng hạng mục, Cộng, Thuế GTGT, Tổng cộng,
 * Làm tròn, Bằng chữ, Ghi chú, khối ký (người liên hệ bên trái, ngày tháng và Giám đốc bên phải), chân trang BM-KD-02.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return new Response('Chưa đăng nhập', { status: 401 })
  if (user.mustChangePassword) return new Response('Cần đổi mật khẩu trước', { status: 403 })
  const { id } = await params
  const v = await estimateView(id)
  const cq = customerQuoteFor(v, new URL(request.url).searchParams.get('hm'))
  if (!cq.quote) return new Response(cq.error ?? 'Chưa lập được báo giá', { status: 400, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  const { e, company } = v
  const { quote, header: h, doc } = cq
  const W = TEXT_WIDTH.portrait
  const red = 'C00000'
  const d = todayVN()

  const banners: DocxBlock[] = [
    ...(e.status !== 'DA_DUYET' ? [para([{ text: 'BẢN NHÁP - DỰ TOÁN CHƯA ĐƯỢC GIÁM ĐỐC DUYỆT, KHÔNG GỬI KHÁCH', bold: true, color: red }], { align: 'center', after: 6 })] : []),
    ...(v.usesTestTable ? [para([{ text: 'DÙNG BẢNG GIÁ THỬ NGHIỆM - CHỈ ĐỂ KIỂM TRA PHẦN MỀM, KHÔNG GỬI KHÁCH HÀNG', bold: true, color: red }], { align: 'center', after: 6 })] : []),
  ]

  const widths = [600, W - 600 - 800 - 1150 - 1500 - 1800, 800, 1150, 1500, 1800]
  const rows: DocxRow[] = [
    { header: true, bold: true, cells: ['STT', 'Hạng mục', 'ĐVT', 'Khối lượng', 'Đơn giá (đồng)', 'Thành tiền (đồng)'].map((t) => ({ text: t, align: 'center' as const, shade: 'E3EFE5' })) },
  ]
  let stt = 0
  quote.groups.forEach((g, gi) => {
    if (g.name) rows.push({ bold: true, cells: [{ text: String.fromCharCode(65 + gi), align: 'center' }, { text: g.name, colSpan: 4 }, { text: formatVnd(g.subtotal), align: 'right' }] })
    for (const r of g.rows) {
      rows.push({
        cantSplit: true,
        cells: [
          { text: String(++stt), align: 'center' },
          { text: r.name },
          { text: r.unit, align: 'center' },
          { text: q4(r.quantity), align: 'right' },
          { text: formatVnd(r.unitPrice), align: 'right' },
          { text: formatVnd(r.amount), align: 'right' },
        ],
      })
    }
  })
  const total = (label: string, value: number) => ({ bold: true, cells: [{ text: label, colSpan: 5, align: 'right' as const }, { text: formatVnd(value), align: 'right' as const }] })
  rows.push(total('Cộng (chưa thuế GTGT)', quote.subtotal))
  rows.push({ cells: [{ text: `Thuế GTGT ${formatPercent(e.vatRate, 0)}`, colSpan: 5, align: 'right' }, { text: formatVnd(quote.vat), align: 'right' }] })
  rows.push(total('Tổng cộng (đã bao gồm thuế GTGT)', quote.total))
  if (doc.roundTotal) rows.push(total('Làm tròn', quote.rounded))

  const notes = (h.notes ?? '').split(/\r?\n/).map((x) => x.trim().replace(/^[-•]\s*/, '')).filter(Boolean)
  const half = Math.floor(W / 2)
  const blocks: DocxBlock[] = [
    ...banners,
    para([{ text: 'BÁO GIÁ', bold: true, size: 16 }], { align: 'center', before: 6 }),
    ...(h.subtitle ? [para([{ text: h.subtitle, italic: true }], { align: 'center' })] : []),
    para(`Số: ${h.number}`, { align: 'center', after: 6 }),
    para([{ text: 'Kính gửi: ' }, { text: h.recipient ?? '', bold: true }]),
    para(`Dự án: ${h.project}`),
    ...(h.location ? [para(`Địa điểm thực hiện: ${h.location}`)] : []),
    para(h.intro ?? '', { indentFirst: true, align: 'both', before: 4, after: 6 }),
    { kind: 'table', size: 12, widths, rows },
    para([{ text: `Bằng chữ: ${vndInWords(quote.rounded)}${doc.roundTotal ? ' (số đã làm tròn)' : ''}.`, italic: true }], { before: 4, after: 6 }),
    para([{ text: 'Ghi chú:', bold: true }], { keepNext: true }),
    ...notes.map((n) => para(`- ${n}`, { align: 'both' })),
    {
      kind: 'table',
      borders: false,
      widths: [half, W - half],
      rows: [
        {
          cantSplit: true,
          cells: [
            { paras: [para(''), para(`Người liên hệ: ${h.contactName ?? '..........................'}`), para(`Điện thoại: ${h.contactPhone ?? ''}`)] },
            {
              align: 'center',
              paras: [
                para([{ text: `Khánh Hòa, ngày ${pad(d.getUTCDate())} tháng ${pad(d.getUTCMonth() + 1)} năm ${d.getUTCFullYear()}`, italic: true }], { align: 'center', before: 8 }),
                para([{ text: 'GIÁM ĐỐC', bold: true }], { align: 'center', after: 60 }),
                para([{ text: company.director, bold: true }], { align: 'center' }),
              ],
            },
          ],
        },
      ],
    },
  ]

  const scopeName = cq.item ? cq.item.name : e.title
  const file = buildDocx({
    sections: [{ orientation: 'portrait', blocks }],
    letterhead: await companyLetterhead(company),
    footer: { code: 'BM-KD-02', title: `Báo giá - ${scopeName}` },
    title: `Báo giá - ${scopeName}`,
    creator: company.name,
  })
  return docxResponse(file, `Bao gia ${estimateNumberLabel(e)}${cq.item ? ` - ${cq.item.name}` : ''}.docx`)
}
