import { notFound, redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { Badge, ButtonLink, Card, DescList, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Checkbox, Field, Input, Select, Textarea } from '@/components/form'
import { formatDateTime } from '@/lib/rules/dates'
import { checkItems, KPI_KIND_LABEL, KPI_KINDS, kpiGrade } from '@/lib/rules/kpi'
import { personalCoef } from '@/lib/rules/payroll'
import { getPayrollPolicy } from '@/lib/queries/payroll'
import { asKind, KPI_STATUS, loadKpiSheet, sheetScore } from '@/lib/queries/kpi'
import { approveKpiSheet, assignKpiSheet, deleteKpiSheet, reopenKpiSheet, saveKpiActuals, saveKpiItems } from '../actions'

export const metadata = { title: 'Phiếu KPI' }

const n = (v: number | null | undefined) => (v === null || v === undefined ? '' : v.toLocaleString('vi-VN', { maximumFractionDigits: 4 }))
const kindOptions = KPI_KINDS.map((k) => ({ value: k, label: KPI_KIND_LABEL[k] }))

/** Phiếu giao và đánh giá KPI cá nhân tháng (02.5 Điều 2, 3, 5, 12; 02.9 phiếu KPI_xx) */
export default async function KpiSheetPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  if (!can.viewHr(user)) redirect('/')
  const { id } = await params
  const [sheet, policy] = await Promise.all([loadKpiSheet(id), getPayrollPolicy()])
  if (!sheet) notFound()
  const hr = can.manageHr(user)
  const decide = can.decideKpi(user, sheet)
  const decider = sheet.forDirector ? 'Chủ tịch HĐTV' : 'Giám đốc'
  const [y, m] = sheet.month.split('-')
  const live = sheetScore(sheet.items, policy.kpiCapPct)
  const check = checkItems(sheet.items.map((i) => ({ ...i, kind: asKind(i.kind) })))
  const status = KPI_STATUS[sheet.status] ?? { label: sheet.status, tone: 'gray' as const }
  // Soạn chỉ tiêu: các dòng hiện có và 02 dòng trống để thêm
  const editRows = [...sheet.items.map((i) => ({ ...i })), ...Array.from({ length: Math.max(2, 7 - sheet.items.length) }, () => null)].slice(0, 10)

  return (
    <>
      <PageHeader
        title={`Phiếu KPI tháng ${m}/${y}: ${sheet.employee.fullName}`}
        back={{ href: `/kpi?thang=${sheet.month}`, label: 'KPI cá nhân' }}
        description={`${sheet.positionName} · ${sheet.template ? `Bộ chỉ tiêu ${sheet.template.code} - ${sheet.template.name}` : 'Bộ chỉ tiêu tự xây dựng'} · Người giao, duyệt: ${decider}`}
        actions={<ButtonLink href={`/in/phieu-kpi/${sheet.id}`} variant="secondary">In phiếu</ButtonLink>}
      />
      <Card title="Thông tin phiếu" badge={<Badge tone={status.tone}>{status.label}</Badge>} className="mb-6">
        <DescList
          items={[
            ['Lập', `${sheet.createdBy.name}, ${formatDateTime(sheet.createdAt)}`],
            ['Giao chỉ tiêu', sheet.assignedAt ? `${sheet.assignedBy?.name}, ${formatDateTime(sheet.assignedAt)}` : null],
            ['Duyệt kết quả', sheet.approvedAt ? `${sheet.approvedBy?.name}, ${formatDateTime(sheet.approvedAt)}` : null],
            ['Điểm phiếu', sheet.status === 'NHAP' ? null : live.total.toLocaleString('vi-VN')],
            [
              'Điểm KPI cá nhân',
              sheet.score !== null
                ? `${sheet.score.toLocaleString('vi-VN')} · ${sheet.grade} - ${kpiGrade(sheet.score).label} · hệ số ${personalCoef(sheet.score, sheet.disciplined || sheet.safetyIncident, policy).toLocaleString('vi-VN')}`
                : sheet.boardComposite
                  ? 'Khi duyệt: 70% điểm phiếu + 30% điểm KPI Giám đốc tháng (02.5 Điều 6a)'
                  : null,
            ],
            ['Kỷ luật, sự cố an toàn', sheet.disciplined || sheet.safetyIncident ? [sheet.disciplined && 'Bị kỷ luật trong tháng', sheet.safetyIncident && 'Chịu trách nhiệm sự cố an toàn lao động'].filter(Boolean).join('; ') : 'Không'],
            ['Ghi chú', sheet.note],
          ]}
        />
      </Card>

      {check.warnings.length > 0 && sheet.status !== 'DA_DUYET' && (
        <div className="mb-4"><Notice tone="amber">{check.warnings.join('. ')}. {decider} quyết định khi giao chỉ tiêu (02.5 Điều 2).</Notice></div>
      )}

      {sheet.status === 'NHAP' && hr ? (
        <Card title="Soạn chỉ tiêu" className="mb-6">
          <p className="mb-3 text-sm text-muted">
            Mỗi vị trí từ 04 đến 06 chỉ tiêu, mỗi chỉ tiêu tối thiểu 10%, tổng trọng số 100%, định tính tối đa 30% (02.5 Điều 2). Chỉ tiêu Đạt / Không đạt và định tính không cần kế hoạch.
            Tỷ lệ nhập dạng số thập phân (ví dụ 0,1 là 10%). Xóa tên chỉ tiêu để bỏ dòng.
          </p>
          <ActionForm action={saveKpiItems.bind(null, sheet.id)} submitLabel="Lưu chỉ tiêu" size="sm" key={sheet.updatedAt.toISOString()}>
            <Table>
              <thead>
                <tr><Th>Chỉ tiêu</Th><Th>Loại</Th><Th>Trọng số (%)</Th><Th>Kế hoạch</Th><Th>Nguồn số liệu</Th></tr>
              </thead>
              <tbody>
                {editRows.map((r, i) => (
                  <tr key={r?.id ?? `new-${i}`} className="border-t border-line align-top">
                    <Td><Input name={`name-${i}`} aria-label={`Chỉ tiêu ${i + 1}`} defaultValue={r?.name ?? ''} className="min-w-72" /></Td>
                    <Td><Select name={`kind-${i}`} aria-label={`Loại ${i + 1}`} defaultValue={r?.kind ?? 'CAO'} options={kindOptions} /></Td>
                    <Td><Input name={`weight-${i}`} aria-label={`Trọng số ${i + 1}`} inputMode="decimal" defaultValue={r?.weightPct ?? ''} className="w-20" /></Td>
                    <Td><Input name={`plan-${i}`} aria-label={`Kế hoạch ${i + 1}`} inputMode="decimal" defaultValue={n(r?.plan)} className="w-36" /></Td>
                    <Td><Input name={`evidence-${i}`} aria-label={`Nguồn số liệu ${i + 1}`} defaultValue={r?.evidence ?? ''} /></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Field label="Ghi chú"><Textarea name="note" rows={2} defaultValue={sheet.note ?? ''} /></Field>
          </ActionForm>
        </Card>
      ) : (
        <Card title="Chỉ tiêu và kết quả" className="mb-6">
          {sheet.status === 'DA_GIAO' && hr ? (
            <ActionForm action={saveKpiActuals.bind(null, sheet.id)} submitLabel="Lưu kết quả" size="sm" key={sheet.updatedAt.toISOString()}>
              <ItemsTable items={sheet.items} live={live} editable />
              <div className="flex flex-wrap gap-6">
                <Checkbox name="disciplined" defaultChecked={sheet.disciplined} label="Bị xử lý kỷ luật lao động trong tháng (02.5 Điều 5.1)" />
                <Checkbox name="safetyIncident" defaultChecked={sheet.safetyIncident} label="Chịu trách nhiệm trực tiếp sự cố an toàn lao động (02.5 Điều 5.2)" />
              </div>
              <Field label="Ghi chú"><Textarea name="note" rows={2} defaultValue={sheet.note ?? ''} /></Field>
            </ActionForm>
          ) : (
            <ItemsTable items={sheet.items} live={live} />
          )}
        </Card>
      )}

      {decide && (
        <Card title={`${decider} giao chỉ tiêu, duyệt kết quả`}>
          {sheet.status === 'NHAP' && (
            check.errors.length ? <p className="text-sm text-red-700">Chưa giao được: {check.errors.join('; ')}.</p> : <ActionForm action={assignKpiSheet.bind(null, sheet.id)} submitLabel="Giao chỉ tiêu" size="sm" confirm="Giao bộ chỉ tiêu này? Sau khi giao không sửa kế hoạch." />
          )}
          {sheet.status === 'DA_GIAO' && <ActionForm action={approveKpiSheet.bind(null, sheet.id)} submitLabel="Duyệt kết quả" size="sm" confirm="Duyệt và công bố kết quả KPI?" />}
          {sheet.status !== 'NHAP' && (
            <ActionForm action={reopenKpiSheet.bind(null, sheet.id)} submitLabel={sheet.status === 'DA_DUYET' ? 'Mở lại kết quả' : 'Trả về soạn chỉ tiêu'} size="sm" variant="danger" className="mt-4">
              <Field label="Lý do" required><Input name="reason" required /></Field>
            </ActionForm>
          )}
        </Card>
      )}
      {hr && sheet.status === 'NHAP' && (
        <div className="mt-6"><ActionForm action={deleteKpiSheet.bind(null, sheet.id)} submitLabel="Xóa phiếu đang soạn" size="sm" variant="ghost" confirm="Xóa phiếu này?" /></div>
      )}
    </>
  )
}

type Item = { id: string; name: string; kind: string; weightPct: number; plan: number | null; actual: number | null; evidence: string | null }

function ItemsTable({ items, live, editable }: { items: Item[]; live: ReturnType<typeof sheetScore>; editable?: boolean }) {
  return (
    <Table>
      <thead>
        <tr>
          <Th>STT</Th><Th>Chỉ tiêu</Th><Th>Loại</Th><Th className="text-right">Trọng số</Th><Th className="text-right">Kế hoạch</Th><Th>Thực hiện</Th><Th className="text-right">Tỷ lệ</Th><Th className="text-right">Điểm</Th>
        </tr>
      </thead>
      <tbody>
        {items.map((i, k) => {
          const kind = asKind(i.kind)
          const hint = kind === 'DAT' ? '1 đạt, 0 không đạt' : kind === 'DINH_TINH' ? 'điểm 1 - 5' : undefined
          return (
            <tr key={i.id} className="border-t border-line align-top">
              <Td>{k + 1}</Td>
              <Td>{i.name}{i.evidence && !editable && <div className="text-xs text-muted">{i.evidence}</div>}</Td>
              <Td className="text-sm">{KPI_KIND_LABEL[kind]}</Td>
              <Td className="num text-right">{i.weightPct.toLocaleString('vi-VN')}%</Td>
              <Td className="num text-right">{kind === 'DAT' || kind === 'DINH_TINH' ? '-' : n(i.plan)}</Td>
              <Td>
                {editable ? (
                  <div className="space-y-1">
                    <Input name={`actual-${i.id}`} aria-label={`Thực hiện ${i.name}`} inputMode="decimal" defaultValue={n(i.actual)} placeholder={hint} className="w-36" />
                    <Input name={`evidence-${i.id}`} aria-label={`Bằng chứng ${i.name}`} defaultValue={i.evidence ?? ''} placeholder="Nguồn số liệu, bằng chứng" />
                  </div>
                ) : (
                  <span className="num">{n(i.actual) || '-'}</span>
                )}
              </Td>
              <Td className="num text-right">{i.actual === null ? '-' : `${live.rows[k].rate.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`}</Td>
              <Td className="num text-right">{i.actual === null ? '-' : live.rows[k].points.toLocaleString('vi-VN')}</Td>
            </tr>
          )
        })}
        <tr className="border-t-2 border-line font-semibold">
          <Td /><Td>Tổng</Td><Td /><Td className="num text-right">{items.reduce((s, i) => s + i.weightPct, 0).toLocaleString('vi-VN')}%</Td><Td /><Td /><Td /><Td className="num text-right">{live.total.toLocaleString('vi-VN')}</Td>
        </tr>
      </tbody>
    </Table>
  )
}
