import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Badge, ButtonLink, Card, EmptyState, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { formatDate, todayVN } from '@/lib/rules/dates'
import { formatVnd } from '@/lib/rules/money'
import { insuranceEquivalentPct, minDayRate } from '@/lib/rules/casual'
import { CASUAL_STATUS, getCasualPolicy, taxSummary } from '@/lib/queries/casual'

export const metadata = { title: 'Công nhật, khoán' }

function parseMonth(s: string | undefined): { year: number; month: number } | null {
  const m = s ? /^(\d{4})-(\d{2})$/.exec(s) : null
  if (!m) return null
  const month = Number(m[2])
  return month >= 1 && month <= 12 ? { year: Number(m[1]), month } : null
}
const key = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`

/** Tiền công nhật (hợp đồng lao động dưới 01 tháng), khoán việc theo công trình (02.4 Điều 7.9, 7a) */
export default async function CasualPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  if (!can.viewHr(user)) redirect('/')
  const sp = await searchParams
  const today = todayVN()
  const m = parseMonth(sp.thang) ?? { year: today.getUTCFullYear(), month: today.getUTCMonth() + 1 }
  const start = new Date(Date.UTC(m.year, m.month - 1, 1))
  const end = new Date(Date.UTC(m.year, m.month, 1))
  const prev = m.month === 1 ? key(m.year - 1, 12) : key(m.year, m.month - 1)
  const next = m.month === 12 ? key(m.year + 1, 1) : key(m.year, m.month + 1)
  const [rows, paid, waiting, policy] = await Promise.all([
    prisma.casualPayment.findMany({
      where: { toDate: { gte: start, lt: end } },
      orderBy: [{ toDate: 'asc' }, { ref: 'asc' }],
      include: { worker: { select: { fullName: true } }, contract: { select: { projectCode: true } } },
    }),
    prisma.casualPayment.findMany({ where: { status: 'DA_CHI', paidAt: { gte: start, lt: end } }, include: { worker: { select: { fullName: true, hasTaxCode: true } } } }),
    prisma.casualPayment.findMany({
      where: { status: { in: ['NHAP', 'DA_DUYET'] } },
      orderBy: [{ status: 'desc' }, { toDate: 'asc' }],
      include: { worker: { select: { fullName: true } } },
    }),
    getCasualPolicy(),
  ])
  const tax = taxSummary(paid)
  const sum = (k: 'gross' | 'insurance' | 'pit' | 'net') => rows.reduce((s, r) => s + r[k], 0)
  const label = `${String(m.month).padStart(2, '0')}/${m.year}`
  return (
    <>
      <PageHeader
        title="Công nhật, khoán"
        description="Phiếu thanh toán tiền công cho người làm công nhật (hợp đồng lao động dưới 01 tháng, Mẫu HĐ-NS-01A) và khoán việc (hợp đồng dịch vụ, Mẫu HĐ-NS-03). Phòng Hành chính - Kế toán lập, Giám đốc duyệt, ghi chi phí nhân công của công trình."
        actions={
          <div className="flex gap-2">
            <ButtonLink href="/cong-nhat/nguoi-lam" variant="secondary">Người làm</ButtonLink>
            {can.manageHr(user) && <ButtonLink href="/cong-nhat/moi">+ Phiếu thanh toán</ButtonLink>}
          </div>
        }
      />
      <div className="mb-4">
        <Notice tone="indigo">
          Công nhật: đơn giá ngày công không thấp hơn {formatVnd(minDayRate(policy))} đồng; mỗi kỳ trả không quá {policy.casualPayPeriodDays} ngày; Công ty trả thêm khoản tương đương mức đóng BHXH, BHYT, BHTN
          ({insuranceEquivalentPct(policy).toLocaleString('vi-VN')}%, khoản 3 Điều 168 BLLĐ). Làm từ đủ 01 tháng phải ký hợp đồng lao động, đóng bảo hiểm (mục Nhân sự).
          Khấu trừ thuế TNCN {policy.shortTermTaxPct.toLocaleString('vi-VN')}% khoản chi từ {formatVnd(policy.shortTermTaxThreshold)} đồng/lần, trừ người đã nộp bản cam kết (Nghị định 253/2026/NĐ-CP Điều 50).
          Khoản chi từ {formatVnd(policy.cashPayLimit)} đồng phải chuyển khoản.
        </Notice>
      </div>
      {waiting.length > 0 && (
        <Card title="Chờ Giám đốc duyệt, chờ chi (mọi tháng)" className="mb-6">
          <ul className="space-y-1 text-sm">
            {waiting.map((w) => (
              <li key={w.id}>
                <Link href={`/cong-nhat/${w.id}`} className="font-semibold text-brand hover:underline">{w.ref}</Link> {w.worker.fullName}, {formatDate(w.fromDate)} - {formatDate(w.toDate)}, thực nhận {formatVnd(w.net)}{' '}
                <Badge tone={CASUAL_STATUS[w.status]?.tone}>{CASUAL_STATUS[w.status]?.label}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="mb-4 flex items-center gap-4 text-sm">
        <Link href={`/cong-nhat?thang=${prev}`} className="text-brand hover:underline">← Tháng trước</Link>
        <span className="font-semibold">Tháng {label}</span>
        <Link href={`/cong-nhat?thang=${next}`} className="text-brand hover:underline">Tháng sau →</Link>
      </div>
      <Card title={`Phiếu thanh toán có ngày kết thúc trong tháng ${label}`} className="mb-6">
        {rows.length ? (
          <Table>
            <thead>
              <tr><Th>Số phiếu</Th><Th>Người làm</Th><Th>Công việc</Th><Th className="text-right">Tiền công</Th><Th className="text-right">Trả thêm thay BH</Th><Th className="text-right">Thuế TNCN</Th><Th className="text-right">Thực nhận</Th><Th>Trạng thái</Th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-line align-top">
                  <Td><Link href={`/cong-nhat/${r.id}`} className="font-semibold text-brand hover:underline">{r.ref}</Link></Td>
                  <Td>{r.worker.fullName}<div className="text-xs text-muted">{r.kind === 'CONG_NHAT' ? 'Công nhật' : 'Khoán việc'}</div></Td>
                  <Td className="text-sm">{r.description}<div className="text-xs text-muted">{formatDate(r.fromDate)} - {formatDate(r.toDate)}{r.contract?.projectCode ? ` · ${r.contract.projectCode}` : ''}</div></Td>
                  <Td className="num text-right">{formatVnd(r.gross)}</Td>
                  <Td className="num text-right">{formatVnd(r.insurance)}</Td>
                  <Td className="num text-right">{formatVnd(r.pit)}</Td>
                  <Td className="num text-right font-semibold">{formatVnd(r.net)}</Td>
                  <Td><Badge tone={CASUAL_STATUS[r.status]?.tone}>{CASUAL_STATUS[r.status]?.label ?? r.status}</Badge></Td>
                </tr>
              ))}
              <tr className="border-t border-line font-semibold">
                <Td colSpan={3}>Cộng</Td>
                <Td className="num text-right">{formatVnd(sum('gross'))}</Td>
                <Td className="num text-right">{formatVnd(sum('insurance'))}</Td>
                <Td className="num text-right">{formatVnd(sum('pit'))}</Td>
                <Td className="num text-right">{formatVnd(sum('net'))}</Td>
                <Td />
              </tr>
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa có phiếu trong tháng">Lập phiếu tại &quot;+ Phiếu thanh toán&quot; sau khi có bảng chấm công hoặc biên bản nghiệm thu khối lượng.</EmptyState>
        )}
      </Card>
      <Card title={`Tổng hợp thuế TNCN đã khấu trừ, chi trả trong tháng ${label}`}>
        <p className="mb-3 text-sm text-muted">Căn cứ kê khai thuế TNCN khấu trừ tại nguồn và cấp chứng từ khấu trừ thuế cho người nhận. Chỉ gồm phiếu đã chi.</p>
        {tax.length ? (
          <Table>
            <thead><tr><Th>Người nhận</Th><Th>Mã số thuế</Th><Th className="text-right">Số lần chi</Th><Th className="text-right">Thu nhập chịu thuế</Th><Th className="text-right">Thuế đã khấu trừ</Th></tr></thead>
            <tbody>
              {tax.map((t) => (
                <tr key={t.name} className="border-t border-line">
                  <Td>{t.name}</Td>
                  <Td className="text-sm">{t.hasTaxCode ? 'Đã có' : <span className="text-amber-700">Chưa có</span>}</Td>
                  <Td className="num text-right">{t.count}</Td>
                  <Td className="num text-right">{formatVnd(t.taxable)}</Td>
                  <Td className="num text-right font-semibold">{formatVnd(t.pit)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa có khoản chi trong tháng" />
        )}
      </Card>
    </>
  )
}
