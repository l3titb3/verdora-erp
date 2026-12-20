import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { Card, DescList, Notice, PageHeader } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, FormGrid, Input } from '@/components/form'
import { formatDateTime } from '@/lib/rules/dates'
import { PROFIT_SHARE_FIELDS, type ProfitSharePolicy } from '@/lib/rules/profit-share'
import { getProfitSharePolicy } from '@/lib/queries/profit-share'
import { saveProfitSharePolicy } from '../actions'

export const metadata = { title: 'Tham số phân bổ lợi nhuận' }

type Key = keyof ProfitSharePolicy

/** Tham số phân bổ lợi nhuận theo Quy chế 05.1 và mô hình 05.3 (sheet "Tham so"); Giám đốc sửa khi HĐTV sửa đổi quy chế */
export default async function ProfitSharePolicyPage() {
  const user = await requireUser()
  if (!can.viewProfitShare(user)) redirect('/')
  const policy = await getProfitSharePolicy()
  const fields = Object.entries(PROFIT_SHARE_FIELDS) as Array<[Key, (typeof PROFIT_SHARE_FIELDS)[Key]]>
  return (
    <>
      <PageHeader
        title="Tham số phân bổ lợi nhuận"
        back={{ href: '/quy-hieu-qua', label: 'Quỹ hiệu quả quý' }}
        description={`Theo Quy chế phân bổ lợi nhuận 05.1 và mô hình 05.3 (sheet "Tham so"). Cập nhật lần cuối ${formatDateTime(policy.updatedAt)}.`}
      />
      <div className="mb-4">
        <Notice tone="amber">Sửa đổi, bổ sung Quy chế do HĐTV quyết định (05.1 Điều 13). Chỉ sửa tham số sau khi có nghị quyết HĐTV. Quỹ quý đã lập lưu lại tham số tại thời điểm tính.</Notice>
      </div>
      {can.manageSettings(user) ? (
        <Card title="Tham số">
          <ActionForm action={saveProfitSharePolicy} submitLabel="Lưu tham số" key={policy.updatedAt.toISOString()}>
            <FormGrid>
              {fields.map(([k, f]) => (
                <Field key={k} label={f.label} hint={f.source}>
                  <Input name={k} defaultValue={policy[k].toLocaleString('vi-VN')} inputMode="decimal" />
                </Field>
              ))}
            </FormGrid>
          </ActionForm>
        </Card>
      ) : (
        <Card title="Tham số">
          <DescList items={fields.map(([k, f]) => [`${f.label} (${f.source})`, policy[k].toLocaleString('vi-VN')])} />
        </Card>
      )}
    </>
  )
}
