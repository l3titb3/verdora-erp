import Link from 'next/link'
import type { ReactNode } from 'react'
import { estimateView } from '@/lib/queries/estimate-view'
import { estimateNumberLabel } from '@/lib/queries/estimate'
import { Badge, Notice, buttonClass } from '@/components/ui'
import { EstimateMenu, EstimateSteps } from '@/components/estimate-nav'
import { formatVnd } from '@/lib/rules/money'
import { ESTIMATE_STATUS_LABEL, ESTIMATE_STATUS_TONE } from '@/lib/labels'
import { ActionForm } from '@/components/action-form'
import { formatDateTime } from '@/lib/rules/dates'
import { archiveEstimate, deleteEstimate, unarchiveEstimate } from '../actions'

/** Khung chung của một dự toán: tầng Dự án > Công trình > Hạng mục, 4 ô tổng, các bước và menu màn hình */
export default async function EstimateLayout({ children, params }: { children: ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params
  const v = await estimateView(id)
  const { e, base, totals, pricing, items, canDelete, canArchive, canUnarchive } = v
  const rec = pricing?.recommended ?? null
  const verdict = pricing?.scenarios.find((s) => s.key === 'STATE')?.verdict
  const kpi = (label: string, value: ReactNode, sub: ReactNode, color: string) => (
    <div className={`rounded-xl border border-line border-t-4 bg-white px-4 py-3 ${color}`}>
      <div className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</div>
      <div className="num mt-1 text-xl font-bold text-ink">{value}</div>
      <div className="mt-0.5 text-xs text-muted">{sub}</div>
    </div>
  )
  const itemCount = items.filter((g) => g.id).length

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <Link href="/du-toan" className="mb-1 inline-block text-sm text-muted hover:text-brand">← Dự toán</Link>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Dự toán {estimateNumberLabel(e)}</h1>
          <div className="mt-1 text-sm text-muted">
            {e.projectName && <><span className="font-medium text-ink">Dự án:</span> {e.projectName} <span className="mx-1">›</span></>}
            <span className="font-medium text-ink">Công trình:</span> {e.title}
            <span className="mx-1">›</span>
            {itemCount ? `${itemCount} hạng mục` : 'chưa chia hạng mục'}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={ESTIMATE_STATUS_TONE[e.status] ?? 'gray'}>{ESTIMATE_STATUS_LABEL[e.status] ?? e.status}</Badge>
          {base.archivedAt && <Badge tone="gray">Đã lưu trữ</Badge>}
          <Link href={`/in/du-toan-chi-tiet/${id}`} className={buttonClass('secondary', 'sm')} target="_blank">In dự toán</Link>
          <a href={`/du-toan/${id}/xuat`} className={buttonClass('secondary', 'sm')}>Xuất Excel</a>
          <a href={`/du-toan/${id}/word`} className={buttonClass('secondary', 'sm')}>Xuất Word</a>
          {canArchive && (
            <ActionForm action={archiveEstimate.bind(null, id)} submitLabel="Lưu trữ" variant="secondary" size="sm" inline confirm="Lưu trữ dự toán đã hoàn thành? Dự toán ẩn khỏi danh sách đang dùng, chỉ xem được; mở lại khi cần." />
          )}
          {canDelete && (
            <ActionForm action={deleteEstimate.bind(null, id)} submitLabel="Xóa dự toán" variant="danger" size="sm" inline confirm="Xóa hẳn dự toán nháp này cùng toàn bộ hạng mục, công tác? Không khôi phục được." />
          )}
          <Link href="/du-toan" className={buttonClass('secondary', 'sm')} title="Đóng dự toán, về danh sách">Đóng</Link>
        </div>
      </div>

      {base.archivedAt && (
        <div className="mb-4">
          <Notice tone="amber">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>Dự toán đã lưu trữ lúc {formatDateTime(base.archivedAt)}: chỉ xem, in, xuất file. Muốn lập báo giá, tạo phiên bản mới hoặc sửa thông số thì mở lại.</span>
              {canUnarchive && <ActionForm action={unarchiveEstimate.bind(null, id)} submitLabel="Mở lại" variant="secondary" size="sm" inline />}
            </div>
          </Notice>
        </div>
      )}

      {e.next && (
        <div className="mb-4"><Notice tone="indigo">Đã có phiên bản mới: <Link className="font-semibold underline" href={`/du-toan/${e.next.id}`}>{estimateNumberLabel(e.next)}</Link>.</Notice></div>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpi('Chi phí trực tiếp (T)', `${formatVnd(totals.direct)} đ`, `VL ${formatVnd(totals.vl)} · NC ${formatVnd(totals.nc)} · Máy ${formatVnd(totals.m)}`, 'border-t-emerald-600')}
        {kpi('Dự toán theo Nhà nước (gồm VAT)', `${formatVnd(totals.total)} đ`, e.overheadRate === 0 && e.profitRate === 0 ? 'Chưa chọn tỷ lệ TT 36 (mục 6)' : 'Tổng hợp kinh phí TT 36/2026, mục 6', 'border-t-sky-700')}
        {kpi('Giá khuyến nghị VERDORA (gồm VAT)', rec ? `${formatVnd(rec.total)} đ` : 'Chưa tính được', rec ? `Chưa VAT ${formatVnd(rec.price)} đ · mục 7` : 'Xem mục 7', 'border-t-amber-500')}
        {kpi('Bán bằng dự toán Nhà nước', verdict ? verdict.label : 'Chưa có số', verdict ? 'Kết luận lãi, lỗ theo quy chế, mục 7' : 'Cần chọn tỷ lệ TT 36 và có công tác', verdict?.key === 'LO' ? 'border-t-red-600' : verdict?.key === 'DUOI_SAN' ? 'border-t-amber-500' : 'border-t-emerald-600')}
      </div>

      <div className="mb-4"><EstimateSteps id={id} /></div>

      <div className="grid gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
        <aside className="lg:sticky lg:top-4 lg:self-start"><EstimateMenu id={id} /></aside>
        <div className="min-w-0 space-y-4">{children}</div>
      </div>
    </>
  )
}
