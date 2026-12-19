'use client'

import { startTransition, useActionState, useState } from 'react'
import type { ActionState } from '@/lib/action'
import { parseNumber } from '@/lib/action'
import { buttonClass } from './ui'
import { formatVnd } from '@/lib/rules/money'
import { QUICK_KINDS, QUICK_KIND_LABEL, quickLine, type QuickKind } from '@/lib/rules/quick-price'

export type QuickRow = { kind: string; name: string; unit: string; quantity: string; unitCost: string; wastagePct: string; source: string }

const blank = (kind: QuickKind = 'VAT_TU'): QuickRow => ({ kind, name: '', unit: '', quantity: '', unitCost: '', wastagePct: '', source: '' })

const cell = 'w-full rounded-lg border border-line bg-white px-2 py-1.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/15'

/** Số tiền tạm tính của một dòng khi đang gõ (cùng công thức với phần tính giá); null khi chưa đủ số lượng, đơn giá */
function preview(r: QuickRow): number | null {
  const quantity = parseNumber(r.quantity)
  const unitCost = parseNumber(r.unitCost)
  if (!r.name.trim() || quantity === null || quantity <= 0 || unitCost === null || unitCost < 0) return null
  const kind = (QUICK_KINDS as readonly string[]).includes(r.kind) ? (r.kind as QuickKind) : 'KHAC'
  const w = parseNumber(r.wastagePct) ?? 0
  return quickLine({ kind, name: r.name, unit: r.unit, quantity, unitCost, wastagePct: w >= 0 && w < 100 ? w : 0 }).amount
}

/**
 * Bảng nhập chi phí sơ bộ: mỗi dòng là một khoản (cây, vật tư, nhân công, vận chuyển, máy, chi phí khác). Lưu cả bảng
 * một lần; báo lỗi thì giữ nguyên những gì đã nhập.
 */
export function QuickLinesEditor({ action, initial, readOnly }: { action: (prev: ActionState, fd: FormData) => Promise<ActionState>; initial: QuickRow[]; readOnly?: boolean }) {
  const [rows, setRows] = useState<QuickRow[]>(() => [...initial, ...Array.from({ length: Math.max(3, 8 - initial.length) }, () => blank())])
  const [state, formAction, pending] = useActionState(action, undefined)
  const set = (i: number, key: keyof QuickRow, value: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [key]: value } : r)))
  const amounts = rows.map(preview)
  const total = amounts.reduce<number>((s, a) => s + (a ?? 0), 0)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const fd = new FormData(e.currentTarget)
        startTransition(() => formAction(fd))
      }}
      className="space-y-3"
    >
      <input type="hidden" name="rowCount" value={rows.length} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-muted">
              <th className="w-8 px-1 py-2">#</th>
              <th className="w-36 px-1 py-2">Loại chi phí</th>
              <th className="px-1 py-2">Tên khoản, quy cách</th>
              <th className="w-20 px-1 py-2">ĐVT</th>
              <th className="w-24 px-1 py-2 text-right">Số lượng</th>
              <th className="w-32 px-1 py-2 text-right">Đơn giá (đ, chưa VAT)</th>
              <th className="w-20 px-1 py-2 text-right">Hao hụt %</th>
              <th className="w-32 px-1 py-2 text-right">Thành tiền</th>
              <th className="w-40 px-1 py-2">Nguồn giá</th>
              <th className="w-10 px-1 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-line align-top">
                <td className="px-1 py-1.5 text-muted">{i + 1}</td>
                <td className="px-1 py-1">
                  <select name={`kind_${i}`} aria-label={`Loại chi phí dòng ${i + 1}`} className={cell} value={r.kind} disabled={readOnly} onChange={(e) => set(i, 'kind', e.target.value)}>
                    {QUICK_KINDS.map((k) => (
                      <option key={k} value={k}>{QUICK_KIND_LABEL[k]}</option>
                    ))}
                  </select>
                </td>
                <td className="px-1 py-1"><input name={`name_${i}`} aria-label={`Tên khoản dòng ${i + 1}`} className={cell} value={r.name} disabled={readOnly} onChange={(e) => set(i, 'name', e.target.value)} /></td>
                <td className="px-1 py-1"><input name={`unit_${i}`} aria-label={`Đơn vị tính dòng ${i + 1}`} className={cell} value={r.unit} disabled={readOnly} onChange={(e) => set(i, 'unit', e.target.value)} /></td>
                <td className="px-1 py-1"><input name={`quantity_${i}`} aria-label={`Số lượng dòng ${i + 1}`} inputMode="decimal" className={`${cell} text-right`} value={r.quantity} disabled={readOnly} onChange={(e) => set(i, 'quantity', e.target.value)} /></td>
                <td className="px-1 py-1"><input name={`unitCost_${i}`} aria-label={`Đơn giá dòng ${i + 1}`} inputMode="numeric" className={`${cell} text-right`} value={r.unitCost} disabled={readOnly} onChange={(e) => set(i, 'unitCost', e.target.value)} /></td>
                <td className="px-1 py-1">
                  <input
                    name={`wastagePct_${i}`}
                    aria-label={`Hao hụt dòng ${i + 1}`}
                    inputMode="decimal"
                    className={`${cell} text-right`}
                    value={r.kind === 'VAT_TU' ? r.wastagePct : ''}
                    placeholder={r.kind === 'VAT_TU' ? '0' : 'không áp dụng'}
                    disabled={readOnly || r.kind !== 'VAT_TU'}
                    onChange={(e) => set(i, 'wastagePct', e.target.value)}
                  />
                </td>
                <td className="num px-1 py-1.5 text-right">{amounts[i] === null ? (r.name.trim() ? <span className="text-orange-700">thiếu số</span> : '') : formatVnd(amounts[i])}</td>
                <td className="px-1 py-1"><input name={`source_${i}`} aria-label={`Nguồn giá dòng ${i + 1}`} className={cell} value={r.source} disabled={readOnly} placeholder="Báo giá NCC, giá thị trường..." onChange={(e) => set(i, 'source', e.target.value)} /></td>
                <td className="px-1 py-1">
                  {!readOnly && (
                    <button type="button" className="rounded-lg px-2 py-1.5 text-xs text-muted hover:bg-red-50 hover:text-red-700" aria-label={`Xóa dòng ${i + 1}`} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
                      Xóa
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-line font-semibold">
              <td colSpan={7} className="px-1 py-2 text-right">Cộng chi phí trực tiếp (tạm tính khi đang nhập)</td>
              <td className="num px-1 py-2 text-right">{formatVnd(total)}</td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </div>
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={buttonClass('secondary', 'sm')} onClick={() => setRows((rs) => [...rs, ...Array.from({ length: 5 }, () => blank())])}>
            + Thêm 5 dòng
          </button>
          <button type="submit" disabled={pending} className={buttonClass('primary')}>
            {pending ? 'Đang tính...' : 'Lưu và tính giá'}
          </button>
          {state?.error && <p role="alert" className="text-sm font-medium text-red-700">{state.error}</p>}
          {state?.ok && <p className="text-sm font-medium text-emerald-700">{state.ok}</p>}
        </div>
      )}
    </form>
  )
}
