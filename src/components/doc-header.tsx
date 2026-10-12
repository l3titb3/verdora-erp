import type { ReactNode } from 'react'

/** Phần đầu văn bản theo thể thức các biểu mẫu của công ty (bộ hồ sơ Final: tiêu đề thư có dòng giới thiệu) */
export function DocHeader({ company, slogan, number, place = 'Khánh Hòa', date }: { company: string; slogan?: string | null; number?: string; place?: string; date: Date }) {
  return (
    <>
    {slogan && (
      <div className="mb-3 border-b border-black pb-1 text-center">
        <div className="font-bold uppercase">{company}</div>
        <div className="text-[12px] italic">{slogan}</div>
      </div>
    )}
    <table className="mb-4 w-full">
      <tbody>
        <tr className="align-top">
          <td className="w-[42%] text-center">
            <div className="font-bold uppercase">{company}</div>
            <div className="mx-auto mt-1 w-24 border-t border-black" />
            {number && <div className="mt-1">Số: {number}</div>}
          </td>
          <td className="text-center">
            <div className="font-bold">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
            <div className="font-bold">Độc lập - Tự do - Hạnh phúc</div>
            <div className="mx-auto mt-1 w-40 border-t border-black" />
            <div className="mt-2 italic">
              {place}, ngày {pad(date.getUTCDate())} tháng {pad(date.getUTCMonth() + 1)} năm {date.getUTCFullYear()}
            </div>
          </td>
        </tr>
      </tbody>
    </table>
    </>
  )
}

/** Chân trang: thông tin doanh nghiệp theo mẫu bộ hồ sơ Final */
export function DocFooter({ company }: { company: { name: string; taxCode: string; phone: string; address: string; email: string } }) {
  return (
    <div className="mt-8 border-t border-black pt-1 text-center text-[11px] leading-snug">
      {company.name} | MST: {company.taxCode} | ĐT: {company.phone}
      <br />
      Địa chỉ: {company.address} | Email: {company.email}
    </div>
  )
}

const pad = (n: number) => String(n).padStart(2, '0')

export function DocTable({ children }: { children: ReactNode }) {
  return <table className="my-3 w-full border-collapse [&_td]:border [&_td]:border-black [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-black [&_th]:px-2 [&_th]:py-1">{children}</table>
}

export function Signatures({ left, right }: { left?: { title: string; note?: string; name?: string }; right: { title: string; note?: string; name?: string } }) {
  const cell = (s?: { title: string; note?: string; name?: string }) =>
    s ? (
      <td className="w-1/2 text-center align-top">
        <div className="font-bold">{s.title}</div>
        <div className="italic">{s.note ?? '(Ký, ghi rõ họ tên)'}</div>
        <div className="h-24" />
        {s.name && <div className="font-bold">{s.name}</div>}
      </td>
    ) : (
      <td className="w-1/2" />
    )
  return (
    <table className="mt-6 w-full break-inside-avoid">
      <tbody>
        <tr>
          {cell(left)}
          {cell(right)}
        </tr>
      </tbody>
    </table>
  )
}
