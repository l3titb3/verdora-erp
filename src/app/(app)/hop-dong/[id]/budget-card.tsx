import { Fragment } from 'react'
import Link from 'next/link'
import type { SessionUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { Badge, Card, Notice, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Checkbox, Field, FormGrid, Input, Select, Textarea } from '@/components/form'
import { cn } from '@/lib/cn'
import { formatPercent, formatVnd } from '@/lib/rules/money'
import { addDays, formatDate, formatDateTime, formatInstantDate, instantToDateOnly, toInputDate, todayVN } from '@/lib/rules/dates'
import {
  COST_CATEGORIES,
  COST_CATEGORY_LABEL,
  QUOTE_GROUP_TO_CATEGORY,
  collectedExVat,
  costNeedsChairReport,
  emptyCosts,
  mustReportOverrun,
  overrunPercent,
  projectProfit,
  projectRates,
  sumCosts,
  type CostCategory,
  type CostSet,
} from '@/lib/rules/settlement'
import { addProjectCost, approveBudget, decideProjectCost, saveBudget, settleProject } from '../../cong-trinh/actions'

const FIELD: Record<CostCategory, 'materials' | 'labor' | 'machinery' | 'other'> = { VAT_TU: 'materials', NHAN_CONG: 'labor', MAY_VC: 'machinery', KHAC: 'other' }
const COST_STATUS: Record<string, { label: string; tone: 'green' | 'orange' | 'red' }> = {
  DA_DUYET: { label: 'Đã duyệt', tone: 'green' },
  CHO_DUYET: { label: 'Chờ Giám đốc duyệt', tone: 'orange' },
  TU_CHOI: { label: 'Không duyệt', tone: 'red' },
}

/** Dự toán - chi phí thực tế - quyết toán công trình (Quy chế 05.1 Điều 3, 4.3, 5; mô hình 05.3; QT-KT-01 mục 4) */
export async function BudgetCard({ contractId, user }: { contractId: string; user: SessionUser }) {
  const [company, c] = await Promise.all([
    getCompany(),
    prisma.contract.findUniqueOrThrow({
      where: { id: contractId },
      include: {
        segment: { select: { contributionFloor: true } },
        budget: {
          include: {
            approvedBy: { select: { name: true } },
            settledBy: { select: { name: true } },
            estimate: { select: { id: true, number: true, version: true, lines: { orderBy: { sortOrder: 'asc' }, select: { id: true, code: true, name: true, unit: true, section: true } } } },
          },
        },
        costs: { orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], include: { createdBy: { select: { name: true } }, approvedBy: { select: { name: true } }, estimateLine: { select: { code: true, name: true, unit: true } } } },
        quote: { include: { lines: true } },
        receivables: { select: { paidAmount: true } },
      },
    }),
  ])
  if (!c.projectCode || !['DA_KY', 'HOAN_THANH', 'THANH_LY'].includes(c.status)) return null
  const b = c.budget
  const editable = can.updateProject(user, c) && !b?.settledAt && c.status !== 'THANH_LY'
  const approver = can.approveBudget(user)
  const today = todayVN()

  // Dự toán mặc định lấy từ giá vốn các dòng báo giá, chia theo nhóm A-D
  const fromQuote = emptyCosts()
  for (const l of c.quote?.lines ?? []) fromQuote[QUOTE_GROUP_TO_CATEGORY[l.costGroup] ?? 'VAT_TU'] += l.costAmount
  const budgetCosts: CostSet = b ? { VAT_TU: b.materials, NHAN_CONG: b.labor, MAY_VC: b.machinery, KHAC: b.other } : fromQuote
  const actualCosts = emptyCosts()
  for (const x of c.costs) if (x.status === 'DA_DUYET') actualCosts[x.category as CostCategory] += x.amount
  const pending = c.costs.filter((x) => x.status === 'CHO_DUYET')
  const reserveOn = b ? b.warrantyReserve : !!c.warrantyDays
  const paid = c.receivables.reduce((s, r) => s + r.paidAmount, 0)
  const actualRevenue = b?.settledRevenue ?? c.value
  const collected = collectedExVat(paid, c)
  const rates = projectRates(b, company)
  const common = { warrantyReserve: reserveOn, brokerFee: c.brokerFee, ...rates, contributionFloor: c.segment.contributionFloor }
  const plan = projectProfit({ ...common, revenue: c.value, costs: budgetCosts, collected: 0 })
  const actual = projectProfit({ ...common, revenue: actualRevenue, costs: actualCosts, collected })
  const budgetSpend = sumCosts(budgetCosts)
  const actualSpend = sumCosts(actualCosts)
  const overrun = overrunPercent(budgetSpend, actualSpend)
  const accepted = c.completedAt ? instantToDateOnly(c.completedAt) : null
  const settleDue = accepted ? addDays(accepted, company.settlementDays) : null

  const row = (label: string, p: number, a: number, opts: { bold?: boolean; diff?: boolean } = {}) => (
    <tr className={cn('border-t border-line', opts.bold && 'font-semibold')}>
      <Td>{label}</Td>
      <Td className="num text-right">{formatVnd(p)}</Td>
      <Td className="num text-right">{formatVnd(a)}</Td>
      <Td className={cn('num text-right', opts.diff !== false && a - p > 0 ? 'text-red-700' : 'text-muted')}>{opts.diff === false ? '' : formatVnd(a - p)}</Td>
    </tr>
  )

  return (
    <Card
      title="Dự toán - quyết toán công trình (05.1 Điều 4.3)"
      badge={
        b?.settledAt ? <Badge tone="green">Đã quyết toán {formatInstantDate(b.settledAt)}</Badge>
        : b?.status === 'DA_DUYET' ? <Badge tone="green">Dự toán đã duyệt</Badge>
        : b ? <Badge tone="orange">Dự toán chờ Giám đốc duyệt</Badge>
        : <Badge tone="orange">Chưa lập dự toán</Badge>
      }
    >
      <div className="space-y-3">
        <p className="text-sm"><Link className="font-semibold text-brand hover:underline" href={`/cong-trinh/${contractId}/so-sanh`}>So sánh dự toán với chi phí thực tế, lãi lỗ công trình</Link></p>
        {!b && <Notice>Người phụ trách Kỹ thuật lập dự toán trước khi triển khai; Giám đốc duyệt dự toán và lợi nhuận đóng góp kế hoạch. Số mặc định bên dưới lấy từ giá vốn báo giá.</Notice>}
        {overrun !== null && mustReportOverrun(budgetSpend, actualSpend, company) && (
          <Notice tone="red">Tổng chi vượt dự toán {formatPercent(overrun)} (từ {company.overrunReportPct}%): Chỉ huy công trình báo cáo Giám đốc bằng văn bản kèm lý do và phương án (QT-KT-01 mục 4). Điểm vai trò chịu trách nhiệm giảm 50% (05.1 Điều 7.3).</Notice>
        )}
        {pending.length > 0 && <Notice>{pending.length} khoản mua ngoài dự toán trên {formatVnd(company.offBudgetApprovalLimit)} đồng chờ Giám đốc duyệt.</Notice>}
        {settleDue && !b?.settledAt && (
          <Notice tone={today > settleDue ? 'red' : 'amber'}>Lập Bảng quyết toán trong {company.settlementDays} ngày sau nghiệm thu: hạn {formatDate(settleDue)}{today > settleDue ? ' (đã quá hạn)' : ''}.</Notice>
        )}

        <Table>
          <thead><tr><Th>Khoản mục (chưa VAT)</Th><Th className="text-right">Dự toán</Th><Th className="text-right">{b?.settledAt ? 'Quyết toán' : 'Thực tế đến nay'}</Th><Th className="text-right">Chênh lệch</Th></tr></thead>
          <tbody>
            {row('Doanh thu thuần', c.value, actualRevenue, { bold: true, diff: false })}
            {COST_CATEGORIES.map((k) => <Fragment key={k}>{row(COST_CATEGORY_LABEL[k], budgetCosts[k], actualCosts[k])}</Fragment>)}
            {row(`Dự phòng bảo hành ${rates.warrantyReservePct}%`, plan.reserve, actual.reserve)}
            {row('Chi phí môi giới, phát triển khách hàng', c.brokerFee, c.brokerFee)}
            {row('Tổng chi phí trực tiếp', plan.directCost, actual.directCost, { bold: true })}
            {row('Lợi nhuận gộp', plan.gross, actual.gross, { diff: false })}
            {row(`Chi phí chung tạm tính ${company.overheadRate}%`, plan.overhead, actual.overhead, { diff: false })}
            {row('Lợi nhuận đóng góp (LNĐG)', plan.contribution, actual.contribution, { bold: true, diff: false })}
            <tr className="border-t border-line">
              <Td>Biên LNĐG (sàn {c.segment.contributionFloor !== null ? `${c.segment.contributionFloor}%` : 'không quy định'})</Td>
              <Td className={cn('num text-right', !plan.meetsFloor && 'font-semibold text-red-700')}>{formatPercent(plan.margin)}</Td>
              <Td className={cn('num text-right', !actual.meetsFloor && 'font-semibold text-red-700')}>{formatPercent(actual.margin)}</Td>
              <Td />
            </tr>
            <tr className="border-t border-line">
              <Td>Tiền đã thu (chưa VAT) · LNĐG đã thu tính điểm</Td>
              <Td />
              <Td className="num text-right">{formatVnd(collected)} · {formatVnd(actual.contributionCollected)}</Td>
              <Td className="text-right text-xs text-muted">{formatPercent(actual.collectedRatio * 100)} đã thu</Td>
            </tr>
          </tbody>
        </Table>
        {b && (
          <p className="text-xs text-muted">
            {b.approvedBy ? `Dự toán duyệt: ${b.approvedBy.name}, ${formatDateTime(b.approvedAt)}. ` : ''}
            {b.settledBy ? `Quyết toán: ${b.settledBy.name}${b.settlementNote ? `, ${b.settlementNote}` : ''}.` : ''}
            {b.note ? ` Ghi chú dự toán: ${b.note}` : ''}
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          {approver && b && b.status !== 'DA_DUYET' && <ActionForm action={approveBudget.bind(null, contractId)} submitLabel="Duyệt dự toán" size="sm" />}
        </div>
        {editable && (
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-brand">{b ? 'Điều chỉnh dự toán' : 'Lập dự toán'}</summary>
            <ActionForm action={saveBudget.bind(null, contractId)} submitLabel="Lưu dự toán" size="sm" className="mt-2">
              <FormGrid>
                {COST_CATEGORIES.map((k) => (
                  <Field key={k} label={`${COST_CATEGORY_LABEL[k]} (đồng)`}><Input name={FIELD[k]} inputMode="numeric" defaultValue={String(Math.round(budgetCosts[k]))} /></Field>
                ))}
                <div className="sm:col-span-2"><Checkbox name="warrantyReserve" label={`Trích dự phòng bảo hành ${company.warrantyReservePct}% doanh thu (thi công, bán cây có cam kết bảo hành)`} defaultChecked={reserveOn} /></div>
                <Field label="Ghi chú" className="sm:col-span-2"><Input name="note" defaultValue={b?.note ?? ''} /></Field>
              </FormGrid>
              {b?.status === 'DA_DUYET' && <p className="text-xs text-muted">Dự toán đã duyệt: lưu điều chỉnh sẽ chuyển về chờ Giám đốc duyệt lại.</p>}
            </ActionForm>
          </details>
        )}

        <h3 className="pt-3 font-semibold">Chi phí thực tế</h3>
        {c.costs.length ? (
          <Table>
            <thead><tr><Th className="w-24">Ngày</Th><Th>Nội dung</Th><Th className="text-right">Số tiền</Th><Th>Tình trạng</Th></tr></thead>
            <tbody>
              {c.costs.map((x) => (
                <tr key={x.id} className="border-t border-line align-top">
                  <Td>{formatDate(x.date)}</Td>
                  <Td>
                    {x.description}
                    <div className="text-xs text-muted">
                      {COST_CATEGORY_LABEL[x.category as CostCategory]} · {x.inBudget ? 'Trong dự toán' : 'Ngoài dự toán'}{x.docRef ? ` · ${x.docRef}` : ''} · {x.createdBy.name}
                      {costNeedsChairReport(x, company) && ` · Từ ${formatVnd(company.offBudgetChairReport)} đ: tờ trình, báo cáo CT HĐTV`}
                    </div>
                    {x.estimateLine && (
                      <div className="text-xs text-muted">
                        Dòng dự toán: {x.estimateLine.code} - {x.estimateLine.name}{x.quantity !== null ? ` · KL thực tế ${x.quantity.toLocaleString('vi-VN', { maximumFractionDigits: 4 })} ${x.estimateLine.unit}` : ''}
                      </div>
                    )}
                  </Td>
                  <Td className="num text-right">{formatVnd(x.amount)}</Td>
                  <Td>
                    <Badge tone={COST_STATUS[x.status].tone}>{COST_STATUS[x.status].label}</Badge>
                    {approver && x.status === 'CHO_DUYET' && (
                      <div className="mt-1 flex gap-2">
                        <ActionForm action={decideProjectCost.bind(null, x.id, true)} submitLabel="Duyệt" size="sm" inline />
                        <ActionForm action={decideProjectCost.bind(null, x.id, false)} submitLabel="Không duyệt" size="sm" variant="ghost" inline />
                      </div>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <p className="text-sm text-muted">Chưa ghi chi phí thực tế.</p>
        )}
        {editable && (
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-brand">+ Ghi chi phí</summary>
            <ActionForm action={addProjectCost.bind(null, contractId)} submitLabel="Lưu khoản chi" size="sm" className="mt-2">
              <FormGrid>
                <Field label="Ngày chi" required><Input name="date" type="date" defaultValue={toInputDate(today)} required /></Field>
                <Field label="Khoản mục" required><Select name="category" options={COST_CATEGORIES.map((k) => ({ value: k, label: COST_CATEGORY_LABEL[k] }))} /></Field>
                <Field label="Nội dung chi" className="sm:col-span-2" required><Input name="description" required /></Field>
                <Field label="Số tiền chưa VAT (đồng)" required><Input name="amount" inputMode="numeric" required /></Field>
                <Field label="Số chứng từ, hóa đơn"><Input name="docRef" /></Field>
                {b?.estimate && b.estimate.lines.length > 0 && (
                  <>
                    <Field label={`Dòng công tác (dự toán ${b.estimate.number}${b.estimate.version > 1 ? ` lần ${b.estimate.version}` : ''}), không bắt buộc`}>
                      <Select name="estimateLineId" placeholder="Không gắn" options={b.estimate.lines.map((l, i) => ({ value: l.id, label: `${i + 1}. ${l.code} - ${l.name} (${l.unit})${l.section ? ` · ${l.section}` : ''}` }))} />
                    </Field>
                    <Field label="Khối lượng thực tế (theo đơn vị của dòng)"><Input name="quantity" inputMode="decimal" /></Field>
                  </>
                )}
                <div className="sm:col-span-2">
                  {b?.status === 'DA_DUYET'
                    ? <Checkbox name="inBudget" label="Khoản chi nằm trong dự toán đã duyệt" defaultChecked />
                    : <p className="text-xs text-muted">Chưa có dự toán được duyệt: khoản chi ghi là chi ngoài dự toán.</p>}
                </div>
              </FormGrid>
              <p className="text-xs text-muted">Mua ngoài dự toán quá {formatVnd(company.offBudgetApprovalLimit)} đồng/lần phải chờ Giám đốc duyệt (QT-KT-01 mục 4).</p>
            </ActionForm>
          </details>
        )}

        {approver && accepted && b?.status === 'DA_DUYET' && !b.settledAt && (
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-brand">Chốt quyết toán</summary>
            <ActionForm action={settleProject.bind(null, contractId)} submitLabel="Chốt quyết toán" size="sm" className="mt-2" confirm="Chốt quyết toán? Sau khi chốt không ghi thêm chi phí.">
              <FormGrid>
                <Field label="Doanh thu thuần đã nghiệm thu, chưa VAT (đồng)" required><Input name="settledRevenue" inputMode="numeric" defaultValue={String(c.value)} required /></Field>
                <Field label="Ghi chú quyết toán"><Textarea name="settlementNote" rows={2} /></Field>
              </FormGrid>
            </ActionForm>
          </details>
        )}
      </div>
    </Card>
  )
}
