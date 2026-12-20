import { notFound, redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { Badge, Card, DescList, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Checkbox, Field, FormGrid, Input, Select, Textarea } from '@/components/form'
import { EmployeeFields } from '@/components/employee-fields'
import { formatDate, toInputDate, todayVN } from '@/lib/rules/dates'
import { formatVnd } from '@/lib/rules/money'
import {
  DEPARTMENT_LABEL,
  effectiveTerms,
  employeeNoticeText,
  fixedTermCount,
  LABOR_KIND_LABEL,
  LABOR_KINDS,
  laborAlerts,
  laborSigner,
  PROBATION_LEVEL_LABEL,
  TERMINATION_REASON_LABEL,
  type LaborKind,
} from '@/lib/rules/labor'
import { toLaborDoc } from '@/lib/queries/hr'
import { createLaborContract, deleteLaborDraft, signLaborContract, terminateLaborContract, updateEmployee } from '../actions'

export const metadata = { title: 'Hồ sơ nhân viên' }

const STATUS: Record<string, { label: string; tone: 'gray' | 'green' | 'orange' }> = {
  NHAP: { label: 'Nháp, chờ ký', tone: 'orange' },
  DA_KY: { label: 'Đã ký', tone: 'green' },
  CHAM_DUT: { label: 'Đã chấm dứt', tone: 'gray' },
}
const ALERT_TONE = { red: 'red', amber: 'amber', blue: 'indigo' } as const

export default async function EmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  if (!can.viewHr(user)) redirect('/')
  const { id } = await params
  const e = await prisma.employee.findUnique({
    where: { id },
    include: {
      position: { include: { grade: true } },
      user: { select: { name: true, email: true } },
      contracts: { orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }], include: { position: true, signedBy: { select: { name: true } }, createdBy: { select: { name: true } } } },
    },
  })
  if (!e) notFound()
  const today = todayVN()
  const [company, positions, users] = await Promise.all([
    getCompany(),
    prisma.jobPosition.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' }, include: { grade: true } }),
    prisma.user.findMany({ where: { active: true, OR: [{ employee: null }, { employee: { id } }] }, orderBy: { name: 'asc' }, select: { id: true, name: true, email: true } }),
  ])
  const docs = e.contracts.map(toLaborDoc)
  const current = effectiveTerms(docs, today)
  const left = !!e.leftDate && e.leftDate < today
  const maxStep = current ? positions.find((p) => p.gradeCode === current.gradeCode)?.grade.steps.length ?? null : null
  const alerts = left ? [] : laborAlerts(docs, today, company.laborWarnDays, maxStep)
  const manage = can.manageHr(user)
  const fixed = fixedTermCount(docs)
  const signerRule = laborSigner(e.positionId, e.relatedToMember)

  return (
    <>
      <PageHeader
        title={e.fullName}
        back={{ href: '/nhan-su', label: 'Nhân sự' }}
        description={`${e.code} · ${e.position.name} · ${DEPARTMENT_LABEL[e.position.department] ?? e.position.department}${left ? ` · đã nghỉ việc từ ${formatDate(e.leftDate)}` : ''}`}
      />
      {alerts.length > 0 && (
        <div className="mb-4 space-y-2">
          {alerts.map((a) => <Notice key={a.text} tone={ALERT_TONE[a.level]}>{a.text}</Notice>)}
        </div>
      )}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card title="Hợp đồng đang hiệu lực" className="xl:col-span-1">
          {current ? (
            <DescList
              items={[
                ['Loại', LABOR_KIND_LABEL[current.kind]],
                ['Thời hạn', `${formatDate(current.startDate)} - ${current.endDate ? formatDate(current.endDate) : 'không xác định thời hạn'}`],
                ['Nhóm, bậc', `${current.gradeCode}, bậc ${current.step}`],
                ['Lương HĐLĐ', `${formatVnd(current.salary)} đ/tháng${current.kind === 'THU_VIEC' ? ' (85% lương công việc)' : ''}`],
                ['Phụ cấp lương', current.allowance ? `${formatVnd(current.allowance)} đ/tháng` : 'Không (02.4 Điều 5)'],
                ['Báo trước khi NLĐ đơn phương chấm dứt', employeeNoticeText(current)],
                ['HĐ xác định thời hạn đã ký', `${fixed}/2 (khoản 2 Điều 20 BLLĐ)`],
              ]}
            />
          ) : (
            <p className="text-sm text-muted">Chưa có hợp đồng đã ký đang hiệu lực.</p>
          )}
        </Card>
        <Card title="Hồ sơ" className="xl:col-span-2">
          {manage ? (
            <ActionForm action={updateEmployee.bind(null, id)} submitLabel="Lưu hồ sơ" size="sm">
              <EmployeeFields employee={e} positions={positions} users={users} />
            </ActionForm>
          ) : (
            <DescList items={[['Ngày vào làm', formatDate(e.startDate)], ['Giới tính', e.gender === 'NAM' ? 'Nam' : e.gender === 'NU' ? 'Nữ' : null], ['Ngày sinh', formatDate(e.birthDate)], ['Điện thoại', e.phone], ['Tài khoản', e.user ? `${e.user.name} (${e.user.email})` : null], ['Người có liên quan của thành viên', e.relatedToMember ? 'Có' : 'Không'], ['Người phụ thuộc (thuế TNCN)', String(e.dependents)], ['Cam kết thu nhập (không khấu trừ 10%)', e.taxCommitment ? 'Đã nộp' : 'Chưa nộp'], ['Ghi chú', e.note]]} />
          )}
        </Card>
      </div>

      <Card title="Hợp đồng, phụ lục" className="mt-6">
        {e.contracts.length ? (
          <Table>
            <thead>
              <tr><Th>Số, loại</Th><Th>Thời hạn</Th><Th>Chức danh, nhóm bậc</Th><Th className="text-right">Lương</Th><Th>Tình trạng</Th><Th /></tr>
            </thead>
            <tbody>
              {e.contracts.map((c) => {
                const rule = laborSigner(c.positionId, e.relatedToMember)
                return (
                  <tr key={c.id} className="border-t border-line align-top">
                    <Td>
                      <div className="font-semibold">{c.number}</div>
                      <div className="text-xs text-muted">{LABOR_KIND_LABEL[c.kind as LaborKind]}</div>
                      {c.projectCode && <div className="text-xs text-muted">Công trình {c.projectCode}</div>}
                    </Td>
                    <Td className="text-sm">
                      {formatDate(c.startDate)} - {c.kind === 'PHU_LUC' ? 'theo hợp đồng' : c.endDate ? formatDate(c.endDate) : 'không thời hạn'}
                      {c.terminatedAt && <div className="text-xs text-muted">Chấm dứt {formatDate(c.terminatedAt)}: {TERMINATION_REASON_LABEL[c.terminationReason as keyof typeof TERMINATION_REASON_LABEL] ?? c.terminationReason}</div>}
                    </Td>
                    <Td className="text-sm">{c.position.name}<div className="text-xs text-muted">{c.gradeCode}, bậc {c.step}</div></Td>
                    <Td className="num text-right">{formatVnd(c.salary)}{c.allowance ? <div className="text-xs text-muted">PC {formatVnd(c.allowance)}</div> : null}</Td>
                    <Td className="text-sm">
                      <Badge tone={STATUS[c.status]?.tone ?? 'gray'}>{STATUS[c.status]?.label ?? c.status}</Badge>
                      {c.signedAt && <div className="text-xs text-muted">Ký {formatDate(c.signedAt)}{c.signedBy ? `, ${c.signedBy.name} ghi nhận` : ''}</div>}
                      {c.hdtvResolution && <div className="text-xs text-muted">NQ HĐTV {c.hdtvResolution}</div>}
                    </Td>
                    <Td className="min-w-64">
                      {c.status === 'NHAP' && (
                        <>
                          <p className="mb-2 text-xs text-muted">{rule.basis}.</p>
                          {can.signLabor(user, rule.signer) ? (
                            <ActionForm action={signLaborContract.bind(null, c.id)} submitLabel="Ghi nhận đã ký" size="sm">
                              <Field label="Ngày ký"><Input name="signedAt" type="date" defaultValue={toInputDate(today)} /></Field>
                              {rule.needsResolution && <Field label="Số nghị quyết, quyết định HĐTV" required><Input name="hdtvResolution" defaultValue={c.hdtvResolution ?? ''} /></Field>}
                            </ActionForm>
                          ) : (
                            <p className="text-xs text-amber-700">Chờ {rule.signer === 'CHU_TICH_HDTV' ? 'Chủ tịch HĐTV' : 'Giám đốc'} ghi nhận ký.</p>
                          )}
                          {manage && <ActionForm action={deleteLaborDraft.bind(null, c.id)} submitLabel="Xóa bản nháp" size="sm" variant="ghost" className="mt-2" confirm="Xóa bản nháp hợp đồng?" />}
                        </>
                      )}
                      {c.status === 'DA_KY' && c.kind !== 'PHU_LUC' && manage && (
                        <details>
                          <summary className="cursor-pointer text-sm text-brand">Chấm dứt hợp đồng</summary>
                          <ActionForm action={terminateLaborContract.bind(null, c.id)} submitLabel="Ghi nhận chấm dứt" size="sm" variant="danger" className="mt-2">
                            <Field label="Ngày làm việc cuối cùng" required><Input name="terminatedAt" type="date" defaultValue={toInputDate(c.endDate && c.endDate < today ? c.endDate : today)} /></Field>
                            <Field label="Lý do" required>
                              <Select name="terminationReason" required defaultValue="" placeholder="Chọn" options={Object.entries(TERMINATION_REASON_LABEL).map(([value, label]) => ({ value, label }))} />
                            </Field>
                            <Field label="Ghi chú"><Textarea name="note" rows={2} /></Field>
                            <Checkbox name="leave" label="Nhân viên nghỉ việc từ ngày này" />
                          </ActionForm>
                        </details>
                      )}
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        ) : (
          <p className="text-sm text-muted">Chưa có hợp đồng.</p>
        )}
      </Card>

      {manage && !left && (
        <Card title="Soạn hợp đồng, phụ lục" className="mt-6">
          <ActionForm action={createLaborContract.bind(null, id)} submitLabel="Lưu bản nháp">
            <FormGrid>
              <Field label="Loại văn bản" required>
                <Select name="kind" required defaultValue="" placeholder="Chọn" options={LABOR_KINDS.map((k) => ({ value: k, label: LABOR_KIND_LABEL[k] }))} />
              </Field>
              <Field label="Chức danh" hint="Nhóm thang lương theo chức danh (02.4 Điều 3b)">
                <Select name="positionId" defaultValue={e.positionId} options={positions.map((p) => ({ value: p.id, label: `${p.name} (${p.gradeCode}: ${p.grade.steps.length} bậc, bậc 1 ${formatVnd(p.grade.steps[0])} đ)` }))} />
              </Field>
              <Field label="Bậc lương" required hint="Người mới: bậc 1, hoặc cao hơn khi có kinh nghiệm phù hợp (02.4 Điều 4.1)"><Input name="step" inputMode="numeric" defaultValue={current?.step ?? 1} required /></Field>
              <Field label="Ngày bắt đầu (phụ lục: ngày có hiệu lực)" required><Input name="startDate" type="date" required /></Field>
              <Field label="Ngày kết thúc" hint="Hợp đồng thử việc, xác định thời hạn, theo công trình"><Input name="endDate" type="date" /></Field>
              <Field label="Thử việc: loại công việc">
                <Select name="probationLevel" defaultValue="" placeholder="Không phải thử việc" options={Object.entries(PROBATION_LEVEL_LABEL).map(([value, label]) => ({ value, label }))} />
              </Field>
              <Field label="Mã công trình" hint="Hợp đồng theo công trình (HĐ-NS-01A)"><Input name="projectCode" /></Field>
              <Field label="Phụ cấp lương (đồng/tháng)" hint="Chỉ khi pháp luật bắt buộc (02.4 Điều 5)"><Input name="allowance" inputMode="numeric" defaultValue="0" /></Field>
              {signerRule.needsResolution && <Field label="Số nghị quyết, quyết định HĐTV" hint={signerRule.basis}><Input name="hdtvResolution" /></Field>}
            </FormGrid>
            <Field label="Ghi chú"><Textarea name="note" rows={2} /></Field>
            <p className="text-xs text-muted">
              Lương ghi trên hợp đồng lấy theo thang lương, bảng lương tại thời điểm soạn; hợp đồng thử việc bằng 85%. Phụ lục (HĐ-NS-05) dùng khi nâng bậc, đổi chức danh trong thời hạn hợp đồng.
              Hiện nhân viên đã ký {fixed} hợp đồng xác định thời hạn.
            </p>
          </ActionForm>
        </Card>
      )}
    </>
  )
}
