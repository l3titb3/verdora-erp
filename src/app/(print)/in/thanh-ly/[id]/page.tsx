import { BLANK_DATE, Box, DocFooter, FormHeader, FormTitle, SHORT_DOTS, Signatures } from '@/components/doc-header'
import { contractForPrint } from '@/lib/queries/contract-print'
import { formatVnd } from '@/lib/rules/money'
import { formatDate } from '@/lib/rules/dates'

export const metadata = { title: 'Biên bản thanh lý hợp đồng' }

/**
 * BM-KD-10 Biên bản thanh lý hợp đồng. Điền sẵn số, ngày hợp đồng, tên hai bên, người đại diện và số tiền khách đã thanh toán
 * ghi nhận trên phần mềm. Giá trị thực hiện cuối cùng, số còn phải thanh toán, bảo hành và ký hiệu Bên A/B ghi tay theo hợp đồng.
 */
export default async function LiquidationPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { company, contract: c } = await contractForPrint(id)
  const paid = c.receivables.reduce((s, r) => s + r.paidAmount, 0)
  const signDate = c.signDate ? formatDate(c.signDate) : BLANK_DATE
  return (
    <>
      <FormHeader company={company} />
      <FormTitle>BIÊN BẢN THANH LÝ HỢP ĐỒNG</FormTitle>
      <p className="text-center">Số: ...../BBTL - Hợp đồng số: {c.number} ngày {signDate}</p>
      <p>Căn cứ Hợp đồng số {c.number} và các phụ lục, biên bản nghiệm thu đã ký. Hôm nay, ngày {BLANK_DATE}, chúng tôi gồm:</p>
      <p>Bên ...... : <b>{c.customer.name}</b> Đại diện: {c.customer.legalRep || SHORT_DOTS}</p>
      <p>Bên ...... : <b>{company.name}</b> Đại diện: {company.director}</p>
      <p>Hai bên thống nhất thanh lý hợp đồng với nội dung:</p>
      <p className="font-bold">1. Kết quả thực hiện</p>
      <p>Bên ...... đã hoàn thành <Box>toàn bộ</Box><Box>một phần</Box> nghĩa vụ theo hợp đồng. Giá trị thực hiện cuối cùng: {SHORT_DOTS} đồng (gồm VAT).</p>
      <p className="font-bold">2. Thanh toán</p>
      <p>Bên ...... đã thanh toán: {paid > 0 ? formatVnd(paid) : SHORT_DOTS} đồng. Còn phải thanh toán: {SHORT_DOTS} đồng, thời hạn: trước ngày {BLANK_DATE}.</p>
      <p className="font-bold">3. Bảo hành</p>
      <p>Nghĩa vụ bảo hành <Box>đã kết thúc</Box><Box>còn hiệu lực đến ngày {BLANK_DATE}</Box> theo Điều ...... hợp đồng.</p>
      <p className="font-bold">4. Cam kết</p>
      <p>Sau khi các bên hoàn tất nghĩa vụ tại mục 2, 3, hợp đồng được thanh lý hoàn toàn; các bên không còn khiếu nại liên quan. Biên bản lập thành 04 bản, mỗi bên giữ 02 bản.</p>
      <Signatures left={{ title: 'ĐẠI DIỆN BÊN ......', note: '(Ký, ghi rõ họ tên, đóng dấu)' }} right={{ title: 'ĐẠI DIỆN BÊN ......', note: '(Ký, ghi rõ họ tên, đóng dấu)', name: company.director }} />
      <p className="no-print mt-4 text-xs text-zinc-500">Số tiền đã thanh toán lấy theo các khoản thu đã ghi nhận trên phần mềm cho hợp đồng này; đối chiếu với kế toán trước khi ký.</p>
      <DocFooter code="BM-KD-10" title="Biên bản thanh lý hợp đồng" />
    </>
  )
}
