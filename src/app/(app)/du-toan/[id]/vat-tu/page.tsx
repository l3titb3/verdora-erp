import Link from 'next/link'
import { estimateView } from '@/lib/queries/estimate-view'
import { Card, Table, Td, Th, buttonClass } from '@/components/ui'
import { ScreenTitle } from '@/components/estimate-screen'
import { formatVnd } from '@/lib/rules/money'
import { KIND_LABEL } from '@/lib/rules/estimate'

export const metadata = { title: 'Vật tư, cây giống, bù giá' }

const qtyFmt = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 4 })

/** 3. Tổng hợp vật tư, cây giống, nhân công, máy của cả công trình; bù giá vật liệu ở màn hình riêng */
export default async function MaterialsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { e, materials } = await estimateView(id)
  const groups = (['VL', 'NC', 'MAY'] as const).map((k) => ({ k, rows: materials.filter((m) => m.kind === k) }))
  return (
    <>
      <ScreenTitle
        no="3"
        title="Vật tư, cây giống, bù giá"
        description={`Tổng hợp khối lượng hao phí của cả công trình. Giá vật liệu theo: ${e.materialTable?.name ?? 'chưa chọn bảng giá vật liệu'}; cây, cỏ theo báo giá nhà cung cấp từng dòng.`}
        actions={e.status === 'DA_DUYET' ? <Link className={buttonClass('secondary', 'sm')} href={`/du-toan/${id}/bu-gia`}>Tính bù chênh lệch giá vật liệu</Link> : undefined}
      />
      {groups.map((g) => (
        <Card key={g.k} title={`${KIND_LABEL[g.k]} (${g.rows.length})`} actions={<span className="num text-sm font-semibold">{formatVnd(g.rows.reduce((s, m) => s + m.amount, 0))} đ</span>}>
          {g.rows.length ? (
            <Table>
              <thead><tr><Th>Mã</Th><Th>Tên</Th><Th>ĐVT</Th><Th className="text-right">Khối lượng</Th><Th className="text-right">Đơn giá</Th><Th className="text-right">Thành tiền</Th></tr></thead>
              <tbody>
                {g.rows.map((m) => (
                  <tr key={`${m.code}${m.price}`} className="border-t border-line">
                    <Td className="text-sm">{m.code}</Td><Td className="text-sm">{m.name}</Td><Td className="text-sm">{m.unit}</Td>
                    <Td className="num text-right">{qtyFmt(m.quantity)}</Td>
                    <Td className={m.price === null ? 'text-right font-semibold text-red-700' : 'num text-right'}>{m.price === null ? 'Chưa có giá' : formatVnd(m.price)}</Td>
                    <Td className="num text-right">{formatVnd(m.amount)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <p className="text-sm text-muted">Không có.</p>
          )}
        </Card>
      ))}
      <p className="text-xs text-muted">
        Không gồm thành phần tính theo % (vật liệu khác, máy khác) và dòng cước vận chuyển; cộng bảng này có thể lệch vài đồng so với tổng các dòng do làm tròn từng dòng.
        Bù chênh lệch giá chỉ dùng khi hợp đồng có điều khoản điều chỉnh giá, mở được khi dự toán đã duyệt.
      </p>
    </>
  )
}
