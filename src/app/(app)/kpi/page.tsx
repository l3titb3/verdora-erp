import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Badge, ButtonLink, Card, EmptyState, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Select } from '@/components/form'
import { todayVN } from '@/lib/rules/dates'
import { monthKey, parseMonth } from '@/lib/rules/attendance'
import { assignedLate, kpiGrade, POOR_CONSECUTIVE, POOR_MONTHS, POOR_WINDOW, poorMonths, poorStreak } from '@/lib/rules/kpi'
import { personalCoef } from '@/lib/rules/payroll'
import { employeesInMonth } from '@/lib/queries/attendance'
import { getPayrollPolicy } from '@/lib/queries/payroll'
import { BOARD_KPI_ENABLED, BOARD_KPI_NOTE, KPI_STATUS, kpiApplies, usableTemplate } from '@/lib/queries/kpi'
import { createKpiSheet, createKpiSheetsForMonth } from './actions'

export const metadata = { title: 'KPI cá nhân' }

/** Tổng hợp KPI cá nhân tháng (02.5 Điều 12; 02.9 sheet "Tong hop thang") */
export default async function KpiPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  if (!can.viewHr(user)) redirect('/')
  const sp = await searchParams
  const today = todayVN()
  const p = parseMonth(sp.thang) ?? { year: today.getUTCFullYear(), month: today.getUTCMonth() + 1 }
  const key = monthKey(p.year, p.month)
  const prev = p.month === 1 ? monthKey(p.year - 1, 12) : monthKey(p.year, p.month - 1)
  const next = p.month === 12 ? monthKey(p.year + 1, 1) : monthKey(p.year, p.month + 1)
  const label = `${String(p.month).padStart(2, '0')}/${p.year}`
  const [employees, sheets, templates, policy, history] = await Promise.all([
    employeesInMonth(p.year, p.month),
    prisma.kpiSheet.findMany({ where: { month: key }, include: { template: { select: { code: true, name: true } } } }),
    prisma.kpiTemplate.findMany({ orderBy: { sortOrder: 'asc' }, include: { positions: { select: { department: true } } } }),
    getPayrollPolicy(),
    prisma.kpiSheet.findMany({ where: { status: 'DA_DUYET', month: { lte: key } }, select: { employeeId: true, month: true, grade: true } }),
  ])
  const byEmployee = new Map(sheets.map((s) => [s.employeeId, s]))
  const hr = can.manageHr(user)
  const templateOptions = templates.filter(usableTemplate).map((t) => ({ value: t.code, label: `${t.code} - ${t.name}` }))
  const missingDefault = employees.filter((e) => !byEmployee.has(e.id) && e.position.kpiTemplateCode && kpiApplies(e.position)).length
  return (
    <>
      <PageHeader
        title="KPI cá nhân"
        description={`Trình tự (02.5 Điều 12): giao chỉ tiêu trước ngày 05; cá nhân tự chấm ngày 01 tháng sau; quản lý trực tiếp chấm ngày 02; Phòng HCKT kiểm tra ngày 03; Giám đốc duyệt, công bố ngày 04.${BOARD_KPI_ENABLED ? ' Phiếu KPI của Giám đốc do Chủ tịch HĐTV giao và duyệt.' : ` ${BOARD_KPI_NOTE} (Giám đốc, Phó Giám đốc chưa lập phiếu; điểm KPI Giám đốc trên bảng lương do Chủ tịch HĐTV nhập).`}`}
        actions={<ButtonLink href="/kpi/bo-chi-tieu" variant="secondary">Bộ chỉ tiêu mẫu</ButtonLink>}
      />
      <div className="mb-4 flex items-center justify-end gap-3 text-sm">
        <Link href={`/kpi?thang=${prev}`} className="text-muted hover:text-brand">&larr; Tháng trước</Link>
        <span className="font-semibold">Tháng {label}</span>
        <Link href={`/kpi?thang=${next}`} className="text-muted hover:text-brand">Tháng sau &rarr;</Link>
      </div>
      <div className="mb-4">
        <Notice tone="indigo">
          Điểm KPI cá nhân của phiếu đã duyệt tự chuyển sang <Link href={`/bang-luong?thang=${key}`} className="underline">bảng lương tháng {label}</Link> (bấm Tính lại).
          Hệ số điều chỉnh: từ {policy.personalFullScore} điểm 1,0; từ {policy.personalMidScore} điểm {policy.personalMidCoef.toLocaleString('vi-VN')}; dưới {policy.personalMidScore} điểm 0; bị kỷ luật hoặc chịu trách nhiệm sự cố an toàn lao động trong tháng tối đa {policy.disciplineMaxCoef.toLocaleString('vi-VN')} (02.5 Điều 4, 5).
        </Notice>
      </div>
      <Card
        title={`Tổng hợp KPI cá nhân tháng ${label}`}
        actions={hr && missingDefault > 0 ? <ActionForm action={createKpiSheetsForMonth.bind(null, key)} submitLabel={`Lập phiếu theo bộ chỉ tiêu mặc định (${missingDefault})`} size="sm" variant="secondary" inline /> : undefined}
      >
        {employees.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Nhân viên</Th>
                <Th>Bộ chỉ tiêu</Th>
                <Th>Trạng thái</Th>
                <Th className="text-right">Điểm phiếu</Th>
                <Th className="text-right">Điểm KPI</Th>
                <Th>Xếp loại</Th>
                <Th className="text-right">Hệ số</Th>
                <Th>Ghi chú</Th>
              </tr>
            </thead>
            <tbody>
              {employees.map((e) => {
                const s = byEmployee.get(e.id)
                const graded = history.filter((h) => h.employeeId === e.id && h.grade).map((h) => ({ month: h.month, grade: h.grade! }))
                const poor = poorMonths(graded, key)
                const streak = poorStreak(graded, key)
                const notes = [
                  s?.boardComposite && '70% điểm phiếu + 30% điểm KPI Giám đốc',
                  s?.assignedAt && assignedLate(p, s.assignedAt) && 'Giao sau ngày 05',
                  (s?.disciplined || s?.safetyIncident) && `Hệ số tối đa ${policy.disciplineMaxCoef.toLocaleString('vi-VN')}`,
                ].filter(Boolean)
                return (
                  <tr key={e.id} className="border-t border-line align-top">
                    <Td>
                      {s ? <Link href={`/kpi/${s.id}`} className="font-semibold text-brand hover:underline">{e.fullName}</Link> : <span className="font-semibold">{e.fullName}</span>}
                      <div className="text-xs text-muted">{e.code} · {e.position.name}</div>
                    </Td>
                    <Td className="text-sm">
                      {s ? (
                        s.template ? `${s.template.code} - ${s.template.name}` : 'Tự xây dựng'
                      ) : !kpiApplies(e.position) ? (
                        <span className="text-muted">{BOARD_KPI_NOTE}</span>
                      ) : hr ? (
                        <ActionForm action={createKpiSheet.bind(null, key)} submitLabel="Lập phiếu" size="sm" variant="secondary" inline>
                          <input type="hidden" name="employeeId" value={e.id} />
                          <Select name="templateCode" aria-label={`Bộ chỉ tiêu ${e.fullName}`} defaultValue={e.position.kpiTemplateCode ?? ''} placeholder="Không theo mẫu" options={templateOptions} />
                        </ActionForm>
                      ) : (
                        <span className="text-muted">Chưa lập</span>
                      )}
                    </Td>
                    <Td>{s ? <Badge tone={KPI_STATUS[s.status]?.tone ?? 'gray'}>{KPI_STATUS[s.status]?.label ?? s.status}</Badge> : <Badge>Chưa lập</Badge>}</Td>
                    <Td className="num text-right">{s?.ownScore != null ? s.ownScore.toLocaleString('vi-VN') : '-'}</Td>
                    <Td className="num text-right font-semibold">{s?.score != null ? s.score.toLocaleString('vi-VN') : '-'}</Td>
                    <Td>{s?.score != null ? `${s.grade} - ${kpiGrade(s.score).label}` : '-'}</Td>
                    <Td className="num text-right">{s?.score != null ? personalCoef(s.score, s.disciplined || s.safetyIncident, policy).toLocaleString('vi-VN') : '-'}</Td>
                    <Td className="text-xs">
                      {notes.map((n) => <div key={String(n)} className="text-muted">{n}</div>)}
                      {streak >= POOR_CONSECUTIVE && poor < POOR_MONTHS && (
                        <div className="text-amber-700">Xếp loại E {streak} tháng liên tiếp: xem xét đào tạo lại, bố trí công việc phù hợp (02.5 Điều 4)</div>
                      )}
                      {poor >= POOR_MONTHS && (
                        <div className="text-red-700">Xếp loại E {poor} tháng trong {POOR_WINDOW} tháng: thường xuyên không hoàn thành công việc; trao đổi, lập kế hoạch cải thiện (02.5 Điều 4)</div>
                      )}
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa có nhân viên trong tháng">Lập hồ sơ nhân viên tại mục Nhân sự.</EmptyState>
        )}
      </Card>
    </>
  )
}
