import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { getCompany } from '@/lib/settings'
import { visibleRetailOrder } from '@/lib/queries/access'
import { Box, DocFooter, DocTable, FormTitle, Letterhead, Signatures, SHORT_DOTS } from '@/components/doc-header'
import { formatDate } from '@/lib/rules/dates'
import { warrantyUntil } from '@/lib/rules/retail'

export const metadata = { title: 'Phiếu bảo hành cây' }

/** Phiếu bảo hành cây: Phụ lục 01 Chính sách QC-KD-02 (03.13), mặt sau tóm tắt chính sách theo Phụ lục 02 */
export default async function RetailWarrantyPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  const { id } = await params
  await visibleRetailOrder(user, id)
  const [company, o] = await Promise.all([
    getCompany(),
    prisma.retailOrder.findUnique({ where: { id }, include: { lines: { orderBy: { sortOrder: 'asc' } }, seller: { select: { name: true } } } }),
  ])
  if (!o) notFound()
  const term = (days: number, group: string) => (days ? `${days} ngày` : group === 'CHAU_VAT_TU' ? 'Theo nhà sản xuất' : 'Không bảo hành sống lâu dài')
  return (
    <>
      <Letterhead company={company} />
      <FormTitle>PHIẾU BẢO HÀNH CÂY</FormTitle>
      <p className="text-center">Phụ lục 01 - QC-KD-02 - Số: {o.number}</p>
      <p>Khách hàng: <b>{o.customerName}</b>&nbsp;&nbsp; Điện thoại: {o.phone}&nbsp;&nbsp; Địa chỉ: {o.address ?? SHORT_DOTS}</p>
      <p>Ngày giao hàng: {formatDate(o.deliveryDate)}&nbsp;&nbsp; Số hóa đơn: {o.invoiceNo ?? SHORT_DOTS}</p>
      <DocTable>
        <thead>
          <tr className="text-center"><th>Tên cây, sản phẩm - quy cách</th><th className="w-40">Thời hạn bảo hành</th><th className="w-40">Bảo hành đến ngày</th></tr>
        </thead>
        <tbody>
          {o.lines.map((l) => {
            const until = warrantyUntil(o.deliveryDate, l.warrantyDays)
            return (
              <tr key={l.id}>
                <td>{[l.name, l.spec].filter(Boolean).join(' - ')} ({l.quantity.toLocaleString('vi-VN')} {l.unit})</td>
                <td className="text-center">{term(l.warrantyDays, l.warrantyGroup)}</td>
                <td className="text-center">{until ? formatDate(until) : '-'}</td>
              </tr>
            )
          })}
        </tbody>
      </DocTable>
      <p>
        Hướng dẫn chăm sóc: ánh sáng {o.careLight ?? SHORT_DOTS} ; tưới {o.careWater ?? SHORT_DOTS} ; bón phân {o.careFertilizer ?? SHORT_DOTS} ; lưu ý khác {o.careNote ?? SHORT_DOTS}
      </p>
      <p>
        Điều kiện bảo hành: theo Điều 6 Chính sách QC-KD-02 (tóm tắt tại mặt sau). Sản phẩm đã mua không đổi, trả vì lý do của khách hàng (Điều 5 QC-KD-02). Khách hàng giữ Phiếu này và hóa đơn để được bảo hành.
      </p>
      <p>
        Khách hàng đồng ý để Mộc Thảo lưu thông tin trên Phiếu nhằm giao hàng, bảo hành và chăm sóc khách hàng. <Box checked={o.marketingConsent}>Đồng ý nhận thông tin khuyến mại.</Box>
      </p>
      <Signatures left={{ title: 'KHÁCH HÀNG' }} right={{ title: 'NHÂN VIÊN BÁN HÀNG', name: o.seller.name }} />

      <div className="break-before-page pt-6">
        <FormTitle>CHÍNH SÁCH ĐỔI TRẢ VÀ BẢO HÀNH - MỘC THẢO (GARDEN VÀ FARM)</FormTitle>
        <p className="text-center">Phụ lục 02 - QC-KD-02</p>
        <ol className="list-decimal space-y-2 pl-6">
          <li>Không đổi trả: sản phẩm đã mua không được đổi, trả hoặc hoàn tiền vì lý do của Quý khách. Quý khách vui lòng chọn kỹ và kiểm tra trước khi thanh toán, nhận hàng.</li>
          <li>Lỗi của Mộc Thảo: cây sai loại, sai kích thước, hư hại do vận chuyển, chậu vỡ khi giao: Quý khách từ chối nhận hoặc báo trong 48 giờ kèm ảnh, video; Mộc Thảo giao bù đúng sản phẩm, miễn phí giao nhận, hoặc hoàn tiền nếu không có sản phẩm thay thế.</li>
          <li>Bảo hành: cây bóng mát, cây cảnh lớn {company.retailWarrantyLargeDays} ngày; cây bụi, cây trang trí, cây để bàn, thảm cỏ {company.retailWarrantySmallDays} ngày. Thay cây miễn phí trong 05 ngày làm việc nếu cây chết, suy kiệt do chất lượng cây. Hoa, cây Tết theo mùa không bảo hành sống lâu dài.</li>
          <li>Không bảo hành khi: thiên tai, ngập úng; chăm sóc sai hướng dẫn; cây bị va đập, di chuyển sau khi trồng; không có Phiếu bảo hành hoặc hóa đơn.</li>
          <li>Mọi phản ánh: điện thoại, Zalo {company.phone}; Mộc Thảo phản hồi trong 24 giờ làm việc.</li>
        </ol>
      </div>
      <DocFooter code="QC-KD-02" title="Phiếu bảo hành cây" />
    </>
  )
}
