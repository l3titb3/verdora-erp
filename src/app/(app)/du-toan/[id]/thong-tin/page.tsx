import Link from 'next/link'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { estimateView } from '@/lib/queries/estimate-view'
import { estimateFormOptions, estimateNumberLabel } from '@/lib/queries/estimate'
import { Card, DescList, buttonClass } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, Select, Textarea } from '@/components/form'
import { EstimateFields } from '@/components/estimate-fields'
import { ScreenTitle } from '@/components/estimate-screen'
import { History } from '@/components/history'
import { formatDate, formatDateTime } from '@/lib/rules/dates'
import {
  approveEstimate,
  createQuoteFromEstimate,
  linkEstimate,
  newVersion,
  pushToBudget,
  returnEstimate,
  submitEstimate,
  updateEstimate,
} from '../../actions'

export const metadata = { title: 'Thông tin, phê duyệt dự toán' }

/** 9. Thông tin chung, phê duyệt, liên kết cơ hội, hợp đồng, in và xuất hồ sơ */
export default async function EstimateInfoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { user, base, e, canEdit } = await estimateView(id)
  const archived = !!base.archivedAt
  const canLink = !archived && (e.status === 'CHO_DUYET' || e.status === 'DA_DUYET') && can.estimate(user) && can.editEstimate(user, base)
  const linkedContract = e.contract ?? (e.quoteId ? await prisma.contract.findFirst({ where: { quoteId: e.quoteId, status: { not: 'HUY' } }, select: { id: true, number: true, title: true, projectCode: true } }) : null)
  const budget = linkedContract ? await prisma.projectBudget.findUnique({ where: { contractId: linkedContract.id }, select: { estimateId: true } }) : null
  const opts = canEdit || canLink ? await estimateFormOptions(user) : null
  const linkOpts = canLink ? opts : null

  return (
    <>
      <ScreenTitle
        no="9"
        title="Thông tin, phê duyệt, in, xuất"
        description="Thông tin chung và bảng giá áp dụng, trình duyệt, liên kết cơ hội và hợp đồng, lập báo giá, xuất hồ sơ."
        actions={
          <>
            <Link href={`/in/du-toan-chi-tiet/${id}`} className={buttonClass('secondary', 'sm')} target="_blank">In dự toán</Link>
            <a href={`/du-toan/${id}/xuat`} className={buttonClass('secondary', 'sm')}>Xuất Excel</a>
            <a href={`/du-toan/${id}/word`} className={buttonClass('secondary', 'sm')}>Xuất Word</a>
          </>
        }
      />
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card title="Thông tin chung">
            {canEdit && opts ? (
              <ActionForm action={updateEstimate.bind(null, id)} submitLabel="Lưu thông tin chung" size="sm">
                <EstimateFields d={e} {...opts} />
              </ActionForm>
            ) : (
              <DescList
                items={[
                  ['Công trình', e.title],
                  ['Dự án', e.projectName ?? '-'],
                  ['Địa điểm', e.location ?? '-'],
                  ['Khu vực', e.region ?? '-'],
                  ['Ngày lập', formatDate(e.estimateDate)],
                  ['Cơ hội', e.opportunity ? <Link key="o" className="text-brand hover:underline" href={`/co-hoi/${e.opportunity.id}`}>{e.opportunity.title}</Link> : '-'],
                  ['Hợp đồng', e.contract ? <Link key="c" className="text-brand hover:underline" href={`/hop-dong/${e.contract.id}`}>{e.contract.number}</Link> : '-'],
                  ['Bảng giá nhân công', e.laborTable?.name ?? '-'],
                  ['Bảng giá ca máy', e.machineTable?.name ?? '-'],
                  ['Bảng giá vật liệu', e.materialTable?.name ?? '-'],
                  ['Ghi chú', e.note ?? '-'],
                ]}
              />
            )}
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="Phê duyệt">
            <DescList
              items={[
                ['Người lập', `${e.createdBy.name}`],
                ['Người duyệt', e.approvedBy ? `${e.approvedBy.name}, ${formatDateTime(e.approvedAt)}` : '-'],
                ['Phiên bản trước', e.previous ? <Link key="p" className="text-brand hover:underline" href={`/du-toan/${e.previous.id}`}>{estimateNumberLabel(e.previous)}</Link> : '-'],
              ]}
            />
            <div className="mt-3 space-y-3">
              {canEdit && <ActionForm action={submitEstimate.bind(null, id)} submitLabel="Trình Giám đốc duyệt" />}
              {e.status === 'CHO_DUYET' && can.approveEstimate(user) && (
                <>
                  <ActionForm action={approveEstimate.bind(null, id)} submitLabel="Duyệt dự toán" />
                  <ActionForm action={returnEstimate.bind(null, id)} submitLabel="Trả lại" variant="danger" size="sm">
                    <Field label="Lý do trả lại"><Textarea name="reason" rows={2} /></Field>
                  </ActionForm>
                </>
              )}
              {e.status === 'DA_DUYET' && !archived && !e.next && can.estimate(user) && can.editEstimate(user, base) && (
                <ActionForm action={newVersion.bind(null, id)} submitLabel="Tạo phiên bản mới để sửa" variant="secondary" size="sm" />
              )}
            </div>
          </Card>

          {canLink && linkOpts && (
            <Card title="Liên kết cơ hội, hợp đồng">
              <ActionForm action={linkEstimate.bind(null, id)} submitLabel="Lưu liên kết" size="sm" variant="secondary">
                <p className="text-xs text-muted">Không làm thay đổi chi phí nên sửa được cả khi dự toán đã duyệt.</p>
                <Field label="Cơ hội bán hàng"><Select name="opportunityId" defaultValue={e.opportunityId ?? ''} placeholder="Không gắn" options={linkOpts.opportunities.map((o) => ({ value: o.id, label: o.label }))} /></Field>
                <Field label="Hợp đồng"><Select name="contractId" defaultValue={e.contractId ?? ''} placeholder="Không gắn" options={linkOpts.contracts.map((o) => ({ value: o.id, label: o.label }))} /></Field>
              </ActionForm>
            </Card>
          )}

          {e.status === 'DA_DUYET' && !archived && (
            <Card title="Dùng dự toán">
              <div className="space-y-3 text-sm">
                {e.quoteId ? (
                  <p>Đã lập báo giá: <Link className="font-semibold text-brand hover:underline" href={`/bao-gia/${e.quoteId}`}>xem báo giá</Link></p>
                ) : can.sell(user) ? (
                  e.opportunityId ? (
                    <ActionForm action={createQuoteFromEstimate.bind(null, id)} submitLabel="Lập báo giá nháp" variant="secondary" size="sm" confirm="Lập báo giá nháp từ dự toán này?" />
                  ) : (
                    <p className="text-muted">Gắn cơ hội bán hàng để lập báo giá.</p>
                  )
                ) : null}
                {linkedContract ? (
                  <>
                    <ActionForm action={pushToBudget.bind(null, id)} submitLabel={`Đổ chi phí vào dự toán công trình ${linkedContract.number}`} variant="secondary" size="sm" confirm="Ghi đè vật liệu, nhân công, máy của dự toán công trình bằng số của dự toán này? Giám đốc duyệt lại tại hợp đồng." />
                    {budget?.estimateId === id && linkedContract.projectCode && (
                      <p><Link className="font-semibold text-brand hover:underline" href={`/cong-trinh/${linkedContract.id}/so-sanh`}>So sánh dự toán với chi phí thực tế</Link></p>
                    )}
                  </>
                ) : (
                  <p className="text-muted">Gắn hợp đồng để đổ chi phí trực tiếp vào dự toán công trình.</p>
                )}
                <p><Link className="text-brand hover:underline" href={`/du-toan/${id}/bu-gia`}>Tính bù chênh lệch giá vật liệu</Link></p>
              </div>
            </Card>
          )}

          <Card title="Lịch sử">
            <History entity="Estimate" entityId={id} />
          </Card>
        </div>
      </div>
    </>
  )
}
