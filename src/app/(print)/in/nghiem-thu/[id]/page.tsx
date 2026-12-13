import { BLANK_DATE, Box, DocFooter, DocTable, DOTS, FormHeader, FormTitle, SHORT_DOTS, Signatures } from '@/components/doc-header'
import { contractForPrint, projectLabel, qty } from '@/lib/queries/contract-print'

export const metadata = { title: 'Biên bản nghiệm thu' }

/** BM-KD-06 Biên bản nghiệm thu: hạng mục, ĐVT, khối lượng hợp đồng lấy từ báo giá của hợp đồng; khối lượng nghiệm thu ghi tại hiện trường */
export default async function AcceptancePrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { company, contract: c, lines } = await contractForPrint(id)
  const rows = lines.length ? lines : Array.from({ length: 3 }, () => null)
  return (
    <>
      <FormHeader company={company} />
      <FormTitle>BIÊN BẢN NGHIỆM THU</FormTitle>
      <p className="text-center"><Box>Khối lượng giai đoạn .....</Box><Box>Hoàn thành đưa vào sử dụng</Box></p>
      <p>Công trình: <b>{projectLabel(c)}</b>&nbsp;&nbsp; Hợp đồng số: {c.number}</p>
      <p>Thời gian: ..... giờ ..... ngày ..... /..... /20.....</p>
      <p>Thành phần: Đại diện Bên giao thầu: {DOTS}; Đại diện VERDORA: {DOTS}</p>
      <p>Căn cứ nghiệm thu: hợp đồng, phụ lục khối lượng, bản vẽ, biên bản phát sinh, nhật ký công trình.</p>
      <DocTable>
        <thead>
          <tr className="text-center"><th className="w-10">STT</th><th>Hạng mục</th><th className="w-14">ĐVT</th><th className="w-20">KL hợp đồng</th><th className="w-20">KL nghiệm thu</th><th className="w-[28%]">Đánh giá chất lượng / yêu cầu sửa chữa</th></tr>
        </thead>
        <tbody>
          {rows.map((l, i) => (
            <tr key={i} className="h-8">
              <td className="text-center">{i + 1}</td>
              <td>{l ? [l.name, l.spec].filter(Boolean).join(' - ') : ''}</td>
              <td className="text-center">{l?.unit}</td>
              <td className="text-right">{l ? qty(l.quantity) : ''}</td>
              <td />
              <td />
            </tr>
          ))}
        </tbody>
      </DocTable>
      <p>Kết luận: <Box>Chấp nhận nghiệm thu</Box><Box>Chấp nhận, khắc phục tồn tại trước ngày {BLANK_DATE}</Box><Box>Không chấp nhận, lý do: {SHORT_DOTS}</Box></p>
      <p>Ngày bắt đầu tính bảo hành (nếu nghiệm thu hoàn thành): {BLANK_DATE}. VERDORA đã bàn giao hướng dẫn chăm sóc, hồ sơ hoàn công.</p>
      <Signatures left={{ title: 'ĐẠI DIỆN BÊN GIAO THẦU', note: '(Ký, ghi rõ họ tên, đóng dấu)' }} right={{ title: 'ĐẠI DIỆN VERDORA', note: '(Ký, ghi rõ họ tên, đóng dấu)' }} />
      <DocFooter code="BM-KD-06" title="Biên bản nghiệm thu" />
    </>
  )
}
