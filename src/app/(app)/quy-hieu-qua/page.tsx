import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Badge, ButtonLink, Card, EmptyState, Notice, PageHeader, Stat, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Checkbox, Field, FormGrid, Input, Textarea } from '@/components/form'
import { addDays, formatDate, formatDateTime, instantToDateOnly, todayVN } from '@/lib/rules/dates'
import { formatPercent, formatVnd } from '@/lib/rules/money'
import { parseQuarter, POINT_ROLE_LABEL, quarterFund, quarterKey, quarterOfDate, type ProfitSharePolicy } from '@/lib/rules/profit-share'
import { asPointRole, buildQuarter, FUND_STATUS, getProfitSharePolicy } from '@/lib/queries/profit-share'
import { approveQuarterFund, proposeQuarterFund, returnQuarterFund, saveQuarterFund } from './actions'

export const metadata = { title: 'Quỹ hiệu quả quý' }

const v = (n: number) => formatVnd(n)

/** Quỹ hiệu quả quý (Lớp B): điều kiện trích, mức trích, điểm đóng góp, bảng chia (05.1 Điều 7 - 9d; mô hình 05.3 "Quy", "Chia quy BGD") */
export default async function QuarterFundPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  if (!can.viewProfitShare(user)) redirect('/')
  const sp = await searchParams
  const now = quarterOfDate(todayVN())
  const defaultQ = now.quarter === 1 ? { year: now.year - 1, quarter: 4 } : { year: now.year, quarter: now.quarter - 1 }
  const q = parseQuarter(sp.quy) ?? defaultQ
  const key = quarterKey(q.year, q.quarter)
  const prev = q.quarter === 1 ? quarterKey(q.year - 1, 4) : quarterKey(q.year, q.quarter - 1)
  const next = q.quarter === 4 ? quarterKey(q.year + 1, 1) : quarterKey(q.year, q.quarter + 1)
  const label = `Quý ${q.quarter}/${q.year}`

  const [fund, livePolicy] = await Promise.all([
    prisma.quarterFund.findUnique({
      where: { id: key },
      include: {
        contracts: { orderBy: { projectCode: 'asc' } },
        lines: { orderBy: { sortOrder: 'asc' } },
        createdBy: { select: { name: true } },
        proposedBy: { select: { name: true } },
        approvedBy: { select: { name: true } },
      },
    }),
    getProfitSharePolicy(),
  ])
  const policy: ProfitSharePolicy = fund?.policy ? (fund.policy as unknown as ProfitSharePolicy) : livePolicy
  const editable = can.manageProfitShare(user) && (!fund || fund.status === 'NHAP')
  // Bản xem trước khi chưa lập hoặc đang lập: số liệu hợp đồng, nhân sự tính tại thời điểm xem
  const preview = !fund || fund.status === 'NHAP' ? await buildQuarter(q.year, q.quarter, livePolicy) : null
  const status = fund ? FUND_STATUS[fund.status] : null
  const result = fund
    ? quarterFund(
        {
          profitBeforeBonus: fund.profitBeforeBonus,
          priorProfit: fund.priorProfit,
          priorFunds: fund.priorFunds,
          cashFlowPositive: fund.cashFlowPositive,
          cashReserveOk: fund.cashReserveOk,
          overdueRatio: fund.overdueRatio,
          overdueLimit: fund.overdueLimit,
          hasStaff: fund.hasStaff,
        },
        policy,
      )
    : null
  const userIds = new Set<string>()
  for (const c of fund?.contracts ?? []) for (const id of [c.salesUserId, c.techUserId, c.opsUserId]) if (id) userIds.add(id)
  for (const r of preview?.rows ?? []) for (const id of [r.contract.salesRoleId, r.contract.techRoleId, r.contract.opsRoleId]) if (id) userIds.add(id)
  const names = new Map((await prisma.user.findMany({ where: { id: { in: [...userIds] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]))
  const nm = (id: string | null) => (id ? names.get(id) ?? '' : 'Chưa giao')
  const stored = (fund?.warnings as string[] | null) ?? []
  // Đang lập: cảnh báo tính lại tại thời điểm xem, giữ cảnh báo phần quỹ chưa chia của lần tính gần nhất
  const warnings = preview ? [...preview.warnings, ...stored.filter((w) => w.includes('chưa chia được'))] : stored
  const contractRows = fund
    ? fund.contracts.map((c) => ({ ...c, penaltyRole: asPointRole(c.penaltyRole) }))
    : (preview?.rows ?? []).map((r) => ({
        id: r.contract.id,
        contractId: r.contract.id,
        projectCode: r.contract.projectCode!,
        title: r.contract.title,
        revenue: r.actual.revenue,
        contribution: r.actual.contribution,
        meetsFloor: r.actual.meetsFloor,
        collectedRatio: r.actual.collectedRatio,
        contributionCollected: r.actual.contributionCollected,
        creditedBefore: r.creditedBefore,
        credited: r.credited,
        salesUserId: r.contract.salesRoleId,
        techUserId: r.contract.techRoleId,
        opsUserId: r.contract.opsRoleId,
        salesExcluded: r.salesExcluded,
        penaltyRole: r.penaltyRole,
      }))
  const payDue = fund?.approvedAt ? addDays(instantToDateOnly(fund.approvedAt), policy.fundPayDays) : null

  return (
    <>
      <PageHeader
        title="Quỹ hiệu quả quý"
        description="Trình tự (05.1 Điều 8, 9d): Kế toán lập báo cáo quý kèm chi phí chung thực tế, lợi nhuận trước thưởng và đề xuất quỹ trước ngày 15 tháng đầu quý sau; Giám đốc đề xuất; HĐTV phê duyệt. Phần của Giám đốc do Chủ tịch HĐTV biểu quyết."
        actions={
          <div className="flex gap-2">
            <ButtonLink href="/quy-hieu-qua/tham-so" variant="secondary">Tham số</ButtonLink>
            {fund && <ButtonLink href={`/in/quy-hieu-qua/${key}`} variant="secondary">In bảng chia</ButtonLink>}
          </div>
        }
      />
      <div className="mb-4 flex items-center justify-end gap-3 text-sm">
        <Link href={`/quy-hieu-qua?quy=${prev}`} className="text-muted hover:text-brand">&larr; Quý trước</Link>
        <span className="font-semibold">{label}</span>
        <Link href={`/quy-hieu-qua?quy=${next}`} className="text-muted hover:text-brand">Quý sau &rarr;</Link>
      </div>

      <div className="space-y-6">
        {warnings.length > 0 && (
          <Notice tone="amber">
            <ul className="list-disc space-y-1 pl-5">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
          </Notice>
        )}

        <Card title={`1. Số liệu kế toán ${label}`} badge={status ? <Badge tone={status.tone}>{status.label}</Badge> : <Badge>Chưa lập</Badge>}>
          {editable ? (
            <ActionForm action={saveQuarterFund.bind(null, key)} submitLabel={fund ? 'Tính lại quỹ' : 'Tính quỹ'} key={fund?.updatedAt.toISOString() ?? 'new'}>
              <p className="text-sm text-muted">
                Số liệu chưa VAT, lấy từ sổ kế toán và Bảng quyết toán công trình (05.3 sheet &quot;Thang&quot;): lợi nhuận gộp gồm công trình và bán lẻ ngoài mã công trình;
                chi phí chung thực tế gồm toàn bộ tiền lương, bảo hiểm của Ban Giám đốc và nhân viên (đã gồm thưởng năng suất, thưởng vượt chuẩn hằng tháng).
              </p>
              <FormGrid>
                <Field label="Doanh thu thuần của quý (đồng)"><Input name="revenue" inputMode="numeric" defaultValue={fund ? v(fund.revenue) : ''} /></Field>
                <Field label="Lợi nhuận gộp của quý (đồng)"><Input name="grossProfit" inputMode="numeric" defaultValue={fund ? v(fund.grossProfit) : ''} /></Field>
                <Field label="Chi phí chung thực tế (đồng)"><Input name="actualOverhead" inputMode="numeric" defaultValue={fund ? v(fund.actualOverhead) : ''} /></Field>
                <Field label="Thưởng đội thi công (đồng)" hint={`Đã duyệt cho công trình nghiệm thu trong quý: ${v(preview?.teamBonusSuggested ?? 0)}`}>
                  <Input name="teamBonus" inputMode="numeric" defaultValue={v(fund ? fund.teamBonus : preview?.teamBonusSuggested ?? 0)} />
                </Field>
                <Field label="Tỷ lệ nợ quá hạn trên 30 ngày cuối quý (%)" hint={`Phần mềm tính từ sổ công nợ: ${formatPercent(preview?.overdueRatio ?? 0)}; ngưỡng ${preview?.overdueLimit ?? 15}%`}>
                  <Input name="overdueRatio" inputMode="decimal" defaultValue={(fund ? fund.overdueRatio : preview?.overdueRatio ?? 0).toLocaleString('vi-VN')} />
                </Field>
              </FormGrid>
              <div className="flex flex-col gap-2">
                <Checkbox name="cashFlowPositive" defaultChecked={fund?.cashFlowPositive ?? false} label="Dòng tiền thuần từ hoạt động kinh doanh của quý dương (Điều 9 điểm b)" />
                <Checkbox name="cashReserveOk" defaultChecked={fund?.cashReserveOk ?? false} label="Số dư tiền sau khi chi quỹ đủ chi trả 02 tháng chi phí cố định (Điều 9 điểm c)" />
              </div>
              <Field label="Ghi chú"><Textarea name="note" rows={2} defaultValue={fund?.note ?? ''} /></Field>
            </ActionForm>
          ) : fund ? (
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Stat label="Doanh thu thuần" value={v(fund.revenue)} />
              <Stat label="Lợi nhuận gộp" value={v(fund.grossProfit)} />
              <Stat label="Chi phí chung thực tế" value={v(fund.actualOverhead)} />
              <Stat label="Thưởng đội thi công" value={v(fund.teamBonus)} />
            </div>
          ) : (
            <EmptyState title="Chưa lập số liệu quý">Phòng Hành chính - Kế toán lập.</EmptyState>
          )}
        </Card>

        {fund && result && (
          <Card title="2. Điều kiện trích, mức trích (05.1 Điều 9, 9a, 9c)" badge={<Badge tone={result.eligible ? 'green' : 'red'}>{result.eligible ? 'Đủ điều kiện' : 'Chưa đủ điều kiện'}</Badge>}>
            <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Stat label="Lợi nhuận trước thưởng của quý" value={v(fund.profitBeforeBonus)} hint="LN gộp - chi phí chung thực tế - thưởng đội" />
              <Stat label="Lợi nhuận lũy kế năm" value={v(fund.ytdProfit)} hint={`Các quý trước ${v(fund.priorProfit)}; quỹ đã trích ${v(fund.priorFunds)}`} />
              <Stat label={`Quỹ hiệu quả quý (${policy.quarterFundPct}%)`} value={v(fund.fund)} tone={fund.fund > 0 ? 'good' : 'default'} />
              <Stat label={`Chi ngay ${policy.fundPayNowPct}% · giữ lại`} value={`${v(fund.payNow)} · ${v(fund.held)}`} hint="Giữ lại đến quyết toán năm (Điều 9c.2)" />
            </div>
            <ul className="space-y-1 text-sm">
              {result.checks.map((c) => (
                <li key={c.label} className={c.ok ? 'text-emerald-700' : 'text-red-700'}>{c.ok ? 'Đạt' : 'Không đạt'}: {c.label}{c.label.startsWith('Tỷ lệ nợ') ? ` (${formatPercent(fund.overdueRatio)})` : ''}</li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-muted">
              {fund.hasStaff
                ? `Có nhân sự cố định ngoài Ban Giám đốc: tầng Ban Giám đốc ${policy.boardTierPct}% (${v(fund.boardTier)}), tầng nhân viên ${v(fund.staffTier)} (Điều 9b.2).`
                : 'Chưa có nhân sự cố định ngoài Ban Giám đốc: 100% quỹ chia cho Ban Giám đốc theo điểm đóng góp (Điều 9b.1).'}
              {' '}Lập lúc {formatDateTime(fund.updatedAt)} bởi {fund.createdBy.name}.
            </p>
          </Card>
        )}

        <Card title={`3. Điểm đóng góp theo hợp đồng (05.1 Điều 7)${fund ? '' : ' - xem trước'}`}>
          <p className="mb-3 text-sm text-muted">
            Điểm = LNĐG đã thu tiền (đạt biên sàn, đã trừ chi phí môi giới) x tỷ lệ vai trò Kinh doanh {policy.roleSalesPct}%, Kỹ thuật {policy.roleTechPct}%, Điều hành {policy.roleOpsPct}%.
            Hợp đồng đã nghiệm thu trước cuối quý; tiền thu sau ghi điểm vào quý thu tiền (Điều 2.1). Vai trò chịu trách nhiệm vượt dự toán, khiếu nại giảm {policy.pointPenaltyPct}%.
          </p>
          {contractRows.length ? (
            <Table>
              <thead>
                <tr>
                  <Th>Công trình</Th><Th className="text-right">LNĐG</Th><Th className="text-right">Đã thu</Th><Th className="text-right">LNĐG đã thu lũy kế</Th><Th className="text-right">Đã ghi các quý trước</Th><Th className="text-right">Ghi điểm quý này</Th><Th>Vai trò</Th>
                </tr>
              </thead>
              <tbody>
                {contractRows.map((c) => (
                  <tr key={c.id} className="border-t border-line align-top">
                    <Td>
                      <Link href={`/hop-dong/${c.contractId}`} className="font-semibold text-brand hover:underline">{c.projectCode}</Link>
                      <div className="text-xs text-muted">{c.title}</div>
                      {!c.meetsFloor && <div className="text-xs text-red-700">Không đạt biên sàn: không tính điểm</div>}
                    </Td>
                    <Td className="num text-right">{v(c.contribution)}</Td>
                    <Td className="num text-right">{formatPercent(c.collectedRatio * 100)}</Td>
                    <Td className="num text-right">{v(c.contributionCollected)}</Td>
                    <Td className="num text-right">{v(c.creditedBefore)}</Td>
                    <Td className="num text-right font-semibold">{v(c.credited)}</Td>
                    <Td className="text-xs">
                      <div>KD: {nm(c.salesUserId)}{c.salesExcluded ? ' (đã hưởng chi phí phát triển KH: không tính điểm)' : ''}</div>
                      <div>KT: {nm(c.techUserId)}</div>
                      <div>ĐH: {nm(c.opsUserId)}</div>
                      {c.penaltyRole && <div className="text-red-700">Giảm điểm vai trò {POINT_ROLE_LABEL[c.penaltyRole]}</div>}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <EmptyState title="Không có hợp đồng ghi điểm">Chỉ tính hợp đồng có mã công trình đã nghiệm thu hoàn thành.</EmptyState>
          )}
        </Card>

        {fund && (
          <Card title="4. Bảng chia quỹ (05.1 Điều 9b, 9c)">
            <Table>
              <thead>
                <tr>
                  <Th>Người được chia</Th><Th className="text-right">Điểm KD</Th><Th className="text-right">Điểm KT</Th><Th className="text-right">Điểm ĐH</Th><Th className="text-right">Trọng số</Th><Th className="text-right">Được chia</Th><Th className="text-right">Chi ngay</Th><Th className="text-right">Giữ lại</Th>
                </tr>
              </thead>
              <tbody>
                {fund.lines.map((l) => (
                  <tr key={l.id} className="border-t border-line align-top">
                    <Td>
                      <span className="font-semibold">{l.name}</span>
                      <div className="text-xs text-muted">{l.tier === 'BGD' ? 'Tầng Ban Giám đốc' : 'Tầng nhân viên'}{l.title ? ` · ${l.title}` : ''}</div>
                      {l.tier === 'NV' && <div className="text-xs text-muted">Lương chức danh {v(l.titleSalary ?? 0)} x KPI bình quân {l.avgKpi?.toLocaleString('vi-VN', { maximumFractionDigits: 1 }) ?? '-'} / 100 x {l.months} tháng</div>}
                      {l.note && <div className="text-xs text-red-700">{l.note}</div>}
                    </Td>
                    <Td className="num text-right">{l.tier === 'BGD' ? v(l.salesPts) : ''}</Td>
                    <Td className="num text-right">{l.tier === 'BGD' ? v(l.techPts) : ''}</Td>
                    <Td className="num text-right">{l.tier === 'BGD' ? v(l.opsPts) : ''}</Td>
                    <Td className="num text-right">{v(l.weight)}</Td>
                    <Td className="num text-right font-semibold">{v(l.share)}</Td>
                    <Td className="num text-right">{v(l.payNow)}</Td>
                    <Td className="num text-right">{v(l.held)}</Td>
                  </tr>
                ))}
                <tr className="border-t-2 border-line font-semibold">
                  <Td>Tổng</Td><Td /><Td /><Td /><Td />
                  <Td className="num text-right">{v(fund.lines.reduce((s, l) => s + l.share, 0))}</Td>
                  <Td className="num text-right">{v(fund.lines.reduce((s, l) => s + l.payNow, 0))}</Td>
                  <Td className="num text-right">{v(fund.lines.reduce((s, l) => s + l.held, 0))}</Td>
                </tr>
              </tbody>
            </Table>
            <p className="mt-3 text-xs text-muted">
              Phần mỗi người làm tròn đến đồng như mô hình 05.3 (sheet &quot;Chia quy BGD&quot;), tổng có thể lệch quỹ vài đồng. Khoản chi cho thành viên Ban Giám đốc, người lao động là thu nhập từ tiền lương, tiền công:
              khấu trừ thuế TNCN cùng tiền lương của tháng chi trả (ghi vào &quot;Thưởng khác&quot; của bảng lương tháng đó; Điều 9d.2). Người đơn phương chấm dứt hợp đồng trái pháp luật hoặc bị sa thải trước quyết toán năm không nhận phần giữ lại (Điều 9c.2).
            </p>
          </Card>
        )}

        {fund && (can.proposeFund(user) || can.approveFund(user)) && (
          <Card title="5. Đề xuất, phê duyệt (05.1 Điều 9d)">
            <div className="space-y-4">
              {fund.proposedAt && <p className="text-sm">Giám đốc đề xuất: {fund.proposedBy?.name}, {formatDateTime(fund.proposedAt)}.</p>}
              {fund.approvedAt && (
                <p className="text-sm">
                  HĐTV phê duyệt: Nghị quyết số {fund.resolutionNo}, {fund.approvedBy?.name}, {formatDateTime(fund.approvedAt)}. Chi {policy.fundPayNowPct}% trong {policy.fundPayDays} ngày: hạn {payDue ? formatDate(payDue) : ''}.
                </p>
              )}
              {fund.status === 'NHAP' && can.proposeFund(user) && (
                <ActionForm action={proposeQuarterFund.bind(null, key)} submitLabel="Đề xuất trình HĐTV" size="sm" confirm="Trình HĐTV Quỹ hiệu quả quý theo số liệu đã tính?" />
              )}
              {fund.status === 'DE_XUAT' && can.approveFund(user) && (
                <ActionForm action={approveQuarterFund.bind(null, key)} submitLabel="HĐTV phê duyệt" size="sm">
                  <Field label="Số nghị quyết HĐTV" required><Input name="resolutionNo" required /></Field>
                </ActionForm>
              )}
              {fund.status === 'DE_XUAT' && can.proposeFund(user) && !can.approveFund(user) && <p className="text-sm text-muted">Chờ HĐTV phê duyệt. Giám đốc không tự phê duyệt phần của mình.</p>}
              {fund.status !== 'NHAP' && (fund.status === 'DE_XUAT' || can.approveFund(user)) && (
                <ActionForm action={returnQuarterFund.bind(null, key)} submitLabel={fund.status === 'DA_DUYET' ? 'Mở lại quỹ đã duyệt' : 'Trả lại để sửa'} size="sm" variant="danger">
                  <Field label="Lý do" required><Input name="reason" required /></Field>
                </ActionForm>
              )}
            </div>
          </Card>
        )}
      </div>
    </>
  )
}
