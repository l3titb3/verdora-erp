import { BLANK_DATE, DocFooter, DocTable, FormHeader, FormTitle, Signatures } from '@/components/doc-header'
import { contractForPrint, projectLabel } from '@/lib/queries/contract-print'

export const metadata = { title: 'Biên bản kiểm tra bảo hành' }

/** BM-KD-07 Biên bản kiểm tra bảo hành: tên cây lấy từ dòng nhóm A (cây xanh, vật tư) của báo giá; số liệu kiểm tra ghi tại hiện trường */
export default async function WarrantyCheckPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { company, contract: c, lines } = await contractForPrint(id)
  const plants = lines.filter((l) => l.costGroup === 'A')
  const rows = plants.length ? plants : Array.from({ length: 3 }, () => null)
  return (
    <>
      <FormHeader company={company} />
      <FormTitle>BIÊN BẢN KIỂM TRA BẢO HÀNH</FormTitle>
      <p>Công trình/khách hàng: <b>{projectLabel(c)} - {c.customer.name}</b>&nbsp;&nbsp; Hợp đồng số: {c.number}&nbsp;&nbsp; Ngày kiểm tra: {BLANK_DATE}</p>
      <DocTable>
        <thead>
          <tr className="text-center"><th className="w-10">STT</th><th>Tên cây / vị trí</th><th className="w-20">Số lượng kiểm tra</th><th className="w-20">Số cây bất thường</th><th className="w-[20%]">Nguyên nhân xác định</th><th className="w-[22%]">Hướng xử lý (thay thế / không thuộc bảo hành)</th></tr>
        </thead>
        <tbody>
          {rows.map((l, i) => (
            <tr key={i} className="h-8"><td className="text-center">{i + 1}</td><td>{l ? [l.name, l.spec].filter(Boolean).join(' - ') : ''}</td><td /><td /><td /><td /></tr>
          ))}
        </tbody>
      </DocTable>
      <p>Tỷ lệ cây sống tại thời điểm kiểm tra: ......%. Thời hạn thay thế: trước ngày {BLANK_DATE}.</p>
      <Signatures left={{ title: 'ĐẠI DIỆN KHÁCH HÀNG' }} right={{ title: 'ĐẠI DIỆN VERDORA' }} />
      <DocFooter code="BM-KD-07" title="Biên bản kiểm tra bảo hành" />
    </>
  )
}
