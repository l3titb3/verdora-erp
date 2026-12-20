import Link from 'next/link'
import { estimateView } from '@/lib/queries/estimate-view'
import { Badge, BarList, Card, Table, Td, Th } from '@/components/ui'
import { ScreenTitle } from '@/components/estimate-screen'
import { formatPercent, formatVnd } from '@/lib/rules/money'
import { priceStructure } from '@/lib/rules/estimate-pricing'

export const metadata = { title: 'Giải trình cơ cấu giá' }

/** 7B. Giải trình cơ cấu giá: mỗi đồng giá bán (chưa VAT) gồm những khoản nào, tỷ trọng bao nhiêu */
export default async function PriceStructurePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pa?: string }> }) {
  const { id } = await params
  const { pa } = await searchParams
  const { totals, pricing } = await estimateView(id)
  const scenarios = pricing?.scenarios ?? []
  const s = scenarios.find((x) => x.key === pa) ?? scenarios.find((x) => x.key === 'RECOMMENDED') ?? scenarios[0]
  const rows = s ? priceStructure(s.analysis, totals) : []

  return (
    <>
      <ScreenTitle no="7B" title="Giải trình cơ cấu giá" description="Dùng khi khách hàng, chủ đầu tư hỏi giá gồm những gì. Chọn phương án giá để xem cơ cấu." />
      <div className="flex flex-wrap gap-2">
        {scenarios.map((x) => (
          <Link key={x.key} href={`/du-toan/${id}/co-cau-gia?pa=${x.key}`} aria-current={x.key === s?.key ? 'page' : undefined} className={`rounded-lg border px-3 py-2 text-sm ${x.key === s?.key ? 'border-brand bg-brand font-semibold text-white' : 'border-line bg-white hover:border-brand'}`}>
            {x.label}
          </Link>
        ))}
      </div>
      {s ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card title={`${s.label}: ${formatVnd(s.analysis.price)} đ chưa VAT`} badge={<Badge tone={s.verdict.tone}>{s.verdict.label}</Badge>}>
            <Table>
              <thead><tr><Th>Khoản</Th><Th className="text-right">Số tiền (đồng)</Th><Th className="text-right">Tỷ trọng</Th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className="border-t border-line">
                    <Td className="text-sm">{r.label}</Td>
                    <Td className={`num text-right ${r.amount < 0 ? 'text-red-700' : ''}`}>{formatVnd(r.amount)}</Td>
                    <Td className="num text-right">{formatPercent(r.share, 1)}</Td>
                  </tr>
                ))}
                <tr className="border-t-2 border-ink font-bold"><Td>Giá bán chưa VAT</Td><Td className="num text-right">{formatVnd(s.analysis.price)}</Td><Td className="num text-right">100%</Td></tr>
                <tr className="border-t border-line"><Td>Thuế GTGT</Td><Td className="num text-right">{formatVnd(s.analysis.vat)}</Td><Td /></tr>
                <tr className="border-t border-line font-semibold"><Td>Giá bán gồm VAT</Td><Td className="num text-right">{formatVnd(s.analysis.total)}</Td><Td /></tr>
              </tbody>
            </Table>
            <p className="mt-2 text-xs text-muted">Tỷ trọng làm tròn một chữ số thập phân nên cộng có thể không đúng 100%.</p>
          </Card>
          <Card title="Tỷ trọng các khoản">
            <BarList items={rows.filter((r) => r.amount > 0).map((r) => ({ label: r.label, value: r.amount, display: formatPercent(r.share, 1) }))} />
          </Card>
        </div>
      ) : (
        <p className="text-sm text-muted">Chưa có phương án giá. Cần có công tác và mảng kinh doanh (mục 7).</p>
      )}
    </>
  )
}
