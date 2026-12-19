import Link from 'next/link'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can, customerScope } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { visibleQuickPrice } from '@/lib/queries/access'
import { computeQuickPrice, loadQuickPrice, quickPriceFormOptions } from '@/lib/queries/quick-price'
import { Card, DescList, Notice, PageHeader, Stat, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, Select } from '@/components/form'
import { QuickPriceFields } from '@/components/quick-price-fields'
import { QuickLinesEditor } from '@/components/quick-lines-editor'
import { formatDate } from '@/lib/rules/dates'
import { formatPercent, formatVnd } from '@/lib/rules/money'
import { QUICK_KINDS, QUICK_KIND_LABEL, QUICK_LEVEL_LABEL, type QuickLevel } from '@/lib/rules/quick-price'
import { createQuoteFromQuickPrice, deleteQuickPrice, saveQuickLines, updateQuickPrice } from '../actions'

export const metadata = { title: 'Phiếu tính giá nhanh' }

const fmtNum = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 4 })

export default async function QuickPricePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  const { id } = await params
  await visibleQuickPrice(user, id)
  const [p, company] = await Promise.all([loadQuickPrice(id), getCompany()])
  const r = computeQuickPrice(p, company)
  const editable = can.quickPrice(user) && can.editQuickPrice(user, p) && !p.quoteId
  const canQuote = can.sell(user) && !p.quoteId && !!r.recommended
  const [opts, quoteCustomers] = await Promise.all([
    editable ? quickPriceFormOptions(user) : null,
    canQuote ? prisma.customer.findMany({ where: customerScope(user), orderBy: { name: 'asc' }, take: 500, select: { id: true, name: true } }) : [],
  ])
  const defaultCustomer = p.customerId ?? p.opportunity?.customerId ?? ''
  const tone = { danger: 'red', warning: 'amber', info: 'indigo' } as const

  return (
    <>
      <PageHeader
        title={`${p.number} · ${p.title}`}
        back={{ href: '/tinh-gia', label: 'Tính giá nhanh' }}
        description={[p.segment.name, p.customer?.name ?? p.customerName, p.location, `lập ${formatDate(p.priceDate)} bởi ${p.createdBy.name}`].filter(Boolean).join(' · ')}
        actions={
          editable ? (
            <ActionForm action={deleteQuickPrice.bind(null, id)} submitLabel="Xóa phiếu" variant="ghost" size="sm" confirm="Xóa phiếu tính giá này?" inline />
          ) : undefined
        }
      />

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Giá vốn (chi phí + dự phòng)" value={r.cost ? formatVnd(r.cost) : '-'} hint="Chưa gồm VAT đầu vào" />
        <Stat label="Giá sàn (chưa VAT)" value={r.floor ? formatVnd(r.floor.price) : '-'} hint={r.floor?.reason ?? 'Chưa tính được'} tone="warn" />
        <Stat label="Giá khuyến nghị (chưa VAT)" value={r.recommended ? formatVnd(r.recommended.price) : '-'} hint={r.recommended ? `Biên LN gộp ${formatPercent(r.recommended.grossMargin)}` : 'Xử lý cảnh báo màu đỏ'} tone="good" />
        <Stat label={`Tổng gồm VAT ${p.vatRate}%`} value={r.recommended ? formatVnd(r.recommended.total) : '-'} hint={r.recommended ? `Thuế GTGT ${formatVnd(r.recommended.vat)}` : undefined} />
      </div>

      {r.warnings.length > 0 && (
        <div className="mb-4 space-y-2">
          <h2 className="text-sm font-bold text-ink">Cảnh báo, khuyến nghị</h2>
          {r.warnings.map((w, i) => (
            <Notice key={i} tone={tone[w.tone]}>{w.text}</Notice>
          ))}
        </div>
      )}

      <div className="space-y-4">
        <Card title="1. Chi phí sơ bộ" badge={<span className="text-xs text-muted">Nhập tay; dòng để trống tên được bỏ qua. Hao hụt chỉ áp cho cây, vật tư.</span>}>
          <QuickLinesEditor
            action={saveQuickLines.bind(null, id)}
            readOnly={!editable}
            initial={p.lines.map((l) => ({
              kind: l.kind,
              name: l.name,
              unit: l.unit,
              quantity: fmtNum(l.quantity),
              unitCost: l.unitCost === null ? '' : l.unitCost.toLocaleString('vi-VN'),
              wastagePct: l.wastagePct ? fmtNum(l.wastagePct) : '',
              source: l.source ?? '',
            }))}
          />
          {p.quoteId && <p className="mt-2 text-sm text-muted">Phiếu đã lập báo giá nên không sửa được. Cần tính lại thì lập phiếu mới.</p>}
        </Card>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card title="2. Cơ cấu giá vốn">
            <Table>
              <tbody>
                {QUICK_KINDS.map((k) => (
                  <tr key={k} className="border-t border-line first:border-t-0">
                    <Td>{QUICK_KIND_LABEL[k]}</Td>
                    <Td className="num text-right">{formatVnd(r.byKind[k])}</Td>
                  </tr>
                ))}
                <tr className="border-t border-line text-muted">
                  <Td>Trong đó: hao hụt cây, vật tư</Td>
                  <Td className="num text-right">{formatVnd(r.wastageTotal)}</Td>
                </tr>
                <tr className="border-t border-line font-semibold">
                  <Td>Cộng chi phí trực tiếp</Td>
                  <Td className="num text-right">{formatVnd(r.direct)}</Td>
                </tr>
                <tr className="border-t border-line">
                  <Td>Dự phòng phát sinh {formatPercent(p.contingencyPct)}</Td>
                  <Td className="num text-right">{formatVnd(r.contingency)}</Td>
                </tr>
                <tr className="border-t-2 border-line font-bold">
                  <Td>Giá vốn</Td>
                  <Td className="num text-right">{formatVnd(r.cost)}</Td>
                </tr>
              </tbody>
            </Table>
          </Card>
          <Card title="Căn cứ áp dụng">
            <DescList
              items={[
                ['Mảng kinh doanh', p.segment.name],
                ['Biên LN gộp mục tiêu', p.segment.targetMarginMin !== null && p.segment.targetMarginMax !== null ? `${p.segment.targetMarginMin}% - ${p.segment.targetMarginMax}% (QT-KD-01 mục 3)` : 'Chưa quy định'],
                ['Mức chọn', `${QUICK_LEVEL_LABEL[(p.level as QuickLevel)] ?? p.level}${r.targetMargin !== null ? `: biên ${formatPercent(r.targetMargin)}` : ''}`],
                ['Biên LN gộp sàn', p.segment.floorMargin !== null ? `${p.segment.floorMargin}%` : 'Không quy định'],
                ['Biên LN đóng góp sàn', p.segment.contributionFloor !== null ? `${p.segment.contributionFloor}% (Quy chế 05.1 Điều 5)` : 'Không quy định'],
                ['Chi phí chung (CPC)', `${formatPercent(company.overheadRate)} doanh thu (Thiết lập công ty)`],
                ['Dự phòng bảo hành', p.warranty ? '3% doanh thu (01.3)' : 'Không có cam kết bảo hành'],
                ['Môi giới', p.hasBroker ? `Có${p.isRenewal ? ', hợp đồng gia hạn' : ''} (QC-KD-01 Điều 4)` : 'Không'],
                ['Thuế suất GTGT', `${p.vatRate}%`],
              ]}
            />
          </Card>
        </div>

        <Card title="3. Các mức giá">
          {r.levels.length ? (
            <Table>
              <thead>
                <tr>
                  <Th>Mức giá</Th>
                  <Th className="text-right">Giá chưa VAT</Th>
                  <Th className="text-right">Tổng gồm VAT</Th>
                  <Th className="text-right">LN gộp (biên)</Th>
                  <Th className="text-right">Môi giới</Th>
                  <Th className="text-right">Dự phòng BH</Th>
                  <Th className="text-right">CPC</Th>
                  <Th className="text-right">LN đóng góp (biên)</Th>
                </tr>
              </thead>
              <tbody>
                {r.levels.map((l) => (
                  <tr key={l.key} className={`border-t border-line ${l.key === 'RECOMMENDED' ? 'bg-emerald-50 font-semibold' : ''}`}>
                    <Td>{l.label}</Td>
                    <Td className="num text-right">{formatVnd(l.analysis.price)}</Td>
                    <Td className="num text-right">{formatVnd(l.analysis.total)}</Td>
                    <Td className="num text-right">{formatVnd(l.analysis.gross)} ({formatPercent(l.analysis.grossMargin)})</Td>
                    <Td className="num text-right">{formatVnd(l.analysis.brokerFee)}</Td>
                    <Td className="num text-right">{formatVnd(l.analysis.warrantyReserve)}</Td>
                    <Td className="num text-right">{formatVnd(l.analysis.overhead)}</Td>
                    <Td className={`num text-right ${l.analysis.contribution < 0 ? 'text-red-700' : ''}`}>{formatVnd(l.analysis.contribution)} ({formatPercent(l.analysis.contributionMargin)})</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <p className="text-sm text-muted">Chưa tính được: nhập đủ số lượng, đơn giá cho các dòng chi phí rồi bấm "Lưu và tính giá".</p>
          )}
          <p className="mt-2 text-xs text-muted">
            LN gộp = giá chưa VAT - giá vốn. LN đóng góp = LN gộp - môi giới - dự phòng bảo hành - chi phí chung. Giá = giá vốn / (1 - biên LN gộp).
          </p>
        </Card>

        <Card title="4. Lập báo giá">
          {p.quote ? (
            <p className="text-sm">
              Đã lập báo giá <Link href={`/bao-gia/${p.quote.id}`} className="font-semibold text-brand hover:underline">{p.quote.number}</Link>. Sửa giá, trình duyệt tại báo giá.
            </p>
          ) : canQuote ? (
            <ActionForm action={createQuoteFromQuickPrice.bind(null, id)} submitLabel="Lập báo giá nháp theo giá khuyến nghị">
              <p className="text-sm text-muted">
                Mỗi dòng chi phí thành một dòng báo giá, đơn giá bán chia theo tỷ lệ giá khuyến nghị / giá vốn; dự phòng phát sinh thành một dòng riêng. Báo giá ở trạng thái nháp, vẫn qua bước duyệt theo QT-KD-01.
              </p>
              <Field
                label="Khách hàng"
                required
                hint={quoteCustomers.length ? undefined : <span className="text-orange-700">Chưa có khách hàng. Tạo tại <Link className="text-brand underline" href="/khach-hang/moi">Khách hàng</Link> rồi quay lại.</span>}
              >
                <Select name="customerId" defaultValue={defaultCustomer} placeholder="Chọn khách hàng" options={quoteCustomers.map((c) => ({ value: c.id, label: c.name }))} />
              </Field>
            </ActionForm>
          ) : (
            <p className="text-sm text-muted">{!r.recommended ? 'Chưa có giá khuyến nghị nên chưa lập báo giá được.' : 'Bạn không có quyền lập báo giá.'}</p>
          )}
        </Card>

        {editable && opts && (
          <Card title="Thông tin chung">
            <ActionForm action={updateQuickPrice.bind(null, id)} submitLabel="Lưu thông tin chung và tính lại">
              <QuickPriceFields
                d={{
                  title: p.title,
                  location: p.location,
                  priceDate: p.priceDate,
                  segmentId: p.segmentId,
                  customerId: p.customerId,
                  customerName: p.customerName,
                  opportunityId: p.opportunityId,
                  contingencyPct: p.contingencyPct,
                  hasBroker: p.hasBroker,
                  isRenewal: p.isRenewal,
                  warranty: p.warranty,
                  vatRate: p.vatRate,
                  level: p.level,
                  note: p.note,
                }}
                {...opts}
              />
            </ActionForm>
          </Card>
        )}
      </div>
    </>
  )
}
