import { DocFooter, DocTable, DOTS, FormHeader, FormTitle, SHORT_DOTS, Signatures } from '@/components/doc-header'
import { contractForPrint, qty } from '@/lib/queries/contract-print'

export const metadata = { title: 'Biên bản giao nhận hàng hóa' }

/** BM-KD-04 Biên bản giao nhận hàng hóa: dòng hàng và số lượng theo đơn lấy từ báo giá của hợp đồng */
export default async function DeliveryPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { company, contract: c, lines } = await contractForPrint(id)
  const rows = lines.length ? lines : Array.from({ length: 4 }, () => null)
  return (
    <>
      <FormHeader company={company} />
      <FormTitle>BIÊN BẢN GIAO NHẬN HÀNG HÓA</FormTitle>
      <p className="text-center">Số: ...../BBGN - Căn cứ Hợp đồng/Đơn hàng số: {c.number}</p>
      <p>Hôm nay, ..... giờ ..... ngày ..... /..... /20....., tại ................................................................, chúng tôi gồm:</p>
      <p>- Bên giao (Công ty TNHH VERDORA): Ông/Bà {DOTS} Chức vụ: {SHORT_DOTS}</p>
      <p>- Bên nhận: <b>{c.customer.name}</b> Đại diện: Ông/Bà {c.customer.contactName || DOTS} Chức vụ: {c.customer.contactTitle || SHORT_DOTS}</p>
      <DocTable>
        <thead>
          <tr className="text-center"><th className="w-10">STT</th><th>Tên hàng hóa - mã cây</th><th>Quy cách</th><th className="w-14">ĐVT</th><th className="w-16">SL theo đơn</th><th className="w-16">SL thực nhận</th><th className="w-[24%]">Tình trạng (lá, thân, bầu, chậu)</th></tr>
        </thead>
        <tbody>
          {rows.map((l, i) => (
            <tr key={i} className="h-8">
              <td className="text-center">{i + 1}</td>
              <td>{l?.name}</td>
              <td>{l?.spec}</td>
              <td className="text-center">{l?.unit}</td>
              <td className="text-right">{l ? qty(l.quantity) : ''}</td>
              <td />
              <td />
            </tr>
          ))}
        </tbody>
      </DocTable>
      <p>Bên nhận đã kiểm tra số lượng, quy cách, tình trạng hàng hóa như trên. Đối với hàng hóa mua bán, rủi ro chuyển sang Bên nhận kể từ thời điểm ký biên bản này. Bên nhận đã nhận Hướng dẫn chăm sóc sau giao hàng.</p>
      <Signatures left={{ title: 'BÊN NHẬN' }} right={{ title: 'BÊN GIAO' }} />
      <DocFooter code="BM-KD-04" title="Biên bản giao nhận hàng hóa" />
    </>
  )
}
