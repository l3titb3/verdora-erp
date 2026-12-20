import Link from 'next/link'
import { estimateView } from '@/lib/queries/estimate-view'
import { Badge, BarList, Card, Notice, Table, Td, Th } from '@/components/ui'
import { ScreenTitle } from '@/components/estimate-screen'
import { formatPercent, formatVnd } from '@/lib/rules/money'

export const metadata = { title: 'Dự toán - Tổng quan' }

/** 0. Tổng quan dự án: mỗi hạng mục bao nhiêu tiền, cơ cấu theo nhóm công việc, cảnh báo lãi lỗ (Ken góp ý 20/12/2026) */
export default async function EstimateOverviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { e, totals, items, pricing, warnings, segment, segmentSource } = await estimateView(id)
  const hasLines = e.lines.length > 0
  const sumItemsGxd = items.reduce((s, g) => s + g.totals.total, 0)
  const sumItemsRec = items.reduce((s, g) => s + (g.pricing?.recommended?.total ?? 0), 0)
  const sections = new Map<string, number>()
  for (const g of items) for (const s of g.sections) sections.set(s.name, (sections.get(s.name) ?? 0) + s.amount)
  const tone = { danger: 'red', warning: 'amber', info: 'indigo' } as const

  return (
    <>
      <ScreenTitle no="0" title="Tổng quan dự án" description="Nhìn vào là biết từng hạng mục bao nhiêu tiền: chi phí trực tiếp, dự toán theo Nhà nước, giá khuyến nghị và kết luận lãi lỗ." />

      {!hasLines && (
        <Notice tone="indigo">
          Dự toán chưa có công tác. Bắt đầu tại <Link className="font-semibold underline" href={`/du-toan/${id}/hang-muc`}>1. Dự toán hạng mục</Link> (thêm theo mã định mức, báo giá, nhập Excel) hoặc{' '}
          <Link className="font-semibold underline" href={`/du-toan/${id}/mau-cau-kien`}>1B. Mẫu cấu kiện cây xanh</Link> (nhập số giàn, số cây, diện tích, phần mềm tự sinh công tác).
        </Notice>
      )}

      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {items.map((g) => {
          const rec = g.pricing?.recommended
          const state = g.pricing?.scenarios.find((s) => s.key === 'STATE')
          const href = `/du-toan/${id}/hang-muc?hm=${g.id ?? 'chung'}`
          return (
            <section key={g.id ?? 'chung'} className="rounded-2xl border border-line bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <Link href={href} className="font-bold text-ink hover:text-brand">{g.name}</Link>
                {state && <Badge tone={state.verdict.tone}>{state.verdict.label}</Badge>}
              </div>
              <div className="mt-1 text-xs text-muted">{g.lines.length} dòng công tác</div>
              <dl className="mt-3 space-y-1.5 text-sm">
                <div className="flex justify-between gap-2"><dt className="text-muted">Chi phí trực tiếp (T)</dt><dd className="num font-semibold">{formatVnd(g.totals.direct)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted">Dự toán Nhà nước gồm VAT</dt><dd className="num">{formatVnd(g.totals.total)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted">Giá khuyến nghị gồm VAT</dt><dd className="num font-semibold text-amber-700">{rec ? formatVnd(rec.total) : '-'}</dd></div>
                {state && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted">Bán bằng dự toán NN: LN đóng góp</dt>
                    <dd className={`num ${state.analysis.contribution < 0 ? 'font-semibold text-red-700' : ''}`}>{formatVnd(state.analysis.contribution)} ({formatPercent(state.analysis.contributionMargin, 1)})</dd>
                  </div>
                )}
              </dl>
            </section>
          )
        })}
      </div>

      <Card title="Bảng tổng các hạng mục">
        <Table>
          <thead>
            <tr>
              <Th>Hạng mục</Th><Th className="text-right">Vật liệu</Th><Th className="text-right">Nhân công</Th><Th className="text-right">Máy</Th><Th className="text-right">Trực tiếp (T)</Th>
              <Th className="text-right">Dự toán NN gồm VAT</Th><Th className="text-right">Giá khuyến nghị gồm VAT</Th>
            </tr>
          </thead>
          <tbody>
            {items.map((g) => (
              <tr key={g.id ?? 'chung'} className="border-t border-line">
                <Td><Link className="text-brand hover:underline" href={`/du-toan/${id}/hang-muc?hm=${g.id ?? 'chung'}`}>{g.name}</Link></Td>
                <Td className="num text-right">{formatVnd(g.totals.vl)}</Td>
                <Td className="num text-right">{formatVnd(g.totals.nc)}</Td>
                <Td className="num text-right">{formatVnd(g.totals.m)}</Td>
                <Td className="num text-right font-medium">{formatVnd(g.totals.direct)}</Td>
                <Td className="num text-right">{formatVnd(g.totals.total)}</Td>
                <Td className="num text-right">{g.pricing?.recommended ? formatVnd(g.pricing.recommended.total) : '-'}</Td>
              </tr>
            ))}
            <tr className="border-t-2 border-ink font-bold">
              <Td>Cả công trình</Td>
              <Td className="num text-right">{formatVnd(totals.vl)}</Td>
              <Td className="num text-right">{formatVnd(totals.nc)}</Td>
              <Td className="num text-right">{formatVnd(totals.m)}</Td>
              <Td className="num text-right">{formatVnd(totals.direct)}</Td>
              <Td className="num text-right">{formatVnd(totals.total)}</Td>
              <Td className="num text-right">{pricing?.recommended ? formatVnd(pricing.recommended.total) : '-'}</Td>
            </tr>
          </tbody>
        </Table>
        <p className="mt-2 text-xs text-muted">
          Dòng &quot;Cả công trình&quot; tính trên tổng chi phí trực tiếp. Cộng các hạng mục: dự toán NN {formatVnd(sumItemsGxd)}, giá khuyến nghị {formatVnd(sumItemsRec)}; chênh lệch (nếu có) do làm tròn đến đồng từng hạng mục.
          Mảng tính giá: {segment?.name ?? 'chưa có'}{segmentSource === 'MAC_DINH' ? ' (mặc định, chọn lại tại mục 7)' : segmentSource === 'CO_HOI' ? ' (theo cơ hội bán hàng)' : ''}.
        </p>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Cơ cấu theo nhóm công việc">
          <BarList items={[...sections.entries()].sort((a, b) => b[1] - a[1]).map(([name, amount]) => ({ label: name, value: amount, display: formatVnd(amount) }))} emptyText="Chưa có công tác" />
          <p className="mt-3 text-xs text-muted">Nhóm theo ô &quot;Nhóm công việc&quot; của từng dòng; dòng chưa ghi nhóm vào &quot;Khác&quot;.</p>
        </Card>
        <Card title="Cảnh báo">
          {pricing?.warnings.length || warnings.length ? (
            <ul className="space-y-2 text-sm">
              {pricing?.warnings.map((w) => <li key={w.text}><Badge tone={tone[w.tone]}>{w.tone === 'danger' ? 'Cần xử lý' : w.tone === 'warning' ? 'Lưu ý' : 'Thông tin'}</Badge> {w.text}</li>)}
              {warnings.map((w) => <li key={w}><Badge tone="amber">Căn cứ giá</Badge> {w}</li>)}
            </ul>
          ) : (
            <p className="text-sm text-muted">Không có cảnh báo.</p>
          )}
        </Card>
      </div>
    </>
  )
}
