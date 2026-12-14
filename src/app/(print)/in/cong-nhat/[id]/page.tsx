import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { DocFooter, DocTable, Letterhead, Signatures } from '@/components/doc-header'
import { formatDate } from '@/lib/rules/dates'
import { formatVnd, vndInWords } from '@/lib/rules/money'
import { PAY_METHOD_LABEL, type PayMethod } from '@/lib/rules/casual'
import { loadCasualPayment } from '@/lib/queries/casual'

export const metadata = { title: 'Bảng thanh toán tiền công' }

const v = (n: number) => formatVnd(n)

/** Bảng thanh toán tiền công nhật, khoán việc kèm cột ký nhận (02.4 Điều 7a; khoản trả thêm ghi riêng theo Điều 7a.4) */
export default async function PrintCasualPayment({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  if (!can.viewHr(user)) notFound()
  const { id } = await params
  const [p, company] = await Promise.all([loadCasualPayment(id), getCompany()])
  if (!p) notFound()
  const congNhat = p.kind === 'CONG_NHAT'
  return (
    <>
      <Letterhead company={company} />
      <h1 className="mt-4 text-center text-[18px] font-bold">BẢNG THANH TOÁN TIỀN CÔNG {congNhat ? 'NHẬT' : 'KHOÁN VIỆC'}</h1>
      <p className="text-center italic">Số: {p.ref} · Từ ngày {formatDate(p.fromDate)} đến ngày {formatDate(p.toDate)}</p>
      {p.status === 'NHAP' && <p className="text-center font-bold text-red-700">BẢN NHÁP - CHƯA ĐƯỢC GIÁM ĐỐC DUYỆT</p>}
      <p className="mt-3">Công việc: {p.description}{p.contract ? `. Công trình: ${p.contract.projectCode} - ${p.contract.title}` : ''}.</p>
      <p>Căn cứ: {congNhat ? 'hợp đồng lao động dưới 01 tháng (Mẫu HĐ-NS-01A), bảng chấm công' : 'hợp đồng khoán việc (Mẫu HĐ-NS-03), biên bản nghiệm thu khối lượng'}.</p>
      <DocTable>
        <thead>
          <tr>
            <th className="w-10">STT</th>
            <th>Họ và tên</th>
            <th className="w-28">{congNhat ? 'Ngày công x đơn giá' : 'Khối lượng x đơn giá'}</th>
            <th className="w-28">Tiền công</th>
            {congNhat && <th className="w-28">Trả thêm thay BHXH, BHYT, BHTN ({p.insurancePct.toLocaleString('vi-VN')}%)</th>}
            <th className="w-24">Thuế TNCN khấu trừ</th>
            <th className="w-28">Thực nhận</th>
            <th className="w-24">Ký nhận</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="text-center">1</td>
            <td>{p.worker.fullName}</td>
            <td className="text-right">
              {congNhat ? `${(p.days ?? 0).toLocaleString('vi-VN')} x ${v(p.dayRate ?? 0)}` : `${(p.quantity ?? 0).toLocaleString('vi-VN')} ${p.unit ?? ''} x ${v(p.unitPrice ?? 0)}`}
            </td>
            <td className="text-right">{v(p.gross)}</td>
            {congNhat && <td className="text-right">{v(p.insurance)}</td>}
            <td className="text-right">{v(p.pit)}</td>
            <td className="text-right font-bold">{v(p.net)}</td>
            <td />
          </tr>
        </tbody>
      </DocTable>
      <p>Số tiền thực nhận bằng chữ: <i>{vndInWords(p.net)}</i>.</p>
      <p className="text-[14px] italic">
        {congNhat
          ? 'Người lao động có hợp đồng lao động dưới 01 tháng không thuộc đối tượng tham gia BHXH, BHYT, BHTN bắt buộc; Công ty trả thêm cùng kỳ trả lương khoản tiền tương đương mức Công ty đóng (khoản 3 Điều 168 Bộ luật Lao động 2019; 02.4 Điều 7a.4). '
          : ''}
        {p.pit
          ? `Thuế TNCN khấu trừ ${p.taxPct.toLocaleString('vi-VN')}% trên thu nhập ${v(p.taxable)} đồng của lần chi trả (Nghị định 253/2026/NĐ-CP Điều 50; 02.4 Điều 7a.5).`
          : p.commitment
            ? `Người nhận đã nộp bản cam kết năm ${p.toDate.getUTCFullYear()}: không khấu trừ thuế TNCN.`
            : 'Khoản chi dưới mức phải khấu trừ thuế TNCN.'}
        {p.paidAt ? ` Đã chi ngày ${formatDate(p.paidAt)}, ${PAY_METHOD_LABEL[p.payMethod as PayMethod] ?? p.payMethod}.` : ''}
      </p>
      <Signatures left={{ title: 'NGƯỜI LẬP', note: 'Phòng Hành chính - Kế toán', name: p.createdBy.name }} right={{ title: 'GIÁM ĐỐC DUYỆT', name: p.approvedAt ? p.approvedBy?.name : undefined }} />
      <DocFooter code="02.4" title={`Bảng thanh toán tiền công ${congNhat ? 'nhật' : 'khoán việc'} - Quy chế tiền lương`} />
    </>
  )
}
