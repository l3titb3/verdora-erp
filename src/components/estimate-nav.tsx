'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

/** Menu của một dự toán theo mẫu giao diện Ken duyệt 20/12/2026: 5 bước và danh mục màn hình theo nhóm */
type NavItem = { no: string; label: string; path: string | null; note?: string }

export const ESTIMATE_NAV: { title: string; items: NavItem[] }[] = [
  {
    title: 'I. Khối lượng',
    items: [
      { no: '0', label: 'Tổng quan dự án', path: '' },
      { no: '1', label: 'Dự toán hạng mục', path: '/hang-muc' },
      { no: '1B', label: 'Mẫu cấu kiện cây xanh', path: '/mau-cau-kien' },
      { no: '1C', label: 'Đọc bản vẽ CAD', path: '/doc-ban-ve' },
    ],
  },
  {
    title: 'II. Giá vật tư, máy, đơn giá',
    items: [
      { no: '3', label: 'Vật tư, cây giống, bù giá', path: '/vat-tu' },
      { no: '3B', label: 'Căn cứ giá', path: '/can-cu-gia' },
      { no: '4', label: 'Cước vận chuyển', path: '/van-chuyen' },
      { no: '5', label: 'Đơn giá chi tiết', path: '/don-gia' },
    ],
  },
  {
    title: 'III. Tổng hợp và giá bán',
    items: [
      { no: '6', label: 'Tổng hợp kinh phí', path: '/tong-hop' },
      { no: '6B', label: 'Tổng mức đầu tư', path: '/tong-muc-dau-tu' },
      { no: '7', label: 'Giá bán, lãi lỗ', path: '/gia-ban' },
      { no: '7B', label: 'Giải trình cơ cấu giá', path: '/co-cau-gia' },
      { no: '7C', label: 'Thuyết minh dự toán', path: '/thuyet-minh' },
    ],
  },
  {
    title: 'IV. Hồ sơ',
    items: [
      { no: '9', label: 'Thông tin, phê duyệt, in, xuất', path: '/thong-tin' },
      { no: '9B', label: 'Báo giá gửi khách', path: '/bao-gia-gui-khach' },
      { no: '10', label: 'Định mức, bảng giá', path: 'DANH_MUC' },
    ],
  },
]

const STEPS: { no: string; label: string; paths: string[] }[] = [
  { no: '1', label: 'Khối lượng', paths: ['', '/hang-muc', '/mau-cau-kien', '/doc-ban-ve'] },
  { no: '2', label: 'Giá vật tư, máy', paths: ['/vat-tu', '/can-cu-gia', '/van-chuyen', '/don-gia', '/bu-gia'] },
  { no: '3', label: 'Tổng hợp, giá bán', paths: ['/tong-hop', '/tong-muc-dau-tu', '/gia-ban', '/co-cau-gia', '/thuyet-minh'] },
  { no: '4', label: 'Phê duyệt, in, xuất', paths: ['/thong-tin', '/bao-gia-gui-khach'] },
]

function href(id: string, path: string) {
  return path === 'DANH_MUC' ? '/du-toan/danh-muc' : `/du-toan/${id}${path}`
}

function current(pathname: string, id: string) {
  const rest = pathname.slice(`/du-toan/${id}`.length)
  return rest.replace(/\/$/, '')
}

export function EstimateSteps({ id }: { id: string }) {
  const rest = current(usePathname(), id)
  return (
    <nav aria-label="Các bước lập dự toán" className="flex flex-wrap gap-2">
      {STEPS.map((s) => {
        const on = s.paths.includes(rest)
        return (
          <Link
            key={s.no}
            href={href(id, s.paths[0] === '' ? '' : s.paths[0])}
            aria-current={on ? 'step' : undefined}
            className={`flex min-h-10 items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-4 text-sm ${on ? 'border-brand bg-brand font-semibold text-white' : 'border-line bg-white text-ink hover:border-brand'}`}
          >
            <span className={`inline-flex size-7 items-center justify-center rounded-full text-xs font-bold ${on ? 'bg-white text-brand' : 'bg-emerald-50 text-brand'}`}>{s.no}</span>
            {s.label}
          </Link>
        )
      })}
    </nav>
  )
}

export function EstimateMenu({ id }: { id: string }) {
  const rest = current(usePathname(), id)
  return (
    <nav aria-label="Màn hình dự toán" className="space-y-4 rounded-2xl border border-line bg-white p-3">
      {ESTIMATE_NAV.map((g) => (
        <div key={g.title}>
          <div className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted">{g.title}</div>
          <ul>
            {g.items.map((it) => {
              if (it.path === null)
                return (
                  <li key={it.no} className="flex min-h-10 items-center gap-2 px-2 text-sm text-muted">
                    <span className="w-7 text-xs font-semibold">{it.no}</span>
                    <span>{it.label}</span>
                    {it.note && <span className="ml-auto rounded bg-gray-100 px-1.5 text-[11px]">{it.note}</span>}
                  </li>
                )
              const on = it.path === rest
              return (
                <li key={it.no}>
                  <Link
                    href={href(id, it.path)}
                    aria-current={on ? 'page' : undefined}
                    className={`flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm ${on ? 'bg-brand font-semibold text-white' : 'text-ink hover:bg-emerald-50'}`}
                  >
                    <span className={`w-7 text-xs font-semibold ${on ? 'text-white' : 'text-brand'}`}>{it.no}</span>
                    <span>{it.label}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}
