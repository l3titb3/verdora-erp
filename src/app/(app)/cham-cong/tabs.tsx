import Link from 'next/link'
import { monthKey } from '@/lib/rules/attendance'

const TABS = [
  { href: '/cham-cong', label: 'Bảng chấm công' },
  { href: '/cham-cong/nghi-phep', label: 'Nghỉ phép, nghỉ việc riêng' },
  { href: '/cham-cong/lam-them', label: 'Làm thêm giờ' },
  { href: '/cham-cong/ngay-le', label: 'Ngày nghỉ lễ, tết' },
]

/** Thanh chuyển mục và chọn tháng của phần chấm công */
export function TimeTabs({ active, year, month, withMonth = true }: { active: string; year: number; month: number; withMonth?: boolean }) {
  const prev = month === 1 ? monthKey(year - 1, 12) : monthKey(year, month - 1)
  const next = month === 12 ? monthKey(year + 1, 1) : monthKey(year, month + 1)
  const q = (k: string) => `?thang=${k}`
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-4 text-sm">
        {TABS.map((t) => (
          <Link key={t.href} href={`${t.href}${q(monthKey(year, month))}`} className={t.href === active ? 'font-semibold text-brand' : 'text-muted hover:text-brand'}>
            {t.label}
          </Link>
        ))}
      </div>
      {withMonth && (
        <div className="flex items-center gap-3 text-sm">
          <Link href={`${active}${q(prev)}`} className="text-muted hover:text-brand">&larr; Tháng trước</Link>
          <span className="font-semibold">Tháng {String(month).padStart(2, '0')}/{year}</span>
          <Link href={`${active}${q(next)}`} className="text-muted hover:text-brand">Tháng sau &rarr;</Link>
        </div>
      )}
    </div>
  )
}
