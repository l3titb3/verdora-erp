import { estimateView } from '@/lib/queries/estimate-view'
import { Badge, Card, Table, Td, Th } from '@/components/ui'
import { ScreenTitle } from '@/components/estimate-screen'
import { formatDate } from '@/lib/rules/dates'
import { formatVnd } from '@/lib/rules/money'
import { VERIFY_LABEL } from '@/lib/labels'

export const metadata = { title: 'Căn cứ giá' }

type Basis = { code: string; verify: 'A' | 'B' | 'C' } | null | undefined

function BasisBadge({ b }: { b: Basis }) {
  if (!b) return <span className="text-muted">Chưa gắn văn bản</span>
  return <><span>{b.code}</span> <Badge tone={b.verify === 'A' ? 'green' : b.verify === 'B' ? 'amber' : 'red'}>{VERIFY_LABEL[b.verify]}</Badge></>
}

/** 3B. Căn cứ giá: mỗi khoản tiền trong dự toán lấy từ định mức, bảng giá, báo giá hay số nhập tay nào */
export default async function PriceBasisPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { e, lines, totals } = await estimateView(id)
  const amount = (l: (typeof lines)[number]) => l.amountVl + l.amountNc + l.amountM

  const normSets = new Map<string, { name: string; ref: boolean; basis: Basis; count: number; amount: number }>()
  const quotes = new Map<string, { label: string; quoteRef: string | null; quoteDate: Date | null; validUntil: Date | null; isTest: boolean; basis: Basis; count: number; amount: number }>()
  const transport = new Map<string, { count: number; amount: number }>()
  for (const l of lines) {
    if (l.kind === 'DINH_MUC') {
      const s = l.norm?.normSet
      const k = s?.code ?? 'Không rõ'
      const g = normSets.get(k) ?? { name: s?.name ?? '-', ref: !!s?.referenceOnly, basis: s?.legalBasis, count: 0, amount: 0 }
      g.count++
      g.amount += amount(l)
      normSets.set(k, g)
    } else if (l.kind === 'BAO_GIA') {
      const t = l.priceTable
      const k = t?.id ?? l.source ?? '-'
      const g = quotes.get(k) ?? { label: [t?.supplier, t?.name].filter(Boolean).join(' - ') || (l.source ?? '-'), quoteRef: t?.quoteRef ?? null, quoteDate: t?.quoteDate ?? null, validUntil: t?.validUntil ?? null, isTest: !!t?.isTest, basis: t?.legalBasis, count: 0, amount: 0 }
      g.count++
      g.amount += amount(l)
      quotes.set(k, g)
    } else {
      const k = l.source ?? 'Chưa ghi nguồn'
      const g = transport.get(k) ?? { count: 0, amount: 0 }
      g.count++
      g.amount += amount(l)
      transport.set(k, g)
    }
  }
  const sum = (m: Map<string, { amount: number }>) => [...m.values()].reduce((s, g) => s + g.amount, 0)
  const tables = [
    ['Bảng giá nhân công', e.laborTable],
    ['Bảng giá ca máy', e.machineTable],
    ['Bảng giá vật liệu', e.materialTable],
  ] as const

  return (
    <>
      <ScreenTitle no="3B" title="Căn cứ giá" description="Dự toán phải giải thích được cơ sở từng giá (Ken chốt 19/12/2026): định mức, đơn giá Nhà nước; không có thì báo giá nhà cung cấp hoặc số nhập tay có ghi nguồn." />

      <Card title="Tổng theo nguồn giá">
        <Table>
          <thead><tr><Th>Nguồn</Th><Th className="text-right">Số dòng</Th><Th className="text-right">Thành tiền (đồng)</Th></tr></thead>
          <tbody>
            <tr className="border-t border-line"><Td>Đơn giá phân tích theo định mức và bảng giá đã duyệt</Td><Td className="num text-right">{[...normSets.values()].reduce((s, g) => s + g.count, 0)}</Td><Td className="num text-right">{formatVnd(sum(normSets))}</Td></tr>
            <tr className="border-t border-line"><Td>Báo giá nhà cung cấp</Td><Td className="num text-right">{[...quotes.values()].reduce((s, g) => s + g.count, 0)}</Td><Td className="num text-right">{formatVnd(sum(quotes))}</Td></tr>
            <tr className="border-t border-line"><Td>Cước vận chuyển nhập tay</Td><Td className="num text-right">{[...transport.values()].reduce((s, g) => s + g.count, 0)}</Td><Td className="num text-right">{formatVnd(sum(transport))}</Td></tr>
            <tr className="border-t-2 border-ink font-bold"><Td>Chi phí trực tiếp (T)</Td><Td className="num text-right">{lines.length}</Td><Td className="num text-right">{formatVnd(totals.direct)}</Td></tr>
          </tbody>
        </Table>
      </Card>

      <Card title="Bảng giá áp dụng cho dòng định mức">
        <Table>
          <thead><tr><Th>Loại</Th><Th>Bảng giá</Th><Th>Ngày áp dụng</Th><Th>Văn bản căn cứ</Th></tr></thead>
          <tbody>
            {tables.map(([label, t]) => (
              <tr key={label} className="border-t border-line">
                <Td className="text-sm">{label}</Td>
                <Td className="text-sm">{t ? <>{t.name}{t.isTest && <Badge tone="red" className="ml-2">Thử nghiệm</Badge>}</> : <span className="text-muted">Chưa chọn</span>}</Td>
                <Td className="text-sm">{t ? formatDate(t.effectiveDate) : '-'}</Td>
                <Td className="text-sm"><BasisBadge b={t?.legalBasis} /></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      <Card title={`Định mức sử dụng (${normSets.size})`}>
        {normSets.size ? (
          <Table>
            <thead><tr><Th>Bộ định mức</Th><Th>Văn bản căn cứ</Th><Th className="text-right">Số dòng</Th><Th className="text-right">Thành tiền</Th></tr></thead>
            <tbody>
              {[...normSets.entries()].map(([code, g]) => (
                <tr key={code} className="border-t border-line">
                  <Td className="text-sm">{code} - {g.name}{g.ref && <Badge tone="amber" className="ml-2">Tham khảo</Badge>}</Td>
                  <Td className="text-sm"><BasisBadge b={g.basis} /></Td>
                  <Td className="num text-right">{g.count}</Td>
                  <Td className="num text-right">{formatVnd(g.amount)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <p className="text-sm text-muted">Không có dòng định mức.</p>}
      </Card>

      <Card title={`Báo giá nhà cung cấp (${quotes.size})`}>
        {quotes.size ? (
          <Table>
            <thead><tr><Th>Nhà cung cấp, báo giá</Th><Th>Số, ngày</Th><Th>Hiệu lực đến</Th><Th className="text-right">Số dòng</Th><Th className="text-right">Thành tiền</Th></tr></thead>
            <tbody>
              {[...quotes.entries()].map(([k, g]) => (
                <tr key={k} className="border-t border-line">
                  <Td className="text-sm">{g.label}{g.isTest && <Badge tone="red" className="ml-2">Thử nghiệm</Badge>}</Td>
                  <Td className="text-sm">{[g.quoteRef, g.quoteDate ? formatDate(g.quoteDate) : null].filter(Boolean).join(', ') || '-'}</Td>
                  <Td className="text-sm">{g.validUntil ? <>{formatDate(g.validUntil)}{g.validUntil < e.estimateDate && <Badge tone="red" className="ml-2">Quá hạn</Badge>}</> : '-'}</Td>
                  <Td className="num text-right">{g.count}</Td>
                  <Td className="num text-right">{formatVnd(g.amount)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <p className="text-sm text-muted">Không có dòng báo giá.</p>}
      </Card>

      <Card title={`Cước vận chuyển (${transport.size} nguồn)`}>
        {transport.size ? (
          <Table>
            <thead><tr><Th>Nguồn đơn giá cước</Th><Th className="text-right">Số dòng</Th><Th className="text-right">Thành tiền</Th></tr></thead>
            <tbody>
              {[...transport.entries()].map(([k, g]) => (
                <tr key={k} className="border-t border-line"><Td className="text-sm">{k}</Td><Td className="num text-right">{g.count}</Td><Td className="num text-right">{formatVnd(g.amount)}</Td></tr>
              ))}
            </tbody>
          </Table>
        ) : <p className="text-sm text-muted">Không có dòng cước.</p>}
      </Card>
    </>
  )
}
