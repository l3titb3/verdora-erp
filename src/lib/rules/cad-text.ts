/**
 * Chữ trong bản vẽ CAD: giải mã TCVN3 (ABC), bỏ mã định dạng MTEXT, chuẩn hóa để so khớp tên cây.
 *
 * Bản vẽ cũ của Việt Nam thường gõ bằng phông TCVN3 (.VnTime...). Thư viện đọc DWG xuất các chuỗi
 * này dưới dạng byte thô lẫn với chữ UTF-8 đã chuyển, nên phải giải mã từng đoạn: đoạn nào là UTF-8
 * hợp lệ thì giữ, byte lẻ còn lại đọc theo bảng TCVN3.
 */

/** Bảng TCVN3 (TCVN 5712:1993, bảng VN3): byte -> chữ Unicode. Byte không có trong bảng giữ theo Latin-1 */
const TCVN3: Record<number, string> = {
  0xa1: 'Ă', 0xa2: 'Â', 0xa3: 'Ê', 0xa4: 'Ô', 0xa5: 'Ơ', 0xa6: 'Ư', 0xa7: 'Đ',
  0xa8: 'ă', 0xa9: 'â', 0xaa: 'ê', 0xab: 'ô', 0xac: 'ơ', 0xad: 'ư', 0xae: 'đ',
  0xb5: 'à', 0xb6: 'ả', 0xb7: 'ã', 0xb8: 'á', 0xb9: 'ạ',
  0xbb: 'ằ', 0xbc: 'ẳ', 0xbd: 'ẵ', 0xbe: 'ắ', 0xc6: 'ặ',
  0xc7: 'ầ', 0xc8: 'ẩ', 0xc9: 'ẫ', 0xca: 'ấ', 0xcb: 'ậ',
  0xcc: 'è', 0xce: 'ẻ', 0xcf: 'ẽ', 0xd0: 'é', 0xd1: 'ẹ',
  0xd2: 'ề', 0xd3: 'ể', 0xd4: 'ễ', 0xd5: 'ế', 0xd6: 'ệ',
  0xd7: 'ì', 0xd8: 'ỉ', 0xdc: 'ĩ', 0xdd: 'í', 0xde: 'ị',
  0xdf: 'ò', 0xe1: 'ỏ', 0xe2: 'õ', 0xe3: 'ó', 0xe4: 'ọ',
  0xe5: 'ồ', 0xe6: 'ổ', 0xe7: 'ỗ', 0xe8: 'ố', 0xe9: 'ộ',
  0xea: 'ờ', 0xeb: 'ở', 0xec: 'ỡ', 0xed: 'ớ', 0xee: 'ợ',
  0xef: 'ù', 0xf1: 'ủ', 0xf2: 'ũ', 0xf3: 'ú', 0xf4: 'ụ',
  0xf5: 'ừ', 0xf6: 'ử', 0xf7: 'ữ', 0xf8: 'ứ', 0xf9: 'ự',
  0xfa: 'ỳ', 0xfb: 'ỷ', 0xfc: 'ỹ', 0xfd: 'ý', 0xfe: 'ỵ',
}

/** Độ dài chuỗi UTF-8 hợp lệ bắt đầu tại i (0 nếu không hợp lệ) */
function utf8Length(b: Uint8Array, i: number): number {
  const c = b[i]
  const n = c >= 0xc2 && c <= 0xdf ? 2 : c >= 0xe0 && c <= 0xef ? 3 : c >= 0xf0 && c <= 0xf4 ? 4 : 0
  if (!n || i + n > b.length) return 0
  for (let k = 1; k < n; k++) if ((b[i + k] & 0xc0) !== 0x80) return 0
  if (c === 0xe0 && b[i + 1] < 0xa0) return 0
  if (c === 0xf0 && b[i + 1] < 0x90) return 0
  return n
}

/** Giải mã byte của một chuỗi: UTF-8 hợp lệ thì giữ, byte lẻ đọc theo TCVN3; từ viết hoa thì viết hoa cả chữ có dấu */
export function decodeCadBytes(b: Uint8Array): string {
  let out = ''
  let hadTcvn = false
  for (let i = 0; i < b.length; ) {
    const c = b[i]
    if (c < 0x80) {
      out += String.fromCharCode(c)
      i++
      continue
    }
    const n = utf8Length(b, i)
    if (n) {
      out += Buffer.from(b.subarray(i, i + n)).toString('utf8')
      i += n
      continue
    }
    const t = TCVN3[c]
    if (t) hadTcvn = true
    out += t ?? String.fromCharCode(c)
    i++
  }
  // TCVN3 không có chữ hoa có dấu (trừ Ă Â Đ Ê Ô Ơ Ư): từ gõ hoa dùng chữ thường có dấu với phông hoa
  return hadTcvn ? out.replace(/[\p{L}]+/gu, (w) => (/[A-Z]/.test(w) && !/[a-z]/.test(w) ? w.toUpperCase() : w)) : out
}

/** Chuỗi đọc theo Latin-1 (mỗi ký tự là một byte; ký tự ngoài 0-255 là chữ Unicode đã giải mã sẵn) -> chữ Unicode */
export function decodeLatin1String(s: string): string {
  if (!/[\u0080-\u00ff]/.test(s)) return s
  return s.replace(/[\u0000-\u00ff]+/g, (run) => (/[\u0080-\u00ff]/.test(run) ? decodeCadBytes(Uint8Array.from(run, (ch) => ch.charCodeAt(0))) : run))
}

/** Bỏ mã định dạng MTEXT ({\fArial|b0;...}, \P, \W0.85;, \U+1EA0...) */
export function cleanMtext(raw: string): string {
  return raw
    .replace(/\\U\+([0-9a-fA-F]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\p[^;\\]*;/g, '')
    .replace(/\\P/g, ' ')
    .replace(/\\[fFcCHhWwTtQqAa][^;]*;/g, '')
    .replace(/\\S([^;]*);/g, (_, x: string) => x.replace(/[#^]/g, '/'))
    .replace(/\\[LlOoKk]/g, '')
    .replace(/\\~/g, ' ')
    .replace(/\\([\\{}])/g, '$1')
    .replace(/[{}]/g, '')
    .replace(/%%[cCdDpPuUoO]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Chuẩn hóa để so khớp: bỏ dấu, chữ thường, đ -> d, chỉ giữ chữ và số, cách nhau một dấu cách */
export function normalizeName(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Bỏ cả dấu cách: "Chà là" -> "chala" (tên khối CAD thường viết liền) */
export function compactName(s: string): string {
  return normalizeName(s).replace(/ /g, '')
}

/** Viết hoa chữ đầu: "xoài" -> "Xoài" */
export function capitalize(s: string): string {
  const t = s.trim().toLowerCase()
  return t ? t[0].toUpperCase() + t.slice(1) : t
}
