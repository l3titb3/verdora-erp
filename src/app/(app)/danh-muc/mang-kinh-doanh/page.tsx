import { PLAN_LINES } from '@/lib/labels'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Badge, Card, PageHeader, RuleBadge } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, Input, Select } from '@/components/form'
import { formatVnd } from '@/lib/rules/money'
import { saveSegment } from '../actions'

export const metadata = { title: 'Mảng kinh doanh' }

export default async function SegmentsPage() {
  const user = await requireUser()
  const segments = await prisma.segment.findMany({ orderBy: { sortOrder: 'asc' } })
  const edit = can.manageSettings(user)
  return (
    <>
      <PageHeader
        title="Mảng kinh doanh và biên lợi nhuận"
        description="Biên LN gộp mục tiêu và mức sàn theo QT-KD-01 mục 3 (mức sàn thấp hơn cận dưới biên mục tiêu 10 điểm %). Mã công trình, biên LNĐG sàn theo Quy chế phân bổ lợi nhuận Điều 4, 5. Mức chi môi giới theo QC-KD-01 Điều 4."
      />
      <div className="space-y-4">
        {segments.map((s) => (
          <Card
            key={s.id}
            title={s.name}
            badge={
              <span className="flex gap-2">
                <RuleBadge />
                {s.floorMargin === null && s.contributionFloor === null && <Badge tone="orange">Chưa quy định biên sàn: báo giá trình Giám đốc</Badge>}
                {s.allocatesProfit && <Badge tone="gray">Có mã công trình từ {formatVnd(s.projectCodeMinValue)} đ</Badge>}
              </span>
            }
          >
            {edit ? (
              <ActionForm action={saveSegment.bind(null, s.id)} submitLabel="Lưu" size="sm">
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
                  <Field label="Tên mảng" className="col-span-2"><Input name="name" defaultValue={s.name} /></Field>
                  <Field label="Biên mục tiêu từ (%)"><Input name="targetMarginMin" defaultValue={s.targetMarginMin ?? ''} inputMode="decimal" /></Field>
                  <Field label="đến (%)"><Input name="targetMarginMax" defaultValue={s.targetMarginMax ?? ''} inputMode="decimal" /></Field>
                  <Field label="Biên LN gộp sàn (%)"><Input name="floorMargin" defaultValue={s.floorMargin ?? ''} inputMode="decimal" /></Field>
                  <Field label="Biên LNĐG sàn (%)" hint="Quy chế 05.1 Điều 5"><Input name="contributionFloor" defaultValue={s.contributionFloor ?? ''} inputMode="decimal" /></Field>
                  <Field label="Mức chi môi giới (%)" hint="Để trống: không áp dụng"><Input name="brokerRate" defaultValue={s.brokerRate ?? ''} inputMode="decimal" /></Field>
                  <Field label="Mức chi tái ký (%)"><Input name="brokerRenewalRate" defaultValue={s.brokerRenewalRate ?? ''} inputMode="decimal" /></Field>
                  <Field label="Đơn lớn từ (đồng, chưa VAT)" hint="Áp dụng môi giới, biên LNĐG sàn" className="col-span-2"><Input name="largeOrderMinValue" defaultValue={s.largeOrderMinValue ?? ''} inputMode="numeric" /></Field>
                  <Field label="Cấp mã công trình từ (đồng, chưa VAT)" className="col-span-2"><Input name="projectCodeMinValue" defaultValue={s.projectCodeMinValue ?? ''} inputMode="numeric" disabled={!s.allocatesProfit} /></Field>
                  <Field label="Nhóm kế hoạch (L1-L6)" hint="Kế hoạch kinh doanh 2027" className="col-span-2"><Select name="planLine" defaultValue={s.planLine ?? ''} placeholder="Chưa gán" options={Object.entries(PLAN_LINES).map(([value, label]) => ({ value, label: `${value} - ${label}` }))} /></Field>
                  <Field label="Ghi chú" className="col-span-2 xl:col-span-4"><Input name="note" defaultValue={s.note ?? ''} /></Field>
                </div>
              </ActionForm>
            ) : (
              <p className="text-sm">
                Biên LN gộp mục tiêu: {s.targetMarginMin !== null ? `${s.targetMarginMin}-${s.targetMarginMax}%` : 'chưa quy định'} · Mức sàn: {s.floorMargin !== null ? `${s.floorMargin}%` : 'chưa quy định'}
                {s.contributionFloor !== null && ` · Biên LNĐG sàn ${s.contributionFloor}%${s.largeOrderMinValue ? ` (đơn từ ${formatVnd(s.largeOrderMinValue)} đ)` : ''}`}
                {` · Mức chi môi giới: ${s.brokerRate !== null ? `${s.brokerRate}%${s.brokerRenewalRate !== null ? `, tái ký ${s.brokerRenewalRate}%` : ''}` : 'không áp dụng'}`}
              </p>
            )}
          </Card>
        ))}
      </div>
    </>
  )
}
