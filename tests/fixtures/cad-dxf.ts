/**
 * Sinh bản vẽ DXF nhỏ để kiểm thử mục 1C (đọc bản vẽ CAD): bảng ký hiệu chữ TCVN3, mặt bằng chính,
 * khối nhóm chứa cây, ký hiệu kỹ thuật và một hình chi tiết ở xa. Chuỗi trả về là Latin-1 (mỗi ký tự một byte).
 */
type Ins = { block: string; layer?: string; x: number; y: number }
type Txt = { text: string; x: number; y: number; h: number; mtext?: boolean }

const pairs = (...p: (string | number)[]) => {
  const out: string[] = []
  for (let i = 0; i < p.length; i += 2) out.push(String(p[i]), String(p[i + 1]))
  return out
}

const insert = (i: Ins) => pairs(0, 'INSERT', 8, i.layer ?? '0', 2, i.block, 10, i.x, 20, i.y, 30, 0)
const text = (t: Txt) => (t.mtext ? pairs(0, 'MTEXT', 8, '0', 10, t.x, 20, t.y, 30, 0, 40, t.h, 1, t.text) : pairs(0, 'TEXT', 8, '0', 10, t.x, 20, t.y, 30, 0, 40, t.h, 1, t.text))
const circle = () => pairs(0, 'CIRCLE', 8, '0', 10, 0, 20, 0, 30, 0, 40, 1)

export const SAMPLE_COUNTS = { xoaiMain: 30, cb1Main: 20, lhMain: 5, nhomPlaced: 4, xoaiDetail: 12, ticks: 3 }

export function sampleDxf(): string {
  const blocks: string[] = []
  const block = (name: string, body: string[]) => blocks.push(...pairs(0, 'BLOCK', 8, '0', 2, name, 70, 0, 10, 0, 20, 0, 30, 0, 3, name), ...body, ...pairs(0, 'ENDBLK', 8, '0'))
  block('XOAI', circle())
  block('CB1', circle())
  block('LH', circle())
  block('TICK', circle())
  // Khối nhóm không có hình riêng, chứa 2 cây xoài
  block('NHOM', [...insert({ block: 'XOAI', x: 0, y: 0 }), ...insert({ block: 'XOAI', x: 3, y: 0 })])

  const ents: string[] = []
  const c = SAMPLE_COUNTS
  for (let k = 0; k < c.xoaiMain; k++) ents.push(...insert({ block: 'XOAI', layer: 'CAY', x: k * 5, y: 0 }))
  for (let k = 0; k < c.cb1Main; k++) ents.push(...insert({ block: 'CB1', layer: 'CAY', x: k * 5, y: 10 }))
  for (let k = 0; k < c.lhMain; k++) ents.push(...insert({ block: 'LH', layer: 'LAT HOA', x: k * 5, y: 20 }))
  for (let k = 0; k < c.nhomPlaced; k++) ents.push(...insert({ block: 'NHOM', layer: 'CAY', x: 100 + k * 6, y: 30 }))
  for (let k = 0; k < c.ticks; k++) ents.push(...insert({ block: 'TICK', layer: 'DIM', x: k * 5, y: -5 }))
  ents.push(...text({ text: 'M\xc6T B\xbbNG TR\xe5NG C\xa9Y', x: 40, y: 45, h: 6 }))
  // Bảng ký hiệu (chữ TCVN3): "KÝ HIỆU", "Cây bóng mát (xoài)", "Cây bụi (hoa giấy)"
  ents.push(...text({ text: 'K\xfd hi\xd6u:', x: 1000, y: 500, h: 2.5 }))
  ents.push(...insert({ block: 'XOAI', layer: 'CAY', x: 1000, y: 480 }))
  ents.push(...text({ text: 'C\xa9y b\xe3ng m\xb8t (xo\xb5i)', x: 1020, y: 480, h: 2.5 }))
  ents.push(...insert({ block: 'CB1', layer: 'CAY', x: 1000, y: 460 }))
  ents.push(...text({ text: '{\\fArial|b0;C\xa9y b\xf4i (hoa gi\xcay)}', x: 1020, y: 460, h: 2.5, mtext: true }))
  // Hình chi tiết ở xa
  for (let k = 0; k < c.xoaiDetail; k++) ents.push(...insert({ block: 'XOAI', layer: 'CAY', x: 100000 + k * 5, y: 0 }))
  ents.push(...text({ text: 'CHI TI\xd5T 1', x: 100020, y: 15, h: 6 }))

  return [
    ...pairs(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1021'),
    ...pairs(0, 'ENDSEC'),
    ...pairs(0, 'SECTION', 2, 'BLOCKS'),
    ...blocks,
    ...pairs(0, 'ENDSEC'),
    ...pairs(0, 'SECTION', 2, 'ENTITIES'),
    ...ents,
    ...pairs(0, 'ENDSEC', 0, 'EOF'),
  ].join('\r\n')
}
