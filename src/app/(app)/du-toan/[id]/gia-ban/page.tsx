import { prisma } from '@/lib/db'
import { estimateView } from '@/lib/queries/estimate-view'
import { Badge, Card, DescList, Notice, Table, Td, Th, buttonClass } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Checkbox, Field, Input, Select } from '@/components/form'
import { ScreenTitle } from '@/components/estimate-screen'
import { formatPercent, formatVnd } from '@/lib/rules/money'
import { parseNumber } from '@/lib/action'
import { QUICK_LEVELS, QUICK_LEVEL_LABEL } from '@/lib/rules/quick-price'
import { WARRANTY_RESERVE_RATE } from '@/lib/rules/settlement'
import { savePricingOptions } from '../../actions'

export const metadata = { title: 'Giá bán, lãi lỗ' }

/** 7. Giá bán, lãi lỗ: giá sàn, giá khuyến nghị, bán bằng dự toán Nhà nước, giá nhập thử; kết luận lãi lỗ theo quy chế */
export default async function SellingPricePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ gia?: string }> }) {
  const { id } = await params
  const { gia } = await searchParams
  const v = await estimateView(id)
  const { e, totals, items, segment, segmentSource, company, canEditSales } = v
  const testPrice = gia ? parseNumber(gia) : null
  const pricing = v.priceFor(totals.direct, totals.beforeVat, testPrice)
  const segments = canEditSales ? await prisma.segment.findMany({ orderBy: { sortOrder: 'asc' }, select: { id: true, name: true } }) : []
  const tone = { danger: 'red', warning: 'amber', info: 'indigo' } as const

  return (
    <>
      <ScreenTitle no="7" title="Giá bán, lãi lỗ" description="Giá vốn = chi phí trực tiếp T của dự toán. Các khoản trừ trên doanh thu chưa VAT theo quy chế: môi giới, dự phòng bảo hành, chi phí chung; còn lại là lợi nhuận đóng góp." />

      <div className="grid gap-4 2xl:grid-cols-3">
        <div className="space-y-4 2xl:col-span-2">
          <Card title="Các phương án giá (chưa VAT)">
            {pricing && pricing.scenarios.length ? (
              <Table>
                <thead>
                  <tr>
                    <Th>Phương án</Th><Th className="text-right">Giá chưa VAT</Th><Th className="text-right">Gồm VAT</Th><Th className="text-right">LN gộp</Th>
                    <Th className="text-right">Môi giới, bảo hành, CP chung</Th><Th className="text-right">LN đóng góp</Th><Th>Kết luận</Th>
                  </tr>
                </thead>
                <tbody>
                  {pricing.scenarios.map((s) => (
                    <tr key={s.key} className={`border-t border-line align-top ${s.key === 'RECOMMENDED' ? 'bg-amber-50/60 font-medium' : ''}`}>
                      <Td className="min-w-56 text-sm">{s.label}{s.note && <div className="text-xs font-normal text-muted">{s.note}</div>}</Td>
                      <Td className="num text-right">{formatVnd(s.analysis.price)}</Td>
                      <Td className="num text-right">{formatVnd(s.analysis.total)}</Td>
                      <Td className="num text-right">{formatVnd(s.analysis.gross)}<div className="text-xs text-muted">{formatPercent(s.analysis.grossMargin, 1)}</div></Td>
                      <Td className="num text-right">{formatVnd(s.analysis.brokerFee + s.analysis.warrantyReserve + s.analysis.overhead)}</Td>
                      <Td className={`num text-right ${s.analysis.contribution < 0 ? 'font-semibold text-red-700' : ''}`}>{formatVnd(s.analysis.contribution)}<div className="text-xs text-muted">{formatPercent(s.analysis.contributionMargin, 1)}</div></Td>
                      <Td><Badge tone={s.verdict.tone}>{s.verdict.label}</Badge></Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <p className="text-sm text-muted">Chưa có chi phí trực tiếp hoặc chưa có mảng kinh doanh để tính giá.</p>
            )}
            <form method="get" className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-4">
              <Field label="Thử một mức giá chưa VAT (đồng)"><Input name="gia" defaultValue={gia ?? ''} inputMode="decimal" /></Field>
              <button type="submit" className={buttonClass('secondary', 'sm')}>Tính lãi lỗ</button>
            </form>
          </Card>

          {items.filter((g) => g.id).length > 0 && (
            <Card title="Theo từng hạng mục">
              <Table>
                <thead><tr><Th>Hạng mục</Th><Th className="text-right">Giá vốn (T)</Th><Th className="text-right">Giá sàn</Th><Th className="text-right">Giá khuyến nghị</Th><Th className="text-right">Gồm VAT</Th><Th>Bán bằng dự toán NN</Th></tr></thead>
                <tbody>
                  {items.map((g) => {
                    const state = g.pricing?.scenarios.find((s) => s.key === 'STATE')
                    return (
                      <tr key={g.id ?? 'chung'} className="border-t border-line">
                        <Td>{g.name}</Td>
                        <Td className="num text-right">{formatVnd(g.totals.direct)}</Td>
                        <Td className="num text-right">{g.pricing?.floor ? formatVnd(g.pricing.floor.price) : '-'}</Td>
                        <Td className="num text-right">{g.pricing?.recommended ? formatVnd(g.pricing.recommended.price) : '-'}</Td>
                        <Td className="num text-right">{g.pricing?.recommended ? formatVnd(g.pricing.recommended.total) : '-'}</Td>
                        <Td>{state ? <Badge tone={state.verdict.tone}>{state.verdict.label}</Badge> : '-'}</Td>
                      </tr>
                    )
                  })}
                </tbody>
              </Table>
              <p className="mt-2 text-xs text-muted">Tính riêng từng hạng mục, làm tròn đến đồng; cộng các hạng mục có thể lệch vài đồng so với cả công trình.</p>
            </Card>
          )}

          {pricing && pricing.warnings.length > 0 && (
            <Card title="Cảnh báo lãi lỗ, phê duyệt">
              <ul className="space-y-2 text-sm">
                {pricing.warnings.map((w) => <li key={w.text}><Badge tone={tone[w.tone]}>{w.tone === 'danger' ? 'Cần xử lý' : w.tone === 'warning' ? 'Lưu ý' : 'Thông tin'}</Badge> {w.text}</li>)}
              </ul>
            </Card>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-1 2xl:content-start">
          <Card title="Thông số tính giá">
            <DescList
              items={[
                ['Giá vốn (chi phí trực tiếp T)', `${formatVnd(totals.direct)} đ`],
                ['Mảng kinh doanh', `${segment?.name ?? 'Chưa có'}${segmentSource === 'MAC_DINH' ? ' (mặc định)' : segmentSource === 'CO_HOI' ? ' (theo cơ hội bán hàng)' : ''}`],
                ['Biên LN gộp mục tiêu', segment?.targetMarginMin != null && segment.targetMarginMax != null ? `${segment.targetMarginMin}% - ${segment.targetMarginMax}% (QT-KD-01 mục 3)` : 'Chưa quy định'],
                ['Biên LN gộp sàn', segment?.floorMargin != null ? `${segment.floorMargin}%` : 'Không quy định'],
                ['Biên LN đóng góp sàn', segment?.contributionFloor != null ? `${segment.contributionFloor}% (Quy chế 05.1 Điều 5)` : 'Không quy định'],
                ['Chi phí chung (CPC)', `${formatPercent(company.overheadRate)} doanh thu (Thiết lập công ty)`],
                ['Mức giá khuyến nghị', QUICK_LEVEL_LABEL[v.opts.level]],
                ['Môi giới, tái ký, bảo hành', [e.hasBroker ? 'có môi giới' : 'không môi giới', e.isRenewal ? 'tái ký' : null, e.warranty ? `cam kết bảo hành (dự phòng ${WARRANTY_RESERVE_RATE}%)` : 'không cam kết bảo hành'].filter(Boolean).join(', ')],
              ]}
            />
            {canEditSales && (
              <div className="mt-4 border-t border-line pt-4">
                <ActionForm action={savePricingOptions.bind(null, id)} submitLabel="Lưu thông số giá" size="sm" variant="secondary">
                  <p className="text-xs text-muted">Không làm thay đổi chi phí dự toán nên sửa được cả khi dự toán đã duyệt.</p>
                  <Field label="Mảng kinh doanh"><Select name="segmentId" defaultValue={e.segmentId ?? ''} placeholder="Theo cơ hội, mặc định Thi công cảnh quan" options={segments.map((s) => ({ value: s.id, label: s.name }))} /></Field>
                  <Field label="Mức giá khuyến nghị"><Select name="priceLevel" defaultValue={v.opts.level} options={QUICK_LEVELS.map((l) => ({ value: l, label: `Biên lợi nhuận ${QUICK_LEVEL_LABEL[l]}` }))} /></Field>
                  <Checkbox name="warranty" defaultChecked={e.warranty} label="Có cam kết bảo hành cây (trích dự phòng bảo hành theo 01.3)" />
                  <Checkbox name="hasBroker" defaultChecked={e.hasBroker} label="Có người môi giới giới thiệu khách (QC-KD-01 Điều 4)" />
                  <Checkbox name="isRenewal" defaultChecked={e.isRenewal} label="Hợp đồng gia hạn, tái ký với khách cũ" />
                </ActionForm>
              </div>
            )}
          </Card>
          <Notice tone="indigo">
            Giá vốn chưa gồm dự phòng nội bộ, lãi vay, chi phí chung của công trình theo TT 36 (các khoản này nằm trong dự toán Nhà nước). Gói thầu vốn Nhà nước không áp sàn chung và không có môi giới ngoài: Giám đốc quyết định giá dự thầu.
          </Notice>
        </div>
      </div>
    </>
  )
}
