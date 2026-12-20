import { estimateView } from '@/lib/queries/estimate-view'
import { Card } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, Select } from '@/components/form'
import { ScreenTitle } from '@/components/estimate-screen'
import { EstimateLinesTable } from '@/components/estimate-lines'
import { TransportFields } from '@/components/transport-fields'
import { formatVnd } from '@/lib/rules/money'
import { addTransportLine } from '../../actions'

export const metadata = { title: 'Cước vận chuyển' }

/** 4. Cước vận chuyển vật liệu, cây đến hiện trường: thông số nhập tay, ghi nguồn (Ken chốt 19/12/2026) */
export default async function TransportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { e, lines, materials, canEdit } = await estimateView(id)
  const vc = lines.filter((l) => l.kind === 'VAN_CHUYEN')
  const vlMaterials = materials.filter((m) => m.kind === 'VL')
  return (
    <>
      <ScreenTitle no="4" title="Cước vận chuyển" description="Loại xe, cự ly, đơn giá cước biến động theo thị trường nên người lập nhập tay từng lần và ghi rõ nguồn. Thành tiền cộng vào chi phí vật liệu." />
      <Card title={`Dòng cước vận chuyển (${vc.length})`} actions={<span className="num text-sm font-semibold">{formatVnd(vc.reduce((s, l) => s + l.amountVl, 0))} đ</span>}>
        <EstimateLinesTable lines={vc} canEdit={canEdit} items={e.items} materials={vlMaterials} />
      </Card>
      {canEdit && (
        <Card title="Thêm cước vận chuyển vật liệu đến hiện trường">
          <ActionForm action={addTransportLine.bind(null, id)} submitLabel="Thêm dòng cước" size="sm">
            <p className="text-sm text-muted">
              Đơn giá cước = đơn giá trọn gói, hoặc đơn giá theo km x cự ly, hoặc giá ca xe / (tải trọng x số chuyến mỗi ca); cộng bốc xếp nếu có; làm tròn đến đồng.
            </p>
            {e.items.length > 0 && (
              <Field label="Hạng mục"><Select name="itemId" defaultValue="" placeholder="Phần chung" options={e.items.map((i) => ({ value: i.id, label: i.name }))} /></Field>
            )}
            <TransportFields materials={vlMaterials} />
          </ActionForm>
        </Card>
      )}
    </>
  )
}
