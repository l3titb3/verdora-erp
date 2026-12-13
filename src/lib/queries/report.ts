import type { ActivityType } from '@prisma/client'
import { prisma } from '../db'
import type { SessionUser } from '../auth'
import { getCompany } from '../settings'
import { contractScope, opportunityScope, quoteScope, receivableScope, retailScope, seesAll } from '../permissions'
import { ACTIVITY_LABEL, CONTRACT_STATUS_LABEL, PAYMENT_METHOD_LABEL, PLAN_LINES, QUOTE_STATUS_LABEL, RETAIL_CHANNEL_LABEL, STAGE_LABEL } from '../labels'
import { addDays, dateOnlyToInstant, formatDate, formatDateTime, instantToDateOnly, todayVN } from '../rules/dates'
import { agingBucket } from '../rules/aging'
import { currentStep, isStepOverdue, MIN_SURVIVAL_RATE, PROJECT_STEPS } from '../rules/project'
import { emptyCosts, OVERRUN_REPORT_PERCENT, overrunPercent, projectProfit, sumCosts, type CostCategory } from '../rules/settlement'
import { inPeriod, type ReportPeriod } from '../rules/report-period'
import type { ReportBlock, ReportData, ReportSheet } from '../report-format'
import { SIGNED_STATUSES } from './dashboard'

/** Hoạt động tính là lượt tiếp cận, chăm sóc khách hàng */
const CONTACT_TYPES: ActivityType[] = ['GOI_DIEN', 'ZALO', 'GAP_MAT', 'EMAIL', 'KHAO_SAT', 'GUI_BAO_GIA']
const NO_LINE = 'Chưa gán mảng kế hoạch'

const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0)

/**
 * Báo cáo tuần, tháng theo 01.2 Quy chế tổ chức và hoạt động (Phòng KD: doanh số, khách hàng tiềm năng, công nợ hằng tuần;
 * Phòng KT: tiến độ hằng tuần; HCKT: kết quả kinh doanh hằng tháng). Phạm vi dữ liệu theo quyền người xem.
 */
export async function buildReport(user: SessionUser, period: ReportPeriod): Promise<ReportData> {
  const company = await getCompany()
  const from = dateOnlyToInstant(period.start)
  const toExcl = dateOnlyToInstant(addDays(period.end, 1))
  const today = todayVN()
  /** Ngày chốt số dư: ngày cuối kỳ, hoặc hôm nay nếu kỳ chưa kết thúc */
  const asOf = period.end < today ? period.end : today
  const cScope = contractScope(user)

  const [signed, completed, payments, newOpps, openOpps, sentQuotes, closedQuotes, activities, receivables, projects] = await Promise.all([
    prisma.contract.findMany({
      where: { AND: [cScope, { status: { in: SIGNED_STATUSES }, signDate: { gte: period.start, lte: period.end } }] },
      orderBy: [{ signDate: 'asc' }, { number: 'asc' }],
      include: { customer: { select: { name: true } }, segment: { select: { name: true, planLine: true } }, owner: { select: { name: true } } },
    }),
    prisma.contract.findMany({
      where: { AND: [cScope, { completedAt: { gte: from, lt: toExcl } }] },
      include: { segment: { select: { id: true, name: true, planLine: true } } },
    }),
    prisma.payment.findMany({
      where: { date: { gte: period.start, lte: period.end }, receivable: receivableScope(user) },
      orderBy: { date: 'asc' },
      include: {
        customer: { select: { name: true } },
        receivable: { select: { description: true, docNo: true, contract: { select: { number: true, segment: { select: { id: true, name: true, planLine: true } } } } } },
      },
    }),
    prisma.opportunity.findMany({
      where: { AND: [opportunityScope(user), { receivedAt: { gte: from, lt: toExcl } }] },
      orderBy: { receivedAt: 'asc' },
      include: { customer: { select: { name: true } }, segment: { select: { name: true } }, owner: { select: { name: true } } },
    }),
    prisma.opportunity.findMany({
      where: { AND: [opportunityScope(user), { stage: { notIn: ['THANG', 'THUA'] } }] },
      select: { stage: true, expectedValue: true },
    }),
    prisma.quote.findMany({
      where: { AND: [quoteScope(user), { sentAt: { gte: from, lt: toExcl } }] },
      orderBy: { sentAt: 'asc' },
      include: { customer: { select: { name: true } } },
    }),
    prisma.quote.groupBy({
      by: ['status'],
      where: { AND: [quoteScope(user), { status: { in: ['THANG', 'THUA'] }, closedAt: { gte: from, lt: toExcl } }] },
      _count: true,
      _sum: { subtotal: true },
    }),
    prisma.activity.findMany({
      where: {
        type: { in: CONTACT_TYPES },
        doneAt: { gte: from, lt: toExcl },
        ...(seesAll(user) ? {} : { assigneeId: user.id }),
      },
      select: { type: true, assignee: { select: { name: true } } },
    }),
    prisma.receivable.findMany({
      where: { AND: [receivableScope(user), { issueDate: { lte: asOf } }] },
      include: {
        customer: { select: { name: true, owner: { select: { name: true } } } },
        payments: { where: { date: { lte: asOf } }, select: { amount: true } },
      },
    }),
    prisma.contract.findMany({
      where: { AND: [cScope, { projectCode: { not: null } }, { status: { in: ['DA_KY', 'HOAN_THANH'] } }] },
      orderBy: { projectCode: 'asc' },
      include: {
        customer: { select: { name: true } },
        projectSteps: true,
        progressReports: { where: { date: { lte: period.end } }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 1 },
        warrantyChecks: { where: { checkDate: { lte: period.end } }, orderBy: { checkDate: 'desc' }, take: 1 },
        budget: true,
        costs: { where: { status: 'DA_DUYET' }, select: { category: true, amount: true } },
      },
    }),
  ])

  // ---- Doanh số
  const byLine = new Map<string, { count: number; value: number; total: number }>()
  const byOwner = new Map<string, { count: number; value: number; total: number }>()
  for (const c of signed) {
    const line = c.segment.planLine ?? NO_LINE
    const owner = c.owner?.name ?? 'Chưa giao'
    for (const [m, k] of [[byLine, line], [byOwner, owner]] as const) {
      const v = m.get(k) ?? { count: 0, value: 0, total: 0 }
      v.count++
      v.value += c.value
      v.total += c.total
      m.set(k, v)
    }
  }
  const lineKeys = [...Object.keys(PLAN_LINES), ...(byLine.has(NO_LINE) ? [NO_LINE] : [])]
  const signedValue = sum(signed, (c) => c.value)
  const signedTotal = sum(signed, (c) => c.total)

  const sales: ReportSheet = {
    name: 'Doanh so',
    title: 'Doanh số: hợp đồng ký trong kỳ',
    blocks: [
      {
        title: 'Theo mảng kế hoạch kinh doanh (L1 - L6)',
        columns: [
          { header: 'Mảng', style: 'text', width: 10 },
          { header: 'Tên mảng', style: 'text', width: 42 },
          { header: 'Số hợp đồng', style: 'int', width: 12 },
          { header: 'Giá trị chưa VAT', style: 'money', width: 18 },
          { header: 'Giá trị gồm VAT', style: 'money', width: 18 },
        ],
        rows: lineKeys.map((k) => {
          const v = byLine.get(k)
          return [k === NO_LINE ? '' : k, PLAN_LINES[k] ?? k, v?.count ?? 0, v?.value ?? 0, v?.total ?? 0]
        }),
        total: ['Cộng', '', signed.length, signedValue, signedTotal],
      },
      {
        title: 'Theo nhân viên phụ trách',
        columns: [
          { header: 'Nhân viên', style: 'text', width: 28 },
          { header: 'Số hợp đồng', style: 'int', width: 12 },
          { header: 'Giá trị chưa VAT', style: 'money', width: 18 },
          { header: 'Giá trị gồm VAT', style: 'money', width: 18 },
        ],
        rows: [...byOwner.entries()].sort((a, b) => b[1].value - a[1].value).map(([k, v]) => [k, v.count, v.value, v.total]),
        total: ['Cộng', signed.length, signedValue, signedTotal],
        empty: 'Không có hợp đồng ký trong kỳ.',
      },
      {
        title: 'Danh sách hợp đồng ký',
        columns: [
          { header: 'Số hợp đồng', style: 'text', width: 22 },
          { header: 'Ngày ký', style: 'text', width: 12 },
          { header: 'Khách hàng', style: 'text', width: 32 },
          { header: 'Mảng', style: 'text', width: 26 },
          { header: 'L', style: 'text', width: 6 },
          { header: 'Phụ trách', style: 'text', width: 22 },
          { header: 'Giá trị chưa VAT', style: 'money', width: 18 },
          { header: 'Thuế GTGT', style: 'money', width: 15 },
          { header: 'Giá trị gồm VAT', style: 'money', width: 18 },
        ],
        rows: signed.map((c) => [c.number, formatDate(c.signDate), c.customer.name, c.segment.name, c.segment.planLine ?? '', c.owner?.name ?? '', c.value, c.vatAmount, c.total]),
        total: ['Cộng', '', '', '', '', '', signedValue, sum(signed, (c) => c.vatAmount), signedTotal],
        empty: 'Không có hợp đồng ký trong kỳ.',
      },
    ],
  }

  // ---- Khách hàng tiềm năng
  const stageRows = (['TIEP_NHAN', 'KHAO_SAT', 'BAO_GIA', 'DAM_PHAN'] as const).map((s) => {
    const xs = openOpps.filter((o) => o.stage === s)
    return [STAGE_LABEL[s], xs.length, sum(xs, (o) => o.expectedValue)]
  })
  const actByUser = new Map<string, Record<string, number>>()
  for (const a of activities) {
    const k = a.assignee?.name ?? 'Chưa giao'
    const v = actByUser.get(k) ?? {}
    v[a.type] = (v[a.type] ?? 0) + 1
    actByUser.set(k, v)
  }
  const won = closedQuotes.find((q) => q.status === 'THANG')
  const lost = closedQuotes.find((q) => q.status === 'THUA')

  const leads: ReportSheet = {
    name: 'Khach hang tiem nang',
    title: 'Khách hàng tiềm năng, báo giá, hoạt động chăm sóc',
    blocks: [
      {
        title: 'Cơ hội mới tiếp nhận trong kỳ',
        columns: [
          { header: 'Mã cơ hội', style: 'text', width: 16 },
          { header: 'Ngày tiếp nhận', style: 'text', width: 14 },
          { header: 'Khách hàng', style: 'text', width: 32 },
          { header: 'Nhu cầu', style: 'text', width: 32 },
          { header: 'Mảng', style: 'text', width: 24 },
          { header: 'Nguồn', style: 'text', width: 18 },
          { header: 'Phụ trách', style: 'text', width: 22 },
          { header: 'Giá trị dự kiến', style: 'money', width: 16 },
          { header: 'Giai đoạn hiện tại', style: 'text', width: 16 },
        ],
        rows: newOpps.map((o) => [o.code, formatDate(instantToDateOnly(o.receivedAt)), o.customer.name, o.title, o.segment.name, o.source ?? '', o.owner?.name ?? '', o.expectedValue, STAGE_LABEL[o.stage]]),
        total: ['Cộng', `${newOpps.length} cơ hội`, '', '', '', '', '', sum(newOpps, (o) => o.expectedValue), ''],
        empty: 'Không có cơ hội mới trong kỳ.',
      },
      {
        title: `Cơ hội đang theo đuổi theo giai đoạn (tại thời điểm lập báo cáo ${formatDate(today)})`,
        columns: [
          { header: 'Giai đoạn', style: 'text', width: 22 },
          { header: 'Số cơ hội', style: 'int', width: 12 },
          { header: 'Giá trị dự kiến', style: 'money', width: 18 },
        ],
        rows: stageRows,
        total: ['Cộng', openOpps.length, sum(openOpps, (o) => o.expectedValue)],
      },
      {
        title: 'Báo giá gửi khách trong kỳ',
        columns: [
          { header: 'Số báo giá', style: 'text', width: 22 },
          { header: 'Ngày gửi', style: 'text', width: 12 },
          { header: 'Khách hàng', style: 'text', width: 32 },
          { header: 'Giá trị chưa VAT', style: 'money', width: 18 },
          { header: 'Tình trạng hiện tại', style: 'text', width: 18 },
        ],
        rows: sentQuotes.map((q) => [q.number, formatDate(q.sentAt ? instantToDateOnly(q.sentAt) : null), q.customer.name, q.subtotal, QUOTE_STATUS_LABEL[q.status]]),
        total: ['Cộng', `${sentQuotes.length} báo giá`, '', sum(sentQuotes, (q) => q.subtotal), ''],
        empty: 'Không có báo giá gửi trong kỳ.',
      },
      {
        title: 'Kết quả báo giá đóng trong kỳ',
        columns: [
          { header: 'Kết quả', style: 'text', width: 22 },
          { header: 'Số báo giá', style: 'int', width: 12 },
          { header: 'Giá trị chưa VAT', style: 'money', width: 18 },
        ],
        rows: [
          ['Thắng', won?._count ?? 0, won?._sum.subtotal ?? 0],
          ['Thua', lost?._count ?? 0, lost?._sum.subtotal ?? 0],
        ],
      },
      {
        title: 'Hoạt động tiếp cận, chăm sóc khách hàng đã thực hiện trong kỳ',
        columns: [
          { header: 'Nhân viên', style: 'text', width: 24 },
          ...CONTACT_TYPES.map((t) => ({ header: ACTIVITY_LABEL[t], style: 'int' as const, width: 12 })),
          { header: 'Tổng', style: 'int', width: 10 },
        ],
        rows: [...actByUser.entries()].map(([k, v]) => [k, ...CONTACT_TYPES.map((t) => v[t] ?? 0), sum(CONTACT_TYPES, (t) => v[t] ?? 0)]),
        total: ['Cộng', ...CONTACT_TYPES.map((t) => activities.filter((a) => a.type === t).length), activities.length],
        empty: 'Chưa ghi nhận hoạt động hoàn thành trong kỳ.',
        note: 'Định mức tham chiếu: nhân viên kinh doanh tối thiểu 15 lượt tiếp cận mới/tuần (02.1 Mô tả công việc).',
      },
    ],
  }

  // ---- Công nợ: số dư tại ngày chốt (chỉ tính tiền thu đến ngày chốt)
  type Aging = { owner: string; TRONG_HAN: number; QH_1_30: number; QH_31_60: number; QH_61_90: number; QH_TREN_90: number }
  const byCustomer = new Map<string, Aging>()
  for (const r of receivables) {
    const paid = sum(r.payments, (p) => p.amount)
    const bucket = agingBucket({ amount: r.amount, paidAmount: paid, dueDate: r.dueDate }, asOf)
    if (bucket === 'DA_THU_DU') continue
    const v = byCustomer.get(r.customer.name) ?? { owner: r.customer.owner?.name ?? '', TRONG_HAN: 0, QH_1_30: 0, QH_31_60: 0, QH_61_90: 0, QH_TREN_90: 0 }
    v[bucket] += Math.max(0, r.amount - paid)
    byCustomer.set(r.customer.name, v)
  }
  const buckets = ['TRONG_HAN', 'QH_1_30', 'QH_31_60', 'QH_61_90', 'QH_TREN_90'] as const
  const debtRows = [...byCustomer.entries()].sort((a, b) => a[0].localeCompare(b[0], 'vi'))
  const bucketTotal = (b: (typeof buckets)[number]) => sum(debtRows, ([, v]) => v[b])
  const totalDebt = sum(buckets as unknown as (typeof buckets)[number][], bucketTotal)
  const over30 = bucketTotal('QH_31_60') + bucketTotal('QH_61_90') + bucketTotal('QH_TREN_90')
  const over30Ratio = totalDebt > 0 ? (over30 / totalDebt) * 100 : 0
  const cashIn = sum(payments, (p) => p.amount)

  const debt: ReportSheet = {
    name: 'Cong no',
    title: 'Thu tiền và công nợ phải thu',
    blocks: [
      {
        title: 'Tiền thu trong kỳ (gồm VAT)',
        columns: [
          { header: 'Ngày thu', style: 'text', width: 12 },
          { header: 'Khách hàng', style: 'text', width: 32 },
          { header: 'Nội dung khoản phải thu', style: 'text', width: 36 },
          { header: 'Hợp đồng', style: 'text', width: 22 },
          { header: 'Hình thức', style: 'text', width: 14 },
          { header: 'Số tiền', style: 'money', width: 18 },
        ],
        rows: payments.map((p) => [formatDate(p.date), p.customer.name, p.receivable.description, p.receivable.contract?.number ?? '', PAYMENT_METHOD_LABEL[p.method], p.amount]),
        total: ['Cộng', '', '', '', '', cashIn],
        empty: 'Không có khoản thu trong kỳ.',
      },
      {
        title: `Nợ phải thu theo tuổi nợ tại ngày ${formatDate(asOf)}`,
        columns: [
          { header: 'Khách hàng', style: 'text', width: 32 },
          { header: 'Phụ trách', style: 'text', width: 20 },
          { header: 'Trong hạn', style: 'money', width: 16 },
          { header: 'Quá hạn 1-30 ngày', style: 'money', width: 16 },
          { header: 'Quá hạn 31-60 ngày', style: 'money', width: 16 },
          { header: 'Quá hạn 61-90 ngày', style: 'money', width: 16 },
          { header: 'Quá hạn trên 90 ngày', style: 'money', width: 16 },
          { header: 'Tổng nợ', style: 'money', width: 18 },
        ],
        rows: debtRows.map(([k, v]) => [k, v.owner, ...buckets.map((b) => v[b]), sum(buckets as unknown as (typeof buckets)[number][], (b) => v[b])]),
        total: ['Cộng', '', ...buckets.map(bucketTotal), totalDebt],
        empty: 'Không có nợ phải thu.',
        note: `Tỷ lệ nợ quá hạn trên 30 ngày: ${over30Ratio.toFixed(1).replace('.', ',')}% tổng nợ phải thu (giới hạn ${company.overdueRatioLimit}%, 05.1). Biện pháp theo tuổi nợ: Điều 7 Quy chế tài chính.`,
      },
    ],
  }

  // ---- Công trình (tình trạng tại thời điểm lập báo cáo; % hoàn thành, kiểm tra bảo hành đến ngày cuối kỳ)
  const projectRows = projects.map((c) => {
    const dates = { codeDate: c.approvedAt ? instantToDateOnly(c.approvedAt) : null, startDate: c.startDate, acceptedDate: c.completedAt ? instantToDateOnly(c.completedAt) : null }
    const late = PROJECT_STEPS.filter((s) => isStepOverdue(s.step, dates, c.projectSteps, today)).map((s) => s.step)
    const step = currentStep(c.projectSteps)
    const b = c.budget
    const budgetSpend = b ? b.materials + b.labor + b.machinery + b.other : null
    const actual = emptyCosts()
    for (const x of c.costs) actual[x.category as CostCategory] += x.amount
    const actualSpend = sumCosts(actual)
    const over = budgetSpend !== null ? overrunPercent(budgetSpend, actualSpend) : null
    return [
      c.projectCode,
      c.customer.name,
      CONTRACT_STATUS_LABEL[c.status],
      c.progressReports[0]?.percent ?? 0,
      step ? `${step}. ${PROJECT_STEPS[step - 1].content.split(';')[0]}` : 'Đã xong 10 bước',
      late.length ? late.join(', ') : '',
      c.warrantyChecks[0]?.survivalRate ?? null,
      budgetSpend,
      actualSpend,
      over,
    ]
  })
  const projectSheet: ReportSheet = {
    name: 'Cong trinh',
    title: 'Tiến độ, chất lượng, chi phí công trình',
    blocks: [
      {
        title: 'Công trình đang thực hiện, đang bảo hành',
        columns: [
          { header: 'Mã công trình', style: 'text', width: 16 },
          { header: 'Khách hàng', style: 'text', width: 30 },
          { header: 'Trạng thái', style: 'text', width: 14 },
          { header: '% hoàn thành', style: 'percent', width: 12 },
          { header: 'Bước đang làm (QT-KT-01)', style: 'text', width: 40 },
          { header: 'Bước quá hạn', style: 'text', width: 12 },
          { header: 'Tỷ lệ cây sống lần kiểm tra gần nhất', style: 'percent', width: 14 },
          { header: 'Chi phí dự toán', style: 'money', width: 16 },
          { header: 'Chi phí thực tế đã duyệt', style: 'money', width: 16 },
          { header: 'Vượt dự toán', style: 'percent', width: 12 },
        ],
        rows: projectRows,
        empty: 'Không có công trình đang thực hiện.',
        note: `Bước quá hạn tính tại ngày lập báo cáo. Chi phí chưa gồm dự phòng bảo hành, chi phí môi giới. Vượt dự toán từ ${OVERRUN_REPORT_PERCENT}% phải báo cáo Giám đốc bằng văn bản (QT-KT-01 mục 4). Tỷ lệ cây sống tối thiểu ${MIN_SURVIVAL_RATE}%.`,
      },
    ],
  }

  // ---- Tổng hợp
  const completedValue = sum(completed, (c) => c.value)
  const lateProjects = projectRows.filter((r) => r[5]).length
  const summaryBlock: ReportBlock = {
    title: 'Chỉ tiêu chính',
    columns: [
      { header: 'Chỉ tiêu', style: 'text', width: 52 },
      { header: 'Số lượng', style: 'int', width: 12 },
      { header: 'Giá trị (đồng)', style: 'money', width: 20 },
    ],
    rows: [
      ['Hợp đồng ký, giá trị chưa VAT', signed.length, signedValue],
      ['Hợp đồng ký, giá trị gồm VAT', signed.length, signedTotal],
      ['Hợp đồng nghiệm thu hoàn thành, giá trị chưa VAT', completed.length, completedValue],
      ['Tiền thu (gồm VAT)', payments.length, cashIn],
      ['Cơ hội mới tiếp nhận, giá trị dự kiến', newOpps.length, sum(newOpps, (o) => o.expectedValue)],
      ['Báo giá gửi khách, giá trị chưa VAT', sentQuotes.length, sum(sentQuotes, (q) => q.subtotal)],
      ['Báo giá thắng, giá trị chưa VAT', won?._count ?? 0, won?._sum.subtotal ?? 0],
      ['Báo giá thua, giá trị chưa VAT', lost?._count ?? 0, lost?._sum.subtotal ?? 0],
      [`Nợ phải thu tại ngày ${formatDate(asOf)} (số lượng: số khách hàng)`, debtRows.length, totalDebt],
      ['Nợ quá hạn trên 30 ngày', null, over30],
      ['Công trình đang thực hiện, đang bảo hành', projectRows.length, null],
      ['Công trình có bước quá hạn (tại ngày lập báo cáo)', lateProjects, null],
    ],
    note: `Tỷ lệ nợ quá hạn trên 30 ngày ${over30Ratio.toFixed(1).replace('.', ',')}% (giới hạn ${company.overdueRatioLimit}%).`,
  }
  const summary: ReportSheet = { name: 'Tong hop', title: 'Tổng hợp', blocks: [summaryBlock] }

  const sheets: ReportSheet[] = [summary, sales, leads, debt, projectSheet]

  // ---- Báo cáo tháng: kết quả kinh doanh theo mảng
  if (period.kind === 'thang') {
    const settled = await prisma.contract.findMany({
      where: { AND: [cScope, { budget: { settledAt: { gte: from, lt: toExcl } } }] },
      include: { segment: { select: { id: true, name: true, planLine: true, contributionFloor: true } }, budget: true, costs: { where: { status: 'DA_DUYET' } } },
    })
    const segments = await prisma.segment.findMany({ orderBy: { sortOrder: 'asc' }, select: { id: true, name: true, planLine: true } })
    type Seg = { signedCount: number; signed: number; completed: number; cash: number; settledCount: number; contribution: number }
    const zero = (): Seg => ({ signedCount: 0, signed: 0, completed: 0, cash: 0, settledCount: 0, contribution: 0 })
    const bySeg = new Map<string, Seg>()
    const get = (id: string) => bySeg.get(id) ?? (bySeg.set(id, zero()), bySeg.get(id)!)
    for (const c of signed) {
      const v = get(c.segmentId)
      v.signedCount++
      v.signed += c.value
    }
    for (const c of completed) get(c.segment.id).completed += c.value
    let cashNoContract = 0
    for (const p of payments) {
      const seg = p.receivable.contract?.segment
      if (seg) get(seg.id).cash += p.amount
      else cashNoContract += p.amount
    }
    for (const c of settled) {
      const b = c.budget!
      const costs = emptyCosts()
      for (const x of c.costs) costs[x.category as CostCategory] += x.amount
      const r = projectProfit({
        revenue: b.settledRevenue ?? c.value,
        costs,
        warrantyReserve: b.warrantyReserve,
        brokerFee: c.brokerFee,
        overheadRate: company.overheadRate,
        contributionFloor: c.segment.contributionFloor,
        collected: 0,
      })
      const v = get(c.segment.id)
      v.settledCount++
      v.contribution += r.contribution
    }
    const segRows = segments.map((s) => {
      const v = bySeg.get(s.id) ?? zero()
      return [s.planLine ?? '', s.name, v.signedCount, v.signed, v.completed, v.cash, v.settledCount, v.contribution]
    })
    if (cashNoContract) segRows.push(['', 'Khoản thu không gắn hợp đồng', 0, 0, 0, cashNoContract, 0, 0])
    const col = (i: number) => sum(segRows, (r) => Number(r[i]) || 0)
    sheets.splice(1, 0, {
      name: 'KQKD theo mang',
      title: 'Kết quả kinh doanh theo mảng',
      blocks: [
        {
          title: 'Theo mảng kinh doanh',
          columns: [
            { header: 'L', style: 'text', width: 6 },
            { header: 'Mảng kinh doanh', style: 'text', width: 34 },
            { header: 'Số HĐ ký', style: 'int', width: 10 },
            { header: 'Giá trị HĐ ký, chưa VAT', style: 'money', width: 18 },
            { header: 'Nghiệm thu hoàn thành, chưa VAT', style: 'money', width: 18 },
            { header: 'Tiền thu, gồm VAT', style: 'money', width: 18 },
            { header: 'Số công trình quyết toán', style: 'int', width: 12 },
            { header: 'LNĐG công trình quyết toán', style: 'money', width: 18 },
          ],
          rows: segRows,
          total: ['', 'Cộng', col(2), col(3), col(4), col(5), col(6), col(7)],
          note: 'LNĐG theo Bảng quyết toán đã chốt trong tháng (05.1 Điều 3, 5; mô hình 05.3). Phần mềm chưa có sổ chi phí chung, kết quả kinh doanh toàn công ty lấy từ sổ kế toán.',
        },
      ],
    })
  }

  // ---- Báo cáo tháng: bán lẻ, bảo hành cây (QC-KD-02 Điều 9.3)
  if (period.kind === 'thang') {
    const rScope = retailScope(user)
    const [retail, claims] = await Promise.all([
      prisma.retailOrder.findMany({ where: { AND: [rScope, { deliveryDate: { gte: period.start, lte: period.end } }] }, select: { channel: true, subtotal: true, total: true } }),
      prisma.retailClaim.findMany({
        where: { status: 'DA_XU_LY', resolvedAt: { gte: from, lt: toExcl }, order: rScope },
        select: { orderId: true, kind: true, result: true, replacedQty: true, value: true, cause: true },
      }),
    ])
    const byChannel = new Map<string, { count: number; subtotal: number; total: number }>()
    for (const o of retail) {
      const v = byChannel.get(o.channel) ?? { count: 0, subtotal: 0, total: 0 }
      v.count++
      v.subtotal += o.subtotal
      v.total += o.total
      byChannel.set(o.channel, v)
    }
    const redelivered = claims.filter((c) => c.kind === 'LOI_GIAO' && c.result === 'GIAO_BU')
    const replaced = claims.filter((c) => c.result === 'THAY_CAY')
    const refunded = claims.filter((c) => c.result === 'HOAN_TIEN')
    const causes = new Map<string, number>()
    for (const c of claims) if (c.cause) causes.set(c.cause, (causes.get(c.cause) ?? 0) + 1)
    sheets.push({
      name: 'Ban le',
      title: 'Bán lẻ, bảo hành cây (QC-KD-02)',
      blocks: [
        {
          title: 'Đơn bán lẻ theo kênh (theo ngày giao hàng)',
          columns: [
            { header: 'Kênh', style: 'text', width: 28 },
            { header: 'Số đơn', style: 'int', width: 10 },
            { header: 'Tiền hàng chưa VAT', style: 'money', width: 18 },
            { header: 'Tổng thanh toán gồm VAT', style: 'money', width: 18 },
          ],
          rows: [...byChannel.entries()].map(([k, v]) => [RETAIL_CHANNEL_LABEL[k] ?? k, v.count, v.subtotal, v.total]),
          total: ['Cộng', retail.length, sum(retail, (o) => o.subtotal), sum(retail, (o) => o.total)],
          empty: 'Không có đơn bán lẻ trong kỳ.',
        },
        {
          title: 'Giao bù, thay cây bảo hành, hoàn tiền đã xử lý trong kỳ',
          columns: [
            { header: 'Nội dung', style: 'text', width: 40 },
            { header: 'Số đơn', style: 'int', width: 10 },
            { header: 'Số cây', style: 'int', width: 10 },
            { header: 'Giá trị (đồng)', style: 'money', width: 18 },
          ],
          rows: [
            ['Giao bù do lỗi của Công ty (Điều 5.2)', new Set(redelivered.map((c) => c.orderId)).size, sum(redelivered, (c) => c.replacedQty), sum(redelivered, (c) => c.value)],
            ['Thay cây bảo hành (Điều 6.2)', new Set(replaced.map((c) => c.orderId)).size, sum(replaced, (c) => c.replacedQty), sum(replaced, (c) => c.value)],
            ['Hoàn tiền (Giám đốc duyệt)', new Set(refunded.map((c) => c.orderId)).size, 0, sum(refunded, (c) => c.value)],
          ],
        },
        {
          title: 'Nguyên nhân chính',
          columns: [
            { header: 'Nguyên nhân', style: 'text', width: 52 },
            { header: 'Số lần', style: 'int', width: 10 },
          ],
          rows: [...causes.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v]),
          empty: 'Không có trường hợp xử lý trong kỳ.',
        },
      ],
    })
  }

  return {
    period,
    companyName: company.name,
    scope: seesAll(user) ? 'Toàn công ty' : `Dữ liệu phụ trách: ${user.name}`,
    generatedAt: formatDateTime(new Date()),
    generatedBy: user.name,
    sheets,
  }
}
