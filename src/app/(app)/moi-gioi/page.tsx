import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Printer } from 'lucide-react'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { Badge, Card, EmptyState, Notice, PageHeader, RuleBadge, Stat, Table, Td, Th, buttonClass } from '@/components/ui'
import { BROKER_KIND_LABEL } from '@/lib/labels'
import { formatVnd } from '@/lib/rules/money'
import { formatDate, todayVN } from '@/lib/rules/dates'
import { brokerContracts, parseQuarter, quarterlyBrokerReport } from '@/lib/queries/broker-report'
import { payoutsAwaiting, registrationsAwaiting } from '@/lib/queries/brokerage'

export const metadata = { title: 'Môi giới, phát triển khách hàng' }

export default async function BrokeragePage({ searchParams }: { searchParams: Promise<{ quy?: string }> }) {
  const user = await requireUser()
  if (!can.viewBrokerage(user)) redirect('/')
  const sp = await searchParams
  const today = todayVN()
  const { year, quarter } = parseQuarter(sp.quy, today)
  const [company, registrations, contracts, report, regAwait, payAwait] = await Promise.all([
    getCompany(),
    prisma.brokerRegistration.findMany({
      orderBy: { registeredAt: 'desc' },
      include: { opportunity: { select: { id: true, code: true, title: true, stage: true, customer: { select: { name: true } }, segment: { select: { name: true } } } } },
    }),
    brokerContracts(),
    quarterlyBrokerReport(year, quarter),
    registrationsAwaiting(user),
    payoutsAwaiting(user),
  ])
  const prev = quarter === 1 ? `${year - 1}-4` : `${year}-${quarter - 1}`
  const next = quarter === 4 ? `${year + 1}-1` : `${year}-${quarter + 1}`
  const totalFee = contracts.reduce((s, c) => s + c.brokerFee, 0)
  const totalPaid = contracts.reduce((s, c) => s + c.paid, 0)
  const totalOwed = contracts.reduce((s, c) => s + Math.max(0, c.entitled - c.paid - c.pending), 0)

  return (
    <>
      <PageHeader
        title="Môi giới, phát triển khách hàng"
        description={<>Quy chế QC-KD-01 (QĐ 11/2026/QĐ-LMT): đăng ký người mang về trước khi gửi báo giá, khoản chi tính vào dự toán, chi theo tiền thực thu, chỉ chuyển khoản. <RuleBadge /></>}
      />

      {(regAwait.length > 0 || payAwait.length > 0) && (
        <div className="mb-6">
          <Notice tone="indigo">
            Chờ anh/chị xử lý: {regAwait.length > 0 && `${regAwait.length} phiếu BM-KD-13 cần xác nhận/chấp thuận`}
            {regAwait.length > 0 && payAwait.length > 0 && '; '}
            {payAwait.length > 0 && (user.role === 'KE_TOAN' ? `${payAwait.length} khoản chi đã duyệt, chờ ghi chuyển khoản` : `${payAwait.length} đề nghị chi cần duyệt`)}.
          </Notice>
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Phiếu đăng ký còn bảo lưu" value={registrations.filter((r) => r.expiresAt >= today).length} />
        <Stat label="Tổng khoản chi theo hợp đồng" value={`${formatVnd(totalFee)} đ`} />
        <Stat label="Đã chuyển khoản" value={`${formatVnd(totalPaid)} đ`} tone="good" />
        <Stat label="Được hưởng, chưa đề nghị" value={`${formatVnd(totalOwed)} đ`} tone={totalOwed > 0 ? 'warn' : 'default'} />
      </div>

      <div className="space-y-6">
        <Card title="Phiếu đăng ký người mang về (BM-KD-13)">
          {registrations.length === 0 ? (
            <EmptyState title="Chưa có phiếu đăng ký">Lập phiếu trên trang cơ hội bán hàng, trước khi gửi báo giá.</EmptyState>
          ) : (
            <Table>
              <thead><tr><Th>Người mang về</Th><Th>Cơ hội, khách hàng</Th><Th>Đăng ký</Th><Th>Bảo lưu đến</Th><Th>Trạng thái</Th></tr></thead>
              <tbody>
                {registrations.map((r) => (
                  <tr key={r.id}>
                    <Td><div className="font-semibold">{r.name}</div><div className="text-xs text-muted">{BROKER_KIND_LABEL[r.kind]}</div></Td>
                    <Td><Link href={`/co-hoi/${r.opportunity.id}`} className="font-semibold hover:text-brand">{r.opportunity.title}</Link><div className="text-xs text-muted">{r.opportunity.customer.name} · {r.opportunity.segment.name}</div></Td>
                    <Td className="whitespace-nowrap">{formatDate(r.registeredAt)}</Td>
                    <Td className="whitespace-nowrap">{formatDate(r.expiresAt)}{r.expiresAt < today && <div><Badge tone="orange">Hết hạn</Badge></div>}</Td>
                    <Td>{r.confirmedAt ? <Badge tone="green">Đã xác nhận</Badge> : <Badge tone="amber">Chờ xác nhận</Badge>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>

        <Card title="Hợp đồng có chi phí môi giới">
          {contracts.length === 0 ? (
            <EmptyState title="Chưa có hợp đồng">Hợp đồng lập từ báo giá của cơ hội có phiếu BM-KD-13 sẽ hiện ở đây.</EmptyState>
          ) : (
            <Table>
              <thead><tr><Th>Hợp đồng</Th><Th>Người mang về</Th><Th className="text-right">Khoản chi</Th><Th className="text-right">Được hưởng</Th><Th className="text-right">Đã chi</Th><Th className="text-right">Đang đề nghị</Th></tr></thead>
              <tbody>
                {contracts.map((c) => (
                  <tr key={c.id}>
                    <Td><Link href={`/hop-dong/${c.id}`} className="num font-semibold hover:text-brand">{c.number}</Link><div className="text-xs text-muted">{c.projectCode ?? 'Chưa có mã công trình'} · {c.customer.name}</div></Td>
                    <Td>{c.brokerRegistration?.name}</Td>
                    <Td className="num text-right">{formatVnd(c.brokerFee)}<div className="text-xs text-muted">{c.brokerRate.toLocaleString('vi-VN')}%</div></Td>
                    <Td className="num text-right">{formatVnd(c.entitled)}</Td>
                    <Td className="num text-right">{formatVnd(c.paid)}</Td>
                    <Td className="num text-right">{c.pending ? formatVnd(c.pending) : '-'}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>

        <Card
          title={`Bảng tổng hợp chi phí môi giới quý ${quarter}/${year}`}
          badge={<span className="text-xs text-muted">Điều 8.3: báo cáo HĐTV cùng báo cáo Quỹ hiệu quả quý</span>}
          actions={
            <>
              <Link href={`/moi-gioi?quy=${prev}`} className={buttonClass('ghost', 'sm')}>← Quý trước</Link>
              <Link href={`/moi-gioi?quy=${next}`} className={buttonClass('ghost', 'sm')}>Quý sau →</Link>
              <Link href={`/in/tong-hop-moi-gioi/${year}-${quarter}`} target="_blank" className={buttonClass('secondary', 'sm')}><Printer className="size-4" /> In bảng</Link>
            </>
          }
        >
          {report.groups.length === 0 ? (
            <p className="text-sm text-muted">Không có khoản chi đã chuyển khoản trong quý.</p>
          ) : (
            <Table>
              <thead><tr><Th>Người nhận</Th><Th>Mã công trình, hợp đồng</Th><Th>Ngày chuyển</Th><Th className="text-right">Số tiền</Th><Th className="text-right">Thuế TNCN</Th></tr></thead>
              <tbody>
                {report.groups.flatMap((g) =>
                  g.rows.map((p, i) => (
                    <tr key={p.id}>
                      <Td>{i === 0 ? <><div className="font-semibold">{g.recipient}</div><div className="text-xs text-muted">Cộng: {formatVnd(g.amount)} đ</div></> : null}</Td>
                      <Td><span className="num">{p.contract.projectCode ?? '-'}</span><div className="text-xs text-muted">{p.contract.number} · {p.contract.customer.name}</div></Td>
                      <Td className="whitespace-nowrap">{formatDate(p.paidDate)}<div className="text-xs text-muted">{p.transferRef}</div></Td>
                      <Td className="num text-right">{formatVnd(p.amount)}</Td>
                      <Td className="num text-right">{p.taxWithheld ? formatVnd(p.taxWithheld) : '-'}</Td>
                    </tr>
                  )),
                )}
                <tr className="font-bold"><Td>Tổng cộng</Td><Td /><Td /><Td className="num text-right">{formatVnd(report.total)}</Td><Td className="num text-right">{formatVnd(report.totalTax)}</Td></tr>
              </tbody>
            </Table>
          )}
          <p className="mt-3 text-xs text-muted">Hạch toán: chi phí bán hàng - chi phí môi giới, phát triển khách hàng, theo mã công trình (Điều 7.2). Tham số: chi phí chung phân bổ {company.overheadRate}% doanh thu; đợt 1 chi {company.brokerFirstPct}%, không vượt {company.brokerDepositCap}% tiền cọc.</p>
        </Card>
      </div>
    </>
  )
}
