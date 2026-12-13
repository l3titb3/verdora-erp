import type { ReactNode } from 'react'

export type DocCompany = {
  name: string
  englishName?: string | null
  taxCode: string
  phone: string
  email: string
  address: string
  slogan?: string | null
}

const GREEN = '#2E5E3A'

/**
 * Tiêu đề thư theo chuẩn trình bày VERDORA (biểu mẫu BM-KD v5, 12/2026): logo trái, khối thông tin công ty căn giữa,
 * tên công ty đậm xanh, dòng thông tin và dòng giới thiệu cỡ nhỏ, vạch xanh phía dưới.
 */
export function Letterhead({ company }: { company: DocCompany }) {
  return (
    <table className="mb-3 w-full" style={{ borderBottom: `1.5px solid ${GREEN}` }}>
      <tbody>
        <tr className="align-middle">
          <td className="w-[22mm] pb-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-verdora.png" alt="VERDORA" style={{ height: '19mm', width: 'auto' }} />
          </td>
          <td className="pb-1 text-center leading-tight">
            <div className="text-[14.5px] font-bold uppercase" style={{ color: GREEN }}>{company.name}</div>
            <div className="text-[12px]">
              {company.englishName && <>{company.englishName}<br /></>}
              MST: {company.taxCode} | ĐT: {company.phone} | Email: {company.email}
              <br />
              Địa chỉ: {company.address}
            </div>
            {company.slogan && <div className="text-[12px] italic">{company.slogan}</div>}
          </td>
          <td className="w-[22mm]" />
        </tr>
      </tbody>
    </table>
  )
}

/** Phần đầu văn bản: tiêu đề thư, số văn bản và quốc hiệu, tiêu ngữ, địa danh, ngày tháng (NĐ 30/2020/NĐ-CP) */
export function DocHeader({ company, number, place = 'Khánh Hòa', date }: { company: DocCompany; number?: string; place?: string; date: Date }) {
  return (
    <>
      <Letterhead company={company} />
      <table className="mb-4 w-full">
        <tbody>
          <tr className="align-top">
            <td className="w-[42%] text-center">
              <div className="font-bold uppercase">{company.name}</div>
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

/**
 * Phần đầu biên bản theo bộ biểu mẫu BM-KD v5 (BM-KD-04 đến BM-KD-10, BM-KD-14): tiêu đề thư, bên trái tên công ty,
 * bên phải quốc hiệu, tiêu ngữ. Số văn bản và địa danh, ngày tháng chỉ in khi mẫu có (BM-KD-14).
 */
export function FormHeader({ company, number, dateLine }: { company: DocCompany; number?: string; dateLine?: string }) {
  return (
    <>
      <Letterhead company={company} />
      <table className="mb-2 w-full">
        <tbody>
          <tr className="align-top">
            <td className="w-[42%] text-center">
              <div className="font-bold uppercase">{company.name}</div>
              <div className="mx-auto mt-1 w-24 border-t border-black" />
              {number && <div className="mt-1">Số: {number}</div>}
            </td>
            <td className="text-center">
              <div className="font-bold">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
              <div className="font-bold">Độc lập - Tự do - Hạnh phúc</div>
              <div className="mx-auto mt-1 w-40 border-t border-black" />
              {dateLine && <div className="mt-2 italic">{dateLine}</div>}
            </td>
          </tr>
        </tbody>
      </table>
    </>
  )
}

/** Tên biểu mẫu in đậm, cỡ lớn, căn giữa */
export function FormTitle({ children }: { children: ReactNode }) {
  return <h1 className="mt-3 mb-2 text-center text-xl font-bold">{children}</h1>
}

/** Ô đánh dấu trên biểu mẫu: ☒ khi đã chọn, ☐ khi để trống */
export function Box({ checked, children }: { checked?: boolean; children: ReactNode }) {
  return <span className="mr-3 whitespace-nowrap">{checked ? '☒' : '☐'} {children}</span>
}

/** Chỗ trống để điền tay khi phần mềm chưa có dữ liệu */
export const DOTS = '........................................'
export const SHORT_DOTS = '........................'
export const BLANK_DATE = '..... /..... /20.....'

/** Chân trang theo chuẩn VERDORA: vạch xanh mảnh; trái "mã biểu mẫu | tên văn bản"; phải số trang khi in */
export function DocFooter({ code, title }: { code: string; title: string }) {
  return (
    <div className="mt-8 flex justify-between pt-1 text-[10.5px]" style={{ borderTop: `0.5pt solid ${GREEN}` }}>
      <span>
        <b style={{ color: GREEN }}>{code}</b> | <i className="text-zinc-600">{title}</i>
      </span>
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
