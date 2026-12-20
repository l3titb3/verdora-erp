import { notFound } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { estimateScope } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { estimateNumberLabel, loadEstimate, summarizeEstimate } from '@/lib/queries/estimate'
import { KIND_LABEL } from '@/lib/rules/estimate'
import { formatDate } from '@/lib/rules/dates'
import { buildXlsx, type XlsxRow, type XlsxSheet } from '@/lib/xlsx'
import { transportFormula } from '@/lib/rules/transport'
import { groupByItem, itemSummaries } from '@/lib/rules/estimate-pricing'

/** Tải dự toán dạng Excel: tổng hợp chi phí, tổng hợp theo hạng mục, chi tiết nhóm theo hạng mục, tổng hợp vật tư (số đã làm tròn như trên phần mềm) */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return new Response('Chưa đăng nhập', { status: 401 })
  if (user.mustChangePassword) return new Response('Cần đổi mật khẩu trước', { status: 403 })
  const { id } = await params
  const visible = await prisma.estimate.findFirst({ where: { AND: [{ id }, estimateScope(user)] }, select: { id: true } })
  if (!visible) notFound()
  const [e, company] = await Promise.all([loadEstimate(id), getCompany()])
  const { totals, lines, materials, warnings } = summarizeEstimate(e, company.estimatePriceStaleMonths)
  const label = estimateNumberLabel(e)
  const head: XlsxRow[] = [
    { kind: 'title', cells: [company.name] },
    { kind: 'subtitle', cells: [`Dự toán ${label} - ${e.title}`] },
    { kind: 'note', cells: [`Ngày lập ${formatDate(e.estimateDate)}${e.status === 'DA_DUYET' ? '' : ' - BẢN NHÁP, CHƯA DUYỆT'}`] },
  ]
  const base = e.overheadBase === 'NC' ? 'NC' : 'T'
  const rates = { overheadBase: base, overheadRate: e.overheadRate, undefinedRate: e.undefinedRate, profitRate: e.profitRate, campRate: e.campRate, vatRate: e.vatRate } as const
  const lineRow = (l: (typeof lines)[number], stt: number): XlsxRow => ({
    cells: [stt, l.code, [l.section, l.name, l.kind === 'VAN_CHUYEN' ? transportFormula(l.transport) : null, l.source ? `Giá: ${l.source}` : null].filter(Boolean).join(' - '), l.unit, l.quantity, l.unitVl, l.unitNc, l.unitM, l.amountVl, l.amountNc, l.amountM],
    styles: ['int', 'text', 'text', 'text', 'qty', 'money', 'money', 'money', 'money', 'money', 'money'],
  })
  // Có hạng mục: dòng tiêu đề từng hạng mục kèm cộng VL, NC, máy; STT chạy liên tục
  const detailBody = (): XlsxRow[] => {
    if (!e.items.length) return lines.map((l, i) => lineRow(l, i + 1))
    const out: XlsxRow[] = []
    let stt = 0
    for (const g of groupByItem(e.items, lines).filter((x) => x.lines.length)) {
      const s = g.lines.reduce((a, l) => ({ vl: a.vl + l.amountVl, nc: a.nc + l.amountNc, m: a.m + l.amountM }), { vl: 0, nc: 0, m: 0 })
      out.push({ kind: 'total', cells: ['', '', `Hạng mục: ${g.name}`, '', '', '', '', '', s.vl, s.nc, s.m], styles: ['text', 'text', 'text', 'text', 'text', 'text', 'text', 'text', 'money', 'money', 'money'] })
      for (const l of g.lines) out.push(lineRow(l, ++stt))
    }
    return out
  }
  const sum: XlsxSheet = {
    name: 'Tong hop',
    widths: [6, 60, 40, 18],
    rows: [
      ...head,
      { kind: 'header', cells: ['STT', 'Khoản mục chi phí', 'Cách tính', 'Giá trị (đồng)'] },
      ...(
        [
          ['1', 'Chi phí vật liệu', 'VL', totals.vl],
          ['2', 'Chi phí nhân công', 'NC', totals.nc],
          ['3', 'Chi phí máy thi công', 'M', totals.m],
          ['', 'Chi phí trực tiếp', 'T = VL + NC + M', totals.direct],
          ['4', 'Chi phí chung', `C = ${base} x ${e.overheadRate}%`, totals.overhead],
          ['5', 'Chi phí một số công việc không xác định được khối lượng từ thiết kế', `TT = T x ${e.undefinedRate}%`, totals.undefinedWork],
          ['', 'Chi phí gián tiếp', 'GT = C + TT', totals.indirect],
          ['6', 'Thu nhập chịu thuế tính trước', `TL = (T + GT) x ${e.profitRate}%`, totals.profit],
          ['', 'Chi phí xây dựng trước thuế', 'GXDTT = T + GT + TL', totals.beforeVat],
          ['7', 'Thuế giá trị gia tăng', `GTGT = GXDTT x ${e.vatRate}%`, totals.vat],
          ['', 'Chi phí xây dựng sau thuế', 'GXD = GXDTT + GTGT', totals.afterVat],
          ['8', 'Chi phí nhà tạm để ở và điều hành thi công', `LT = GXDTT x ${e.campRate}% x (1 + GTGT)`, totals.camp],
        ] as Array<[string, string, string, number]>
      ).map((r) => ({ cells: r, styles: ['text', 'text', 'text', 'money'] }) as XlsxRow),
      { kind: 'total', cells: ['', 'TỔNG CỘNG', 'GXD + LT', totals.total], styles: ['text', 'text', 'text', 'money'] },
      ...(e.rateNote ? [{ kind: 'note', cells: [`Tỷ lệ: ${e.rateNote}`] } as XlsxRow] : []),
      ...warnings.map((w) => ({ kind: 'note', cells: [`Cảnh báo: ${w}`] }) as XlsxRow),
    ],
  }
  const detail: XlsxSheet = {
    name: 'Chi tiet',
    widths: [6, 14, 60, 10, 12, 14, 14, 14, 16, 16, 16],
    rows: [
      ...head,
      { kind: 'header', cells: ['STT', 'Mã hiệu', 'Nội dung công việc', 'ĐVT', 'Khối lượng', 'Đơn giá VL', 'Đơn giá NC', 'Đơn giá máy', 'Thành tiền VL', 'Thành tiền NC', 'Thành tiền máy'] },
      ...detailBody(),
      { kind: 'total', cells: ['', '', 'Cộng', '', '', '', '', '', totals.vl, totals.nc, totals.m], styles: ['text', 'text', 'text', 'text', 'text', 'text', 'text', 'text', 'money', 'money', 'money'] },
    ],
  }
  const mat: XlsxSheet = {
    name: 'Vat tu',
    widths: [14, 14, 50, 10, 14, 14, 16],
    rows: [
      ...head,
      { kind: 'header', cells: ['Loại', 'Mã', 'Tên', 'ĐVT', 'Khối lượng', 'Đơn giá', 'Thành tiền'] },
      ...materials.map((m) => ({ cells: [KIND_LABEL[m.kind], m.code, m.name, m.unit, m.quantity, m.price, m.amount], styles: ['text', 'text', 'text', 'text', 'qty', 'money', 'money'] }) as XlsxRow),
    ],
  }
  const byItem: XlsxSheet | null = e.items.length
    ? {
        name: 'Hang muc',
        widths: [6, 44, 16, 16, 16, 18, 18, 16, 18, 16, 18],
        rows: [
          ...head,
          { kind: 'header', cells: ['STT', 'Hạng mục', 'VL', 'NC', 'Máy', 'Trực tiếp T', 'Trước thuế GXDTT', 'GTGT', 'Sau thuế GXD', 'Nhà tạm LT', 'Tổng cộng'] },
          ...itemSummaries(e.items, lines, rates).map(
            (g, i) =>
              ({
                cells: [i + 1, g.name, g.totals.vl, g.totals.nc, g.totals.m, g.totals.direct, g.totals.beforeVat, g.totals.vat, g.totals.afterVat, g.totals.camp, g.totals.total],
                styles: ['int', 'text', 'money', 'money', 'money', 'money', 'money', 'money', 'money', 'money', 'money'],
              }) as XlsxRow,
          ),
          { kind: 'total', cells: ['', 'Cả công trình', totals.vl, totals.nc, totals.m, totals.direct, totals.beforeVat, totals.vat, totals.afterVat, totals.camp, totals.total], styles: ['text', 'text', 'money', 'money', 'money', 'money', 'money', 'money', 'money', 'money', 'money'] },
          { kind: 'note', cells: ['Mỗi hạng mục tính riêng theo cùng tỷ lệ của dự toán. Cộng các hạng mục có thể lệch vài đồng so với dòng "Cả công trình" do làm tròn đến đồng từng khoản.'] },
        ],
      }
    : null
  const file = buildXlsx(byItem ? [sum, byItem, detail, mat] : [sum, detail, mat], { title: `Dự toán ${label}`, creator: company.name })
  const name = `Du toan ${label}.xlsx`
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'no-store',
    },
  })
}
