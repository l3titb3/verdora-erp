import { estimateView } from '@/lib/queries/estimate-view'
import { Card } from '@/components/ui'
import { ScreenTitle } from '@/components/estimate-screen'
import { basisTag } from '@/components/estimate-lines'
import { formatVnd } from '@/lib/rules/money'
import { KIND_LABEL } from '@/lib/rules/estimate'

export const metadata = { title: 'Đơn giá chi tiết' }

const qtyFmt = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 4 })

/** 5. Đơn giá chi tiết: phân tích hao phí x đơn giá của từng mã công tác (mỗi mã, đơn giá hiển thị một lần) */
export default async function UnitPricePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { lines } = await estimateView(id)
  const seen = new Set<string>()
  const unique = lines.filter((l) => {
    const k = `${l.code}|${l.name}|${l.unitVl}|${l.unitNc}|${l.unitM}`
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
  return (
    <>
      <ScreenTitle no="5" title="Đơn giá chi tiết" description="Phân tích đơn giá từng mã: thành phần hao phí theo định mức nhân đơn giá tài nguyên; dòng báo giá, cước lấy nguyên giá đã chụp." />
      {unique.length ? (
        unique.map((l) => {
          const tag = basisTag(l)
          return (
            <Card key={l.id} title={<span>{l.code} · {l.name} <span className="font-normal text-muted">({l.unit})</span></span>} badge={<span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${tag.className}`}>{tag.label}</span>}>
              <table className="w-full text-sm">
                <thead><tr className="text-xs text-muted"><th className="text-left">Mã</th><th className="text-left">Thành phần</th><th>ĐVT</th><th className="text-right">Hao phí</th><th className="text-right">Đơn giá</th></tr></thead>
                <tbody>
                  {l.comps.map((c) => (
                    <tr key={c.code} className="border-t border-line">
                      <td>{c.code}</td><td>{KIND_LABEL[c.kind]}: {c.name}</td><td className="text-center">{c.unit}</td><td className="num text-right">{qtyFmt(c.qty)}</td>
                      <td className={c.price === null && c.unit.trim() !== '%' ? 'text-right font-semibold text-red-700' : 'num text-right'}>{c.unit.trim() === '%' ? '-' : c.price === null ? 'Chưa có giá' : formatVnd(c.price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-2 flex flex-wrap gap-4 text-sm">
                <span>Đơn giá VL <b className="num">{formatVnd(l.unitVl)}</b></span>
                <span>NC <b className="num">{formatVnd(l.unitNc)}</b></span>
                <span>Máy <b className="num">{formatVnd(l.unitM)}</b></span>
                {(l.kVl !== 1 || l.kNc !== 1 || l.kM !== 1) && <span className="text-orange-700">Hệ số VL {l.kVl}, NC {l.kNc}, máy {l.kM}</span>}
              </div>
            </Card>
          )
        })
      ) : (
        <p className="text-sm text-muted">Chưa có công tác.</p>
      )}
    </>
  )
}
