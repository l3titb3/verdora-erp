import Link from 'next/link'
import { requireUser } from '@/lib/auth'
import { getCompany } from '@/lib/settings'
import { visibleEstimate } from '@/lib/queries/access'
import { estimateAdjustment, estimateNumberLabel, loadEstimate } from '@/lib/queries/estimate'
import { Card, Notice, PageHeader, Table, Td, Th, buttonClass } from '@/components/ui'
import { formatDate } from '@/lib/rules/dates'
import { formatVnd } from '@/lib/rules/money'

export const metadata = { title: 'Bù chênh lệch giá vật liệu' }

const q4 = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 4 })

/** Bảng tính bù chênh lệch giá vật liệu: giá trong dự toán so với bảng giá vật liệu mới đã duyệt */
export default async function PriceAdjustmentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ bang?: string }> }) {
  const { id } = await params
  const { bang } = await searchParams
  const user = await requireUser()
  await visibleEstimate(user, id)
  const [e, company] = await Promise.all([loadEstimate(id), getCompany()])
  const { tables, table, result } = await estimateAdjustment(e, company.estimatePriceStaleMonths, bang)
  const options = tables.filter((t) => t.id !== e.materialTableId)

  return (
    <>
      <PageHeader
        title="Bù chênh lệch giá vật liệu"
        back={{ href: `/du-toan/${id}`, label: `Dự toán ${estimateNumberLabel(e)}` }}
        description={`${e.title}. Giá trong dự toán: ${e.materialTable?.name ?? 'chưa chọn bảng giá vật liệu'}${e.materialTable ? ` (áp dụng ${formatDate(e.materialTable.effectiveDate)})` : ''}.`}
        actions={table ? <a className={buttonClass('secondary', 'sm')} href={`/du-toan/${id}/bu-gia/xuat?bang=${table.id}`}>Xuất Excel</a> : undefined}
      />
      <div className="mb-4">
        <Notice tone="amber">
          Chỉ dùng khi hợp đồng có điều khoản điều chỉnh giá. Cách tính: khối lượng vật liệu của dự toán × (giá bảng mới - giá trong dự toán), giá chưa VAT, làm tròn đến đồng từng dòng.
          Khối lượng là toàn bộ dự toán; khi thanh toán theo đợt cần tính theo khối lượng thực hiện của đợt.
        </Notice>
      </div>
      <Card title="Chọn bảng giá vật liệu mới">
        {options.length ? (
          <form className="flex flex-wrap items-end gap-2" method="get">
            <select name="bang" defaultValue={table?.id ?? ''} className="rounded-lg border border-line px-3 py-2 text-sm">
              <option value="">Chọn bảng giá đã duyệt</option>
              {options.map((t) => (
                <option key={t.id} value={t.id}>{`${t.name} (áp dụng ${formatDate(t.effectiveDate)})${t.isTest ? ' · THỬ NGHIỆM' : ''}`}</option>
              ))}
            </select>
            <button className={buttonClass('primary', 'sm')} type="submit">Tính bù giá</button>
          </form>
        ) : (
          <p className="text-sm text-muted">Chưa có bảng giá vật liệu đã duyệt nào khác bảng đang dùng trong dự toán. Nhập tại <Link className="text-brand underline" href="/du-toan/danh-muc?tab=bang-gia">Định mức, bảng giá</Link>.</p>
        )}
      </Card>

      {table && result && (
        <div className="mt-4 space-y-4">
          {table.isTest && <Notice tone="amber">Bảng giá thử nghiệm, chỉ để kiểm tra phần mềm.</Notice>}
          <Card title={`Bù giá theo ${table.name}`}>
            {result.rows.length ? (
              <Table>
                <thead>
                  <tr><Th>STT</Th><Th>Mã</Th><Th>Vật liệu</Th><Th>ĐVT</Th><Th className="text-right">Khối lượng</Th><Th className="text-right">Giá dự toán</Th><Th className="text-right">Giá mới</Th><Th className="text-right">Chênh lệch đơn giá</Th><Th className="text-right">Thành tiền chênh lệch</Th></tr>
                </thead>
                <tbody>
                  {result.rows.map((r, i) => (
                    <tr key={`${r.code}${r.oldPrice}`} className="border-t border-line">
                      <Td>{i + 1}</Td><Td>{r.code}</Td><Td>{r.name}</Td><Td>{r.unit}</Td>
                      <Td className="num text-right">{q4(r.quantity)}</Td><Td className="num text-right">{formatVnd(r.oldPrice)}</Td><Td className="num text-right">{formatVnd(r.newPrice)}</Td>
                      <Td className="num text-right">{formatVnd(r.diffUnit)}</Td><Td className="num text-right">{formatVnd(r.diffAmount)}</Td>
                    </tr>
                  ))}
                  <tr className="border-t border-line"><Td colSpan={8}>Cộng tăng</Td><Td className="num text-right">{formatVnd(result.increase)}</Td></tr>
                  <tr className="border-t border-line"><Td colSpan={8}>Cộng giảm</Td><Td className="num text-right">{formatVnd(result.decrease)}</Td></tr>
                  <tr className="border-t border-line font-semibold"><Td colSpan={8}>Chênh lệch bù (+) / trừ (-), chưa VAT</Td><Td className="num text-right">{formatVnd(result.total)}</Td></tr>
                </tbody>
              </Table>
            ) : (
              <p className="text-sm text-muted">Không có vật liệu nào có giá ở cả dự toán và bảng giá mới.</p>
            )}
          </Card>
          {(result.notInNew.length > 0 || result.noOldPrice.length > 0) && (
            <Card title="Vật liệu không tính bù">
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {result.notInNew.map((m) => <li key={`n${m.code}${m.price}`}>{m.code} - {m.name}: không có trong bảng giá mới (cây, cỏ theo báo giá nhà cung cấp thường thuộc nhóm này)</li>)}
                {result.noOldPrice.map((m) => <li key={`o${m.code}`}>{m.code} - {m.name}: dự toán chưa có giá</li>)}
              </ul>
            </Card>
          )}
        </div>
      )}
    </>
  )
}
