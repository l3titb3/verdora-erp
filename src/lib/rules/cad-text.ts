/**
 * Chữ trong bản vẽ CAD: giải mã TCVN3 (ABC), bỏ mã định dạng MTEXT, chuẩn hóa để so khớp tên cây.
 *
 * Bản vẽ của Việt Nam có chữ gõ bằng phông TCVN3 (.VnTime...) lẫn phông Unicode (Arial...). Thư viện đọc DWG
 * xuất byte thô lẫn với chữ UTF-8, nên phải giải mã từng đoạn: UTF-8 hợp lệ thì giữ, byte lẻ còn lại đọc theo
 * phông của chữ: phông Unicode thì Latin-1, phông TCVN3 thì bảng TCVN3.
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

/**
 * Cách mã hóa byte lẻ (0x80-0xFF) trong một chuỗi chữ:
 * - UNICODE: chữ gõ bằng phông Unicode (Arial, Times New Roman...). LibreDWG ghi ký tự trên U+00FF thành UTF-8
 *   nhưng ký tự U+0080-U+00FF (À Á Â Ê Ó Ô Ú Ø...) thành một byte, nên byte lẻ đọc theo Latin-1.
 * - TCVN3: chữ gõ bằng phông TCVN3 (.VnTime, .VnArial, vntimeh.shx...), byte lẻ đọc theo bảng TCVN3.
 * - null: chưa biết phông. Chuỗi có chữ Unicode trên U+00FF thì coi là UNICODE, không có thì coi là TCVN3.
 */
export type CadEncoding = 'UNICODE' | 'TCVN3' | null

/** Chuỗi byte có chứa chữ UTF-8 trên U+00FF (chữ Việt Unicode như Ế Ộ Ư Đ) */
function hasWideUtf8(b: Uint8Array): boolean {
  for (let i = 0; i < b.length; i++) {
    if (b[i] < 0xc4) continue
    const n = utf8Length(b, i)
    if (n) return true
  }
  return false
}

/** Giải mã byte của một chuỗi: UTF-8 hợp lệ thì giữ, byte lẻ đọc theo Latin-1 (phông Unicode) hoặc TCVN3 */
export function decodeCadBytes(b: Uint8Array, encoding: CadEncoding = null): string {
  const latin1 = encoding === 'UNICODE' || (encoding === null && hasWideUtf8(b))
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
    const t = latin1 ? undefined : TCVN3[c]
    if (t) hadTcvn = true
    out += t ?? String.fromCharCode(c)
    i++
  }
  // TCVN3 không có chữ hoa có dấu (trừ Ă Â Đ Ê Ô Ơ Ư): từ gõ hoa dùng chữ thường có dấu với phông hoa
  return hadTcvn ? out.replace(/[\p{L}]+/gu, (w) => (/[A-Z]/.test(w) && !/[a-z]/.test(w) ? w.toUpperCase() : w)) : out
}

/** Chuỗi đọc theo Latin-1 (mỗi ký tự là một byte; ký tự ngoài 0-255 là chữ Unicode đã giải mã sẵn) -> chữ Unicode */
export function decodeLatin1String(s: string, encoding: CadEncoding = null): string {
  if (!/[\u0080-\u00ff]/.test(s)) return s
  const bytes = (run: string) => Uint8Array.from(run, (ch) => ch.charCodeAt(0))
  // Đã có chữ Unicode giải mã sẵn ngoài 0-255 thì cả chuỗi là chữ Unicode
  const enc: CadEncoding = encoding ?? (/[^\u0000-\u00ff]/.test(s) ? 'UNICODE' : null)
  return s.replace(/[\u0000-\u00ff]+/g, (run) => (/[\u0080-\u00ff]/.test(run) ? decodeCadBytes(bytes(run), enc) : run))
}

/**
 * Cách mã hóa theo phông chữ: tệp phông của kiểu chữ (STYLE) hoặc tên phông trong mã MTEXT (\fArial|b0;).
 * Phông TrueType thông thường (arial.ttf, Times New Roman, Tahoma...) là Unicode; phông có tên bắt đầu bằng
 * ".Vn", "Vn" (trừ VNI) hoặc chứa "TCVN3" là TCVN3. Phông SHX, VNI và phông không rõ trả về null.
 */
export function fontEncoding(font: string | null | undefined): CadEncoding {
  const f = (font ?? '').trim().replace(/^.*[\\/]/, '')
  if (!f) return null
  if (/vni/i.test(f)) return null
  if (/^\.?vn/i.test(f) || /tcvn/i.test(f)) return 'TCVN3'
  if (/\.shx$/i.test(f) || /^(txt|ltypeshp|simplex|romans|monotxt)$/i.test(f)) return null
  return 'UNICODE'
}

/**
 * Giải mã chữ TEXT/MTEXT (chuỗi Latin-1) theo phông: phông của kiểu chữ, đổi phông giữa chừng bằng mã
 * \f...; hoặc \F...; (trong nhóm {...} thì hết nhóm trở lại phông trước). Giữ nguyên mã định dạng để cleanMtext bỏ sau.
 */
export function decodeCadText(raw: string, styleEncoding: CadEncoding = null): string {
  if (!/[\u0080-\u00ff]/.test(raw)) return raw
  if (!/\\[fF]/.test(raw)) return decodeLatin1String(raw, styleEncoding)
  let out = ''
  let seg = ''
  let enc = styleEncoding
  const stack: CadEncoding[] = []
  const flush = () => {
    out += decodeLatin1String(seg, enc)
    seg = ''
  }
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (ch === '\\' && (raw[i + 1] === 'f' || raw[i + 1] === 'F')) {
      const end = raw.indexOf(';', i)
      if (end > i) {
        flush()
        const code = raw.slice(i, end + 1)
        out += code
        const font = code.slice(2, -1).split('|')[0]
        enc = fontEncoding(font) ?? styleEncoding
        i = end
        continue
      }
    }
    if (ch === '\\' && i + 1 < raw.length) {
      seg += ch + raw[i + 1]
      i++
      continue
    }
    if (ch === '{') {
      flush()
      out += ch
      stack.push(enc)
      continue
    }
    if (ch === '}') {
      flush()
      out += ch
      enc = stack.length ? (stack.pop() as CadEncoding) : styleEncoding
      continue
    }
    seg += ch
  }
  flush()
  return out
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
