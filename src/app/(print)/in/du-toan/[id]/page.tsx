import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { getCompany } from '@/lib/settings'
import { visibleQuote } from '@/lib/queries/access'
import { BLANK_DATE, Box, DocFooter, DocTable, DOTS, FormHeader, FormTitle, SHORT_DOTS, Signatures } from '@/components/doc-header'
import { COST_GROUPS } from '@/lib/labels'
import { formatVnd, vndInWords } from '@/lib/rules/money'
import { formatDate } from '@/lib/rules/dates'
import { qty } from '@/lib/queries/contract-print'

export const metadata = { title: 'Bảng dự toán chi phí' }

const GROUP_TITLE: Record<string, string> = { A: 'CÂY XANH, VẬT TƯ', B: 'NHÂN CÔNG', C: 'MÁY, VẬN CHUYỂN', D: 'CHI PHÍ KHÁC (nếu có)' }

/**
 * BM-KD-14 Bảng dự toán chi phí gửi khách hàng, lập từ báo giá: các dòng chia nhóm A-D theo "Nhóm chi phí" chọn trên báo giá,
 * tổng trước thuế, thuế GTGT và tổng giá trị lấy đúng số đã tính trên báo giá.
 */
export default async function EstimatePrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireUser()
  await visibleQuote(user, id)
  const [company, q] = await Promise.all([
    getCompany(),
    prisma.quote.findUniqueOrThrow({
      where: { id },
      include: { customer: true, createdBy: { select: { name: true } }, lines: { orderBy: { sortOrder: 'asc' } }, opportunity: { include: { survey: true } } },
    }),
  ])
  const approved = ['DA_DUYET', 'DA_GUI', 'THANG'].includes(q.status)
  const survey = q.opportunity?.survey
  const d = q.quoteDate
  const groups = Object.keys(COST_GROUPS).map((g) => {
    const lines = q.lines.filter((l) => (l.costGroup || 'A') === g)
    return { g, lines, sum: lines.reduce((s, l) => s + l.amount, 0) }
  })

  return (
    <>
      {!approved && (
        <div className="mb-4 border-2 border-red-600 py-1 text-center font-bold text-red-600">BẢN NHÁP - BÁO GIÁ CHƯA ĐƯỢC DUYỆT, KHÔNG GỬI KHÁCH</div>
      )}
      <FormHeader
        company={company}
        number={`...../${d.getUTCFullYear()}/DT-VDR`}
        dateLine={`Khánh Hòa, ngày ${String(d.getUTCDate()).padStart(2, '0')} tháng ${String(d.getUTCMonth() + 1).padStart(2, '0')} năm ${d.getUTCFullYear()}`}
      />
      <FormTitle>BẢNG DỰ TOÁN CHI PHÍ</FormTitle>
      <p>Công trình/hạng mục: <b>{q.title || DOTS}</b></p>
      <p>Chủ đầu tư/khách hàng: <b>{q.customer.name}</b>&nbsp;&nbsp; Địa điểm: {survey?.location || q.customer.address || DOTS}</p>
      <p>
        Căn cứ lập: <Box>Hồ sơ thiết kế/bản vẽ</Box>
        <Box checked={!!survey}>Phiếu khảo sát ngày {survey ? formatDate(survey.surveyDate) : BLANK_DATE}</Box>
        <Box checked={!survey}>Yêu cầu của khách hàng</Box>
        <Box>Khác: {SHORT_DOTS}</Box>
      </p>
      <DocTable>
        <thead>
          <tr className="text-center"><th className="w-10">STT</th><th>Nội dung công việc / Tên cây, vật tư</th><th>Quy cách</th><th className="w-14">ĐVT</th><th className="w-16">Khối lượng</th><th className="w-24">Đơn giá (đồng)</th><th className="w-28">Thành tiền (đồng)</th></tr>
        </thead>
        <tbody>
          {groups.map(({ g, lines, sum }) => (
            <GroupRows key={g} g={g} lines={lines} sum={sum} />
          ))}
          <tr className="font-bold"><td /><td colSpan={5}>TỔNG CỘNG TRƯỚC THUẾ (A+B+C+D)</td><td className="text-right">{formatVnd(q.subtotal)}</td></tr>
          <tr><td /><td colSpan={5}>Thuế GTGT {q.vatRate}%</td><td className="text-right">{formatVnd(q.vatAmount)}</td></tr>
          <tr className="font-bold"><td /><td colSpan={5}>TỔNG GIÁ TRỊ DỰ TOÁN</td><td className="text-right">{formatVnd(q.total)}</td></tr>
        </tbody>
      </DocTable>
      <p className="italic">Bằng chữ: {vndInWords(q.total)}.</p>
      <p>Ghi chú: Khối lượng theo hồ sơ thiết kế/khảo sát; thanh toán theo khối lượng nghiệm thu thực tế. Dự toán có hiệu lực 15 ngày kể từ ngày lập.</p>
      <Signatures left={{ title: 'NGƯỜI LẬP', name: q.createdBy.name }} right={{ title: 'GIÁM ĐỐC', note: '(Ký, ghi rõ họ tên, đóng dấu)', name: company.director }} />
      <p className="no-print mt-4 text-xs text-zinc-500">Bảng dự toán lập từ báo giá {q.number}. Nhóm A-D theo cột &quot;Nhóm chi phí&quot; của từng dòng trên báo giá.</p>
      <DocFooter code="BM-KD-14" title="Bảng dự toán chi phí" />
    </>
  )
}

function GroupRows({ g, lines, sum }: { g: string; lines: Array<{ id: string; name: string; spec: string | null; unit: string; quantity: number; unitPrice: number; amount: number }>; sum: number }) {
  return (
    <>
      <tr className="font-bold"><td className="text-center">{g}</td><td colSpan={6}>{GROUP_TITLE[g]}</td></tr>
      {lines.map((l, i) => (
        <tr key={l.id}>
          <td className="text-center">{i + 1}</td>
          <td>{l.name}</td>
          <td>{l.spec}</td>
          <td className="text-center">{l.unit}</td>
          <td className="text-right">{qty(l.quantity)}</td>
          <td className="text-right">{formatVnd(l.unitPrice)}</td>
          <td className="text-right">{formatVnd(l.amount)}</td>
        </tr>
      ))}
      <tr className="italic"><td /><td colSpan={5}>Cộng {g}</td><td className="text-right">{lines.length ? formatVnd(sum) : '-'}</td></tr>
    </>
  )
}
