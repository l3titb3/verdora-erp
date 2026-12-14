import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Badge, ButtonLink, Card, EmptyState, Notice, PageHeader, Stat, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, FormGrid, Input, Textarea } from '@/components/form'
import { formatDateTime, todayVN } from '@/lib/rules/dates'
import { formatVnd } from '@/lib/rules/money'
import { monthKey, parseMonth } from '@/lib/rules/attendance'
import { companyKpi, maxCompensationDeduction, PAY_DAYS_METHOD_LABEL, salaryZone, wageFund, type PayDaysMethod } from '@/lib/rules/payroll'
import { timesheetClosed } from '@/lib/queries/attendance'
import { getPayrollPolicy, loadPayroll, payrollStaleReasons } from '@/lib/queries/payroll'
import { approvePayroll, calculatePayroll, confirmCompanyKpi, reopenPayroll, saveCompanyKpi, saveLineInputs, unconfirmCompanyKpi } from './actions'

export const metadata = { title: 'Bảng lương' }

const v = (n: number) => (n ? formatVnd(n) : '-')
const pct = (n: number) => `${n.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`
const ZONE_LABEL = { 1: 'Vùng 1: chỉ Lương HĐLĐ', 2: 'Vùng 2: thưởng năng suất theo KPI', 3: 'Vùng 3: Lương chức danh x K và thưởng vượt chuẩn' } as const

/** Bảng lương tháng (02.4 Điều 7, Điều 11; Mẫu 02.8 "Bang luong thang") */
export default async function PayrollPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  if (!can.viewHr(user)) redirect('/')
  const sp = await searchParams
  const today = todayVN()
  // Mặc định: tháng trước (bảng lương lập đầu tháng sau)
  const def = today.getUTCMonth() === 0 ? { year: today.getUTCFullYear() - 1, month: 12 } : { year: today.getUTCFullYear(), month: today.getUTCMonth() }
  const p = parseMonth(sp.thang) ?? def
  const key = monthKey(p.year, p.month)
  const prev = p.month === 1 ? monthKey(p.year - 1, 12) : monthKey(p.year, p.month - 1)
  const next = p.month === 12 ? monthKey(p.year + 1, 1) : monthKey(p.year, p.month + 1)
  const [policy, kpi, closed, payroll, sheets] = await Promise.all([
    getPayrollPolicy(),
    prisma.companyKpiMonth.findUnique({ where: { id: key }, include: { createdBy: { select: { name: true } }, confirmedBy: { select: { name: true } } } }),
    timesheetClosed(p.year, p.month),
    loadPayroll(key),
    prisma.kpiSheet.findMany({ where: { month: key }, select: { employeeId: true, status: true, updatedAt: true } }),
  ])
  const fromSheet = new Set(sheets.filter((x) => x.status === 'DA_DUYET').map((x) => x.employeeId))
  const sheetsUpdatedAt = sheets.length ? new Date(Math.max(...sheets.map((x) => x.updatedAt.getTime()))) : null
  const openSheets = sheets.filter((x) => x.status !== 'DA_DUYET').length
  const hr = can.manageHr(user)
  const approved = payroll?.status === 'DA_DUYET'
  const k = kpi ? companyKpi(kpi, policy) : null
  const fund = kpi ? wageFund(kpi.netRevenue, policy) : null
  const stale = payroll && !approved ? payrollStaleReasons(payroll, { kpiConfirmedAt: kpi?.confirmedAt, timesheetClosedAt: closed?.closedAt, policyUpdatedAt: policy.updatedAt, kpiSheetsUpdatedAt: sheetsUpdatedAt }) : []
  const lines = payroll?.lines ?? []
  const sum = (f: (l: (typeof lines)[number]) => number) => lines.reduce((s, l) => s + f(l), 0)
  const label = `${String(p.month).padStart(2, '0')}/${p.year}`
  const editableLines = payroll && !approved && (hr || user.isChairman)

  return (
    <>
      <PageHeader
        title="Bảng lương"
        description="Trình tự (02.4 Điều 11.3): chốt công, KPI trước ngày 02; Phòng HCKT lập bảng lương trước ngày 03; Giám đốc duyệt ngày 04; chi lương ngày 05 bằng chuyển khoản. KPI Công ty do Kế toán lập, Chủ tịch HĐTV xác nhận."
        actions={
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/bang-luong/tham-so" variant="secondary">Tham số tính lương</ButtonLink>
            {payroll && <ButtonLink href={`/bang-luong/xuat?thang=${key}`} variant="secondary">Tải Excel</ButtonLink>}
            {payroll && <ButtonLink href={`/in/phieu-luong/${key}`} variant="secondary">In phiếu lương</ButtonLink>}
          </div>
        }
      />
      <div className="mb-4 flex items-center justify-end gap-3 text-sm">
        <Link href={`/bang-luong?thang=${prev}`} className="text-muted hover:text-brand">&larr; Tháng trước</Link>
        <span className="font-semibold">Tháng {label}</span>
        <Link href={`/bang-luong?thang=${next}`} className="text-muted hover:text-brand">Tháng sau &rarr;</Link>
      </div>

      <div className="mb-6 space-y-6">
        <Card
          title="1. Công tháng"
          badge={closed ? <Badge tone="green">Đã chốt {formatDateTime(closed.closedAt)}</Badge> : <Badge tone="amber">Chưa chốt</Badge>}
        >
          <p className="text-sm text-muted">
            Bảng lương lấy số ngày công, ngày nghỉ, ngày ngừng việc, ngày công trình ngoài 10 km và giờ làm thêm đã duyệt từ{' '}
            <Link href={`/cham-cong?thang=${key}`} className="text-brand underline">bảng chấm công tháng {label}</Link>. Giám đốc chốt công trước khi lập bảng lương.
          </p>
          <p className="mt-2 text-sm text-muted">Cách tính ngày công tính lương: {PAY_DAYS_METHOD_LABEL[policy.payDaysMethod as PayDaysMethod]}.</p>
        </Card>

        <Card
          title="2. KPI Công ty tháng"
          badge={kpi?.confirmedAt ? <Badge tone="green">Chủ tịch HĐTV đã xác nhận</Badge> : kpi ? <Badge tone="amber">Chờ Chủ tịch HĐTV xác nhận</Badge> : <Badge tone="gray">Chưa lập</Badge>}
        >
          {kpi && k && fund && (
            <div className="mb-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <Stat label="Doanh thu đã thu / KH" value={pct(k.revenue)} />
              <Stat label="Lợi nhuận gộp / KH" value={pct(k.profit)} />
              <Stat label="KPI Công ty áp dụng" value={pct(k.applied)} hint={k.applied !== k.raw ? `Lợi nhuận trước thuế âm: tối đa 100% (tính được ${pct(k.raw)})` : ZONE_LABEL[salaryZone(k.applied, policy)]} tone={k.applied < policy.kpiZone2Pct ? 'bad' : 'good'} />
              <Stat label="Quỹ lương được chi" value={formatVnd(fund.available)} hint={`Trích ${formatVnd(fund.accrued)} (${pct(policy.fundRatePct)} doanh thu thuần), chi ${pct(policy.fundSpendPct)}`} />
            </div>
          )}
          {kpi && (
            <p className="mb-3 text-xs text-muted">
              Lập: {kpi.createdBy.name}
              {kpi.confirmedAt && ` · Xác nhận: ${kpi.confirmedBy?.name} lúc ${formatDateTime(kpi.confirmedAt)}`}
              {kpi.note && ` · Ghi chú: ${kpi.note}`}
            </p>
          )}
          {hr && !kpi?.confirmedAt && (
            <ActionForm action={saveCompanyKpi.bind(null, key)} submitLabel="Lưu KPI Công ty" size="sm" key={kpi?.updatedAt.toISOString() ?? 'new'}>
              <FormGrid>
                <Field label="Kế hoạch doanh thu thuần tháng (đồng)" required><Input name="planRevenue" inputMode="numeric" defaultValue={kpi?.planRevenue} required /></Field>
                <Field label="Doanh thu thuần đã thu tiền (đồng)" required><Input name="actualRevenue" inputMode="numeric" defaultValue={kpi?.actualRevenue} required /></Field>
                <Field label="Kế hoạch lợi nhuận gộp tháng (đồng)" required><Input name="planProfit" inputMode="numeric" defaultValue={kpi?.planProfit} required /></Field>
                <Field label="Lợi nhuận gộp thực hiện (đồng)" required><Input name="actualProfit" inputMode="numeric" defaultValue={kpi?.actualProfit} required /></Field>
                <Field label="Lợi nhuận trước thuế tháng (đồng)" hint="Âm thì KPI Công ty tối đa 100%" required><Input name="profitBeforeTax" inputMode="numeric" defaultValue={kpi?.profitBeforeTax} required /></Field>
                <Field label="Doanh thu thuần tháng (đồng)" hint="Căn cứ trích quỹ lương (02.4 Điều 3c)" required><Input name="netRevenue" inputMode="numeric" defaultValue={kpi?.netRevenue} required /></Field>
              </FormGrid>
              <Field label="Ghi chú"><Textarea name="note" rows={2} defaultValue={kpi?.note ?? ''} /></Field>
            </ActionForm>
          )}
          {user.isChairman && kpi && !kpi.confirmedAt && <ActionForm action={confirmCompanyKpi.bind(null, key)} submitLabel="Xác nhận KPI Công ty" size="sm" confirm="Xác nhận KPI Công ty tháng này?" />}
          {user.isChairman && kpi?.confirmedAt && !approved && (
            <ActionForm action={unconfirmCompanyKpi.bind(null, key)} submitLabel="Bỏ xác nhận" size="sm" variant="danger">
              <Field label="Lý do" required><Input name="reason" required /></Field>
            </ActionForm>
          )}
          {!kpi && !hr && <p className="text-sm text-muted">Phòng Hành chính - Kế toán chưa lập KPI Công ty tháng này.</p>}
        </Card>
      </div>

      <Card
        title={`3. Bảng lương tháng ${label}`}
        badge={approved ? <Badge tone="green">Đã duyệt {formatDateTime(payroll!.approvedAt)} - {payroll!.approvedBy?.name}</Badge> : payroll ? <Badge tone="amber">Nháp, chờ Giám đốc duyệt</Badge> : <Badge tone="gray">Chưa lập</Badge>}
        actions={hr && !approved ? <ActionForm action={calculatePayroll.bind(null, key)} submitLabel={payroll ? 'Tính lại' : 'Lập bảng lương'} size="sm" inline /> : undefined}
        className="mb-6"
      >
        {stale.length > 0 && (
          <div className="mb-4"><Notice tone="red">Cần tính lại trước khi duyệt: {stale.join('; ')}.</Notice></div>
        )}
        {!payroll && (
          <EmptyState title="Chưa lập bảng lương">
            Điều kiện lập: công tháng đã chốt ({closed ? 'đạt' : 'chưa'}), KPI Công ty đã được Chủ tịch HĐTV xác nhận ({kpi?.confirmedAt ? 'đạt' : 'chưa'}).
          </EmptyState>
        )}
        {payroll && (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <Stat label="KPI Công ty, vùng" value={`${pct(payroll.kpi)} · vùng ${payroll.zone}`} hint={ZONE_LABEL[payroll.zone as 1 | 2 | 3]} />
              <Stat label="Hệ số giới hạn quỹ" value={payroll.fundCoef.toLocaleString('vi-VN', { maximumFractionDigits: 4 })} hint="(Quỹ được chi - Lương HĐLĐ nhân sự cố định) / Tổng thưởng năng suất; tối đa 1" tone={payroll.fundCoef < 1 ? 'warn' : 'default'} />
              <Stat label="Quỹ thưởng vượt chuẩn" value={formatVnd(payroll.excessFund)} />
              <Stat label="Quỹ lương còn lại" value={formatVnd(payroll.fundRemaining)} hint={`Quỹ được chi ${formatVnd(payroll.fundAvailable)}`} />
            </div>
            <Table>
              <thead>
                <tr>
                  <Th>Nhân viên</Th>
                  <Th className="text-right">Ngày công</Th>
                  <Th className="text-right">Lương HĐLĐ, phụ cấp</Th>
                  <Th className="text-right">Điểm KPI, hệ số</Th>
                  <Th className="text-right">Thưởng năng suất</Th>
                  <Th className="text-right">Thưởng vượt chuẩn</Th>
                  <Th className="text-right">Làm thêm giờ</Th>
                  <Th className="text-right">Ăn ca, hỗ trợ</Th>
                  <Th className="text-right">Ngừng việc, thưởng khác</Th>
                  <Th className="text-right">Tổng thu nhập</Th>
                  <Th className="text-right">BH người LĐ</Th>
                  <Th className="text-right">Thuế TNCN</Th>
                  <Th className="text-right">Khấu trừ khác</Th>
                  <Th className="text-right">Thực lĩnh</Th>
                  <Th className="text-right">BH, KPCĐ Công ty</Th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.id} className="border-t border-line align-top">
                    <Td className="min-w-56">
                      <Link href={`/in/phieu-luong/${key}?nv=${l.employeeId}`} className="font-semibold text-brand hover:underline">{l.employee.fullName}</Link>
                      <div className="text-xs text-muted">
                        {l.employee.code} · {l.positionName} · {l.gradeCode}/{l.step}
                        {l.kind === 'CT' && ' · lương theo ngày công'}
                        {l.probation && ' · thử việc'}
                      </div>
                    </Td>
                    <Td className="num text-right">{l.payDays.toLocaleString('vi-VN')}</Td>
                    <Td className="num text-right">{v(l.basePay)}</Td>
                    <Td className="num text-right">{l.kind === 'CD' ? <>{l.kpiScore ?? <span className="text-red-700">chưa có</span>} · {l.personalCoef.toLocaleString('vi-VN')}</> : '-'}{l.disciplined && <div className="text-xs text-red-700">kỷ luật</div>}</Td>
                    <Td className="num text-right">{v(l.bonus)}</Td>
                    <Td className="num text-right">{v(l.excessBonus)}</Td>
                    <Td className="num text-right">{v(l.overtimePay)}{l.overtimeHours > 0 && <div className="text-xs text-muted">{l.overtimeHours} giờ</div>}</Td>
                    <Td className="num text-right">{v(l.meal + l.phone + l.fuel + l.farSiteFuel)}</Td>
                    <Td className="num text-right">{v(l.stopPay + l.otherBonus)}</Td>
                    <Td className="num text-right font-semibold">{v(l.gross)}</Td>
                    <Td className="num text-right">{v(l.empInsurance)}</Td>
                    <Td className="num text-right">{v(l.tax)}</Td>
                    <Td className="num text-right">{v(l.otherDeduction)}</Td>
                    <Td className="num text-right font-semibold">{v(l.net)}</Td>
                    <Td className="num text-right">{v(l.coBhxh + l.coBhyt + l.coBhtn + l.kpcd)}</Td>
                  </tr>
                ))}
                <tr className="border-t-2 border-line font-semibold">
                  <Td>Cộng ({lines.length} người)</Td>
                  <Td />
                  <Td className="num text-right">{v(sum((l) => l.basePay))}</Td>
                  <Td />
                  <Td className="num text-right">{v(sum((l) => l.bonus))}</Td>
                  <Td className="num text-right">{v(sum((l) => l.excessBonus))}</Td>
                  <Td className="num text-right">{v(sum((l) => l.overtimePay))}</Td>
                  <Td className="num text-right">{v(sum((l) => l.meal + l.phone + l.fuel + l.farSiteFuel))}</Td>
                  <Td className="num text-right">{v(sum((l) => l.stopPay + l.otherBonus))}</Td>
                  <Td className="num text-right">{v(sum((l) => l.gross))}</Td>
                  <Td className="num text-right">{v(sum((l) => l.empInsurance))}</Td>
                  <Td className="num text-right">{v(sum((l) => l.tax))}</Td>
                  <Td className="num text-right">{v(sum((l) => l.otherDeduction))}</Td>
                  <Td className="num text-right">{v(sum((l) => l.net))}</Td>
                  <Td className="num text-right">{v(sum((l) => l.coBhxh + l.coBhyt + l.coBhtn + l.kpcd))}</Td>
                </tr>
              </tbody>
            </Table>
            <p className="mt-3 text-xs text-muted">
              Tổng chi phí tiền lương của Công ty (thu nhập và bảo hiểm, KPCĐ Công ty đóng): {formatVnd(sum((l) => l.totalCost))} đồng. Lập: {payroll.createdBy.name}, tính lần cuối {formatDateTime(payroll.updatedAt)}.
              Sửa hồ sơ nhân viên, hợp đồng lao động sau lần tính này thì bấm Tính lại.
            </p>
          </>
        )}
      </Card>

      {editableLines && lines.length > 0 && (
        <Card title="4. Điểm KPI cá nhân, kỷ luật, thưởng khác, khấu trừ" className="mb-6">
          <p className="mb-3 text-sm text-muted">
            Nhân viên có phiếu KPI đã duyệt tại mục <Link href={`/kpi?thang=${key}`} className="text-brand underline">KPI cá nhân</Link> lấy điểm và kỷ luật từ phiếu. Nhân viên khác nhập điểm tại đây. Điểm KPI cá nhân theo 02.5 (0 đến 120): từ {policy.personalFullScore} hệ số 1,0; từ {policy.personalMidScore} hệ số {policy.personalMidCoef.toLocaleString('vi-VN')}; dưới {policy.personalMidScore} hệ số 0.
            Bị kỷ luật trong tháng: hệ số tối đa {policy.disciplineMaxCoef.toLocaleString('vi-VN')}. Điểm KPI của Giám đốc do Chủ tịch HĐTV nhập (02.5 Điều 6.1).
            Khấu trừ bồi thường thiệt hại không quá 30% tiền lương thực trả sau bảo hiểm, thuế (Điều 102 BLLĐ).
          </p>
          <ActionForm action={saveLineInputs.bind(null, key)} submitLabel="Lưu và tính lại" size="sm" key={payroll!.updatedAt.toISOString()}>
            <Table>
              <thead>
                <tr>
                  <Th>Nhân viên</Th>
                  <Th>Điểm KPI</Th>
                  <Th>Kỷ luật</Th>
                  <Th>Thưởng khác (đồng), nội dung</Th>
                  <Th>Khấu trừ khác (đồng), nội dung</Th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => {
                  const director = l.employee.positionId === 'GD'
                  const sheetScore = fromSheet.has(l.employeeId)
                  const scoreEditable = l.kind === 'CD' && !sheetScore && (director ? user.isChairman : hr)
                  const cap = maxCompensationDeduction(l.gross, l.empInsurance, l.tax)
                  return (
                    <tr key={l.id} className="border-t border-line align-top">
                      <Td>
                        <span className="font-semibold">{l.employee.fullName}</span>
                        <div className="text-xs text-muted">{l.positionName}</div>
                      </Td>
                      <Td>
                        {scoreEditable ? (
                          <Input name={`score-${l.id}`} aria-label={`Điểm KPI ${l.employee.fullName}`} inputMode="decimal" defaultValue={l.kpiScore ?? ''} className="w-20" />
                        ) : (
                          <span className="text-sm">
                            {l.kind === 'CT' ? 'Không áp dụng' : (l.kpiScore?.toLocaleString('vi-VN') ?? 'chưa có')}
                            {sheetScore ? <div className="text-xs text-muted">Theo phiếu KPI đã duyệt</div> : director && l.kind === 'CD' && <div className="text-xs text-muted">Chủ tịch HĐTV nhập</div>}
                          </span>
                        )}
                      </Td>
                      {hr ? (
                        <>
                          <Td>
                            <input type="hidden" name={`present-${l.id}`} value="1" />
                            {sheetScore ? <span className="text-sm">{l.disciplined ? 'Có (phiếu KPI)' : '-'}</span> : <input type="checkbox" name={`disc-${l.id}`} aria-label={`Kỷ luật ${l.employee.fullName}`} defaultChecked={l.disciplined} className="size-4 accent-brand" />}
                          </Td>
                          <Td>
                            <div className="flex gap-2">
                              <Input name={`bonus-${l.id}`} aria-label={`Thưởng khác ${l.employee.fullName}`} inputMode="numeric" defaultValue={l.otherBonus || ''} className="w-32" />
                              <Input name={`bonusNote-${l.id}`} aria-label={`Nội dung thưởng ${l.employee.fullName}`} defaultValue={l.otherBonusNote ?? ''} placeholder="VD: thưởng phát triển KH QC-KD-01" />
                            </div>
                          </Td>
                          <Td>
                            <div className="flex gap-2">
                              <Input name={`ded-${l.id}`} aria-label={`Khấu trừ ${l.employee.fullName}`} inputMode="numeric" defaultValue={l.otherDeduction || ''} className="w-32" />
                              <Input name={`dedNote-${l.id}`} aria-label={`Nội dung khấu trừ ${l.employee.fullName}`} defaultValue={l.otherDeductionNote ?? ''} placeholder="Tạm ứng, bồi thường" />
                            </div>
                            <div className="mt-1 text-xs text-muted">Bồi thường tối đa {formatVnd(cap)}</div>
                          </Td>
                        </>
                      ) : (
                        <>
                          <Td>{l.disciplined ? 'Có' : '-'}</Td>
                          <Td>{v(l.otherBonus)}</Td>
                          <Td>{v(l.otherDeduction)}</Td>
                        </>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </Table>
          </ActionForm>
        </Card>
      )}

      {payroll && can.approvePayroll(user) && (
        <Card title="5. Giám đốc duyệt bảng lương">
          {approved ? (
            <ActionForm action={reopenPayroll.bind(null, key)} submitLabel="Mở lại bảng lương" size="sm" variant="danger" confirm="Mở lại bảng lương đã duyệt?">
              <Field label="Lý do mở lại" required><Input name="reason" required /></Field>
            </ActionForm>
          ) : (
            <>
              <p className="mb-3 text-sm text-muted">
                Điều kiện: phiếu KPI cá nhân của tháng đã duyệt hết{openSheets ? ` (còn ${openSheets} phiếu chưa duyệt)` : ''}; bảng lương tính sau lần chốt công, xác nhận KPI Công ty, duyệt phiếu KPI gần nhất; nhân sự cố định có đủ điểm KPI cá nhân khi KPI Công ty từ {pct(policy.kpiZone2Pct)}.
                Sau khi duyệt, bảng lương, KPI Công ty và công tháng không sửa được.
              </p>
              <ActionForm action={approvePayroll.bind(null, key)} submitLabel="Duyệt bảng lương" size="sm" confirm="Duyệt bảng lương tháng này?" />
            </>
          )}
        </Card>
      )}
    </>
  )
}
