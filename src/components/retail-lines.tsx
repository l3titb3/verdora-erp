'use client'

import { useState } from 'react'
import { buttonClass } from './ui'

export type RetailProductOption = { id: string; label: string; name: string; spec: string; unit: string; price: number; group: string | null }
type Line = { key: number; productId: string; name: string; spec: string; unit: string; qty: string; price: string; group: string }

const control = 'w-full rounded-lg border border-line bg-white px-2 py-1.5 text-sm outline-none focus:border-brand'

function parse(v: string): number {
  const s = v.replace(/\s/g, '')
  const n = Number(/^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s.replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

/** Bảng dòng sản phẩm của đơn bán lẻ: chọn từ danh mục 04.3 hoặc nhập tay; chọn nhóm bảo hành theo Điều 6.1 QC-KD-02 */
export function RetailLines({ products, groups }: { products: RetailProductOption[]; groups: Array<{ value: string; label: string }> }) {
  const empty = (key: number): Line => ({ key, productId: '', name: '', spec: '', unit: 'Cây', qty: '1', price: '', group: '' })
  const [lines, setLines] = useState<Line[]>([empty(1)])
  const [nextKey, setNextKey] = useState(2)
  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  const subtotal = lines.reduce((s, l) => s + Math.round(parse(l.qty) * parse(l.price)), 0)

  return (
    <div className="space-y-3">
      {lines.map((l, i) => (
        <div key={l.key} className="grid grid-cols-1 gap-2 rounded-xl border border-line p-3 sm:grid-cols-12">
          <input type="hidden" name="lineProduct" value={l.productId} />
          <label className="sm:col-span-12 text-xs font-semibold text-muted">
            Dòng {i + 1}: chọn từ danh mục
            <select
              aria-label={`Sản phẩm dòng ${i + 1}`}
              className={control}
              value={l.productId}
              onChange={(e) => {
                const p = products.find((x) => x.id === e.target.value)
                update(l.key, p ? { productId: p.id, name: p.name, spec: p.spec, unit: p.unit, price: String(p.price), group: p.group ?? l.group } : { productId: '' })
              }}
            >
              <option value="">Nhập tay</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <input aria-label={`Tên cây, sản phẩm dòng ${i + 1}`} name="lineName" placeholder="Tên cây, sản phẩm" className={`${control} sm:col-span-4`} value={l.name} onChange={(e) => update(l.key, { name: e.target.value })} />
          <input aria-label={`Quy cách dòng ${i + 1}`} name="lineSpec" placeholder="Quy cách (chiều cao, tán, bầu, chậu)" className={`${control} sm:col-span-4`} value={l.spec} onChange={(e) => update(l.key, { spec: e.target.value })} />
          <input aria-label={`Đơn vị tính dòng ${i + 1}`} name="lineUnit" placeholder="ĐVT" className={`${control} sm:col-span-1`} value={l.unit} onChange={(e) => update(l.key, { unit: e.target.value })} />
          <input aria-label={`Số lượng dòng ${i + 1}`} name="lineQty" inputMode="decimal" className={`${control} sm:col-span-1`} value={l.qty} onChange={(e) => update(l.key, { qty: e.target.value })} />
          <input aria-label={`Đơn giá chưa VAT dòng ${i + 1}`} name="linePrice" inputMode="numeric" placeholder="Đơn giá chưa VAT" className={`${control} sm:col-span-2`} value={l.price} onChange={(e) => update(l.key, { price: e.target.value })} />
          <select aria-label={`Nhóm bảo hành dòng ${i + 1}`} name="lineGroup" className={`${control} sm:col-span-10`} value={l.group} onChange={(e) => update(l.key, { group: e.target.value })}>
            <option value="">Chọn nhóm bảo hành (Điều 6.1)</option>
            {groups.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
          </select>
          <div className="flex items-center justify-end gap-3 sm:col-span-2">
            <span className="num text-sm">{Math.round(parse(l.qty) * parse(l.price)).toLocaleString('vi-VN')}</span>
            {lines.length > 1 && (
              <button type="button" className="text-xs text-red-700 hover:underline" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                Xóa
              </button>
            )}
          </div>
        </div>
      ))}
      <div className="flex items-center justify-between">
        <button
          type="button"
          className={buttonClass('secondary', 'sm')}
          onClick={() => {
            setLines((ls) => [...ls, empty(nextKey)])
            setNextKey((k) => k + 1)
          }}
        >
          + Thêm dòng
        </button>
        <span className="text-sm">Cộng tiền hàng chưa VAT: <strong className="num">{subtotal.toLocaleString('vi-VN')}</strong> đồng</span>
      </div>
    </div>
  )
}
