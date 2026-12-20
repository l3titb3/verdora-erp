import { compactName, normalizeName } from './cad-text'

/**
 * Danh mục tên cây cảnh quan thường gặp, dùng để nhận ký hiệu cây theo tên khối (block) và tên lớp (layer)
 * trong bản vẽ CAD. Chỉ là tên gọi để so khớp, không mang quy cách hay giá. Tên khác (ví dụ tên trong
 * báo giá đã duyệt) được bổ sung khi chạy.
 */
export type PlantName = { name: string; aliases?: string[] }

export const PLANT_NAMES: PlantName[] = [
  // Cây bóng mát, cây đường phố
  { name: 'Chà là' }, { name: 'Kèn hồng' }, { name: 'Xoài' }, { name: 'Lộc vừng' }, { name: 'Bàng Đài Loan', aliases: ['Bàng lá nhỏ', 'Bàng Singapore'] },
  { name: 'Bàng' }, { name: 'Chuông vàng' }, { name: 'Sao đen' }, { name: 'Dầu rái', aliases: ['Dầu con rái'] }, { name: 'Lim xẹt' },
  { name: 'Phượng vĩ' }, { name: 'Bằng lăng', aliases: ['Bằng lăng tím'] }, { name: 'Osaka vàng' }, { name: 'Osaka đỏ' }, { name: 'Muồng hoàng yến', aliases: ['Bò cạp vàng'] },
  { name: 'Giáng hương' }, { name: 'Me tây' }, { name: 'Sấu' }, { name: 'Lát hoa' }, { name: 'Viết' }, { name: 'Long não' }, { name: 'Sữa' },
  { name: 'Xà cừ' }, { name: 'Muồng đen' }, { name: 'Muồng hoa đào' }, { name: 'Hoa sữa' }, { name: 'Ngọc lan' }, { name: 'Hoàng lan' },
  { name: 'Sứ', aliases: ['Hoa sứ', 'Sứ đại', 'Đại'] }, { name: 'Sứ Thái' }, { name: 'Móng bò' }, { name: 'Lộc vừng đỏ' }, { name: 'Si' }, { name: 'Đa' },
  { name: 'Đa búp đỏ' }, { name: 'Sanh' }, { name: 'Bồ đề' }, { name: 'Gõ đỏ' }, { name: 'Cẩm lai' }, { name: 'Trắc' }, { name: 'Sưa' },
  { name: 'Hoa ban' }, { name: 'Ban tím' }, { name: 'Ô môi' }, { name: 'Điệp vàng' }, { name: 'Điệp' }, { name: 'Phượng tím' }, { name: 'Huỳnh liên' }, { name: 'Ngâu' },
  { name: 'Mít' }, { name: 'Vú sữa' }, { name: 'Nhãn' }, { name: 'Bưởi' }, { name: 'Khế' }, { name: 'Ổi' }, { name: 'Lựu' }, { name: 'Mận' },
  { name: 'Trứng cá' }, { name: 'Bàng vuông' }, { name: 'Phi lao' }, { name: 'Keo lá tràm' }, { name: 'Bạch đàn' }, { name: 'Tràm' }, { name: 'Cù tràm' },
  { name: 'Tùng la hán' }, { name: 'Tùng tháp' }, { name: 'Tùng bách tán' }, { name: 'Thông' }, { name: 'Thông ba lá' }, { name: 'Liễu' }, { name: 'Đào' }, { name: 'Mai' },
  { name: 'Mai vàng' }, { name: 'Mai chiếu thủy' }, { name: 'Mai vạn phúc' }, { name: 'Hoa giấy', aliases: ['Bông giấy'] }, { name: 'Dàn hoa giấy', aliases: ['Giàn hoa giấy'] },
  // Họ cau dừa, thiên tuế
  { name: 'Dừa' }, { name: 'Cau vua' }, { name: 'Cau trắng' }, { name: 'Cau bụng' }, { name: 'Cau sâm banh' }, { name: 'Cau đuôi chồn' }, { name: 'Cau lùn' },
  { name: 'Cọ dầu' }, { name: 'Cọ Mỹ' }, { name: 'Kè bạc' }, { name: 'Thiên tuế' }, { name: 'Vạn tuế' }, { name: 'Phát tài' }, { name: 'Phát tài núi' },
  // Cây bụi, cây viền, cây trồng mảng
  { name: 'Mẫu đơn' }, { name: 'Hồng lộc' }, { name: 'Ắc ó' }, { name: 'Chuỗi ngọc' }, { name: 'Ngũ sắc' }, { name: 'Trang' }, { name: 'Trang đỏ' }, { name: 'Trang vàng' },
  { name: 'Dâm bụt', aliases: ['Râm bụt'] }, { name: 'Cẩm tú mai' }, { name: 'Lài', aliases: ['Nhài'] }, { name: 'Nguyệt quế' }, { name: 'Hoa hồng' }, { name: 'Chiều tím' },
  { name: 'Dứa màu' }, { name: 'Lan chi' }, { name: 'Lá gấm' }, { name: 'Hồng lộc đỏ' }, { name: 'Ngâu tàu' }, { name: 'Tai tượng' }, { name: 'Bỏng nổ' },
  { name: 'Huyết dụ' }, { name: 'Phú quý' }, { name: 'Cỏ đậu' }, { name: 'Lan tóc tiên', aliases: ['Tóc tiên'] }, { name: 'Lưỡi hổ' }, { name: 'Cẩm thị' },
  { name: 'Mười giờ', aliases: ['Hoa mười giờ'] }, { name: 'Cúc mặt trời' }, { name: 'Bướm hồng' }, { name: 'Sò huyết' }, { name: 'Mắt nai' }, { name: 'Hoa ngọc bút' },
  { name: 'Thanh táo' }, { name: 'Tre' }, { name: 'Trúc' }, { name: 'Trúc Nhật' }, { name: 'Trúc bách hợp' }, { name: 'Tre trúc' },
  // Thảm cỏ
  { name: 'Cỏ lá gừng' }, { name: 'Cỏ nhung' }, { name: 'Cỏ Nhật' }, { name: 'Cỏ lông heo' }, { name: 'Cỏ lan chi' }, { name: 'Cỏ Paspalum' }, { name: 'Cỏ Zoysia' },
]

/**
 * Tên khối viết tắt có nhiều cách hiểu: không tự chọn loài, người lập phải chọn đúng loài theo hồ sơ thiết kế.
 * "BAN Tim" (KCN Dốc Đá Trắng): Giám đốc xác nhận 20/12/2026 có thể là Ban tím hoặc Bằng lăng tím.
 */
export const AMBIGUOUS_NAMES: { keys: string[]; candidates: string[] }[] = [{ keys: ['bantim'], candidates: ['Ban tím', 'Bằng lăng tím'] }]

/** Tên khối chung chung (chỉ cho biết là cây, không cho biết loài) */
const GENERIC_PLANT = /^(cay|caycanh|caybongmat|caybui|cbm|cb|cbui|cayxanh|tree|plant|shrub|cy|cx|cayle|caytrongdiem|cayhoa)\d*[a-z]?\d*$/

/** Tên khối, tên lớp rõ ràng không phải cây (kích thước, mũi tên, khung tên, đèn, cột, hố ga...) */
const NOT_PLANT =
  /^(archtick|tick|dim|dimension|boxfilled|dot|arrow|muiten|north|huongbac|cross|snode|kcssnode|cos|caodo|khung|khungten|title|tieude|logo|hoga|den|denduong|denchieusang|cot|cotdien|ranh|matcat|matcatdienhinh|bienbao|ghe|xref|xr|viewport|grid|luoi)\d*[a-z]?\d*$/

export type NameMatch = { name: string; how: 'EXACT' | 'CONTAINS' | 'ABBREV' | 'NHIEU_NGHIA'; candidates: string[] }

type Entry = { name: string; key: string; words: string[] }

/** Danh mục đã chuẩn hóa (gộp tên bổ sung, bỏ trùng) */
export function buildDictionary(extra: string[] = []): Entry[] {
  const seen = new Set<string>()
  const out: Entry[] = []
  const add = (name: string, label: string) => {
    const key = compactName(label)
    if (key.length < 2 || seen.has(key)) return
    seen.add(key)
    out.push({ name, key, words: normalizeName(label).split(' ') })
  }
  for (const p of PLANT_NAMES) {
    add(p.name, p.name)
    for (const a of p.aliases ?? []) add(p.name, a)
  }
  for (const x of extra) if (x.trim()) add(x.trim(), x.trim())
  // Tên dài trước: "Lộc vừng đỏ" được ưu tiên hơn "Lộc vừng"
  return out.sort((a, b) => b.key.length - a.key.length)
}

/** Ghép tên khối theo kiểu viết tắt: mỗi từ lấy nguyên từ hoặc chữ cái đầu, ví dụ "maivp" = mai vạn phúc, "lv" = lộc vừng */
function abbrevMatches(s: string, words: string[]): boolean {
  const go = (pos: number, wi: number, abbreviated: boolean): boolean => {
    if (wi === words.length) return pos === s.length && abbreviated
    const w = words[wi]
    if (s.startsWith(w, pos) && go(pos + w.length, wi + 1, abbreviated)) return true
    return s[pos] === w[0] && go(pos + 1, wi + 1, true)
  }
  return words.length >= 2 && go(0, 0, false)
}

/** Bỏ đuôi số, gạch nối của tên khối: "CHALA_01" -> "chala", "Cay-28" -> "cay" */
function stripSuffix(key: string): string {
  return key.replace(/\d+[a-z]?$/, '').replace(/\d+$/, '')
}

/**
 * So khớp một tên (khối hoặc lớp) với danh mục cây.
 * EXACT: trùng tên sau khi bỏ dấu, dấu cách, đuôi số. CONTAINS: tên khối chứa trọn tên cây (từ 5 chữ cái).
 * ABBREV: viết tắt theo chữ cái đầu. NHIEU_NGHIA: tên viết tắt có nhiều cách hiểu (AMBIGUOUS_NAMES).
 * Ba loại sau luôn phải người lập xác nhận.
 */
export function matchPlantName(raw: string, dict: Entry[]): NameMatch | null {
  const full = compactName(raw)
  if (!full) return null
  const key = stripSuffix(full) || full
  const ambiguous = AMBIGUOUS_NAMES.find((a) => a.keys.includes(key) || a.keys.includes(full))
  if (ambiguous) return { name: ambiguous.candidates[0], how: 'NHIEU_NGHIA', candidates: ambiguous.candidates }
  const exact = dict.find((d) => d.key === key || d.key === full)
  if (exact) return { name: exact.name, how: 'EXACT', candidates: [exact.name] }
  const contains = dict.filter((d) => d.key.length >= 5 && key.includes(d.key))
  if (contains.length) return { name: contains[0].name, how: 'CONTAINS', candidates: [...new Set(contains.map((d) => d.name))].slice(0, 4) }
  if (key.length >= 2 && key.length <= 12) {
    const ab = dict.filter((d) => abbrevMatches(key, d.words))
    if (ab.length) return { name: ab[0].name, how: 'ABBREV', candidates: [...new Set(ab.map((d) => d.name))].slice(0, 4) }
  }
  return null
}

/** Tên cây được nhắc trong một dòng chữ (ghi chú trên bản vẽ): trả về tên dài nhất tìm thấy */
export function plantInText(text: string, dict: Entry[]): string | null {
  const n = ` ${normalizeName(text)} `
  for (const d of dict) {
    if (d.words.join(' ').length < 3) continue
    if (n.includes(` ${d.words.join(' ')} `)) return d.name
  }
  return null
}

export function isGenericPlantName(raw: string): boolean {
  return GENERIC_PLANT.test(compactName(raw))
}

export function isNotPlantName(raw: string): boolean {
  const s = raw.trim()
  if (/^_/.test(s)) return true
  const k = compactName(s)
  return NOT_PLANT.test(k) || /^(xref|xr|xf)/.test(k)
}
