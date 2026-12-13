import { Box, DocFooter, DocTable, FormHeader, FormTitle, SHORT_DOTS, Signatures } from '@/components/doc-header'
import { contractForPrint, projectLabel } from '@/lib/queries/contract-print'

export const metadata = { title: 'Biên bản xác nhận khối lượng phát sinh' }

/** BM-KD-05 Biên bản xác nhận khối lượng phát sinh: điền sẵn công trình, số hợp đồng; nội dung phát sinh ghi tay */
export default async function ExtraWorkPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { company, contract: c } = await contractForPrint(id)
  return (
    <>
      <FormHeader company={company} />
      <FormTitle>BIÊN BẢN XÁC NHẬN KHỐI LƯỢNG PHÁT SINH</FormTitle>
      <p>Công trình: <b>{projectLabel(c)}</b>&nbsp;&nbsp; Hợp đồng số: {c.number}&nbsp;&nbsp; Ngày: ..... /..... /20.....</p>
      <p>
        Lý do phát sinh: <Box>Chủ đầu tư thay đổi yêu cầu</Box><Box>Hiện trạng khác hồ sơ</Box><Box>Bổ sung hạng mục</Box><Box>Khác: {SHORT_DOTS}</Box>
      </p>
      <DocTable>
        <thead>
          <tr className="text-center"><th className="w-10">STT</th><th>Nội dung phát sinh</th><th className="w-14">ĐVT</th><th className="w-16">KL tăng</th><th className="w-16">KL giảm</th><th className="w-24">Đơn giá</th><th className="w-28">Thành tiền</th></tr>
        </thead>
        <tbody>
          {[1, 2].map((n) => (
            <tr key={n} className="h-8"><td className="text-center">{n}</td><td /><td /><td /><td /><td /><td /></tr>
          ))}
          <tr><td colSpan={6} className="font-bold">Tổng giá trị phát sinh</td><td /></tr>
        </tbody>
      </DocTable>
      <p>Ảnh hưởng tiến độ: ......... ngày. Hai bên thống nhất khối lượng, giá trị phát sinh trên là cơ sở lập phụ lục hợp đồng và thanh toán. Bên nhận thầu chỉ thực hiện sau khi biên bản được ký.</p>
      <Signatures left={{ title: 'ĐẠI DIỆN BÊN GIAO THẦU' }} right={{ title: 'ĐẠI DIỆN VERDORA' }} />
      <DocFooter code="BM-KD-05" title="Biên bản xác nhận khối lượng phát sinh" />
    </>
  )
}
