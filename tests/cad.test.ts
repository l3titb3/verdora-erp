import { describe, expect, it } from 'vitest'
import { parseDxf } from '@/lib/cad/dxf'
import { analyzeCad, selectedCount } from '@/lib/rules/cad-analysis'
import { cleanMtext, decodeCadBytes, decodeCadText, decodeLatin1String, fontEncoding, normalizeName } from '@/lib/rules/cad-text'
import { buildDictionary, isNotPlantName, matchPlantName, plantInText } from '@/lib/rules/cad-plants'
import { cadPushPlan, suggestPriceItem } from '@/lib/rules/cad-push'
import { SAMPLE_COUNTS, sampleDxf } from './fixtures/cad-dxf'

describe('Chữ trong bản vẽ (TCVN3, MTEXT)', () => {
  it('giải mã TCVN3 và giữ UTF-8 hợp lệ', () => {
    expect(decodeLatin1String('c\xa9y b\xe3ng m\xb8t')).toBe('cây bóng mát')
    expect(decodeLatin1String('(d\xb5n hoa gi\xcay)')).toBe('(dàn hoa giấy)')
    expect(decodeCadBytes(new TextEncoder().encode('Cây xoài'))).toBe('Cây xoài')
  })
  it('phông Unicode: byte lẻ đọc theo Latin-1 (LibreDWG ghi À Ó Ê Ø thành một byte)', () => {
    // "BẢNG THỐNG KÊ CỐT THÉP 1 MÓNG": Ả, Ố là UTF-8; Ê, É, Ó là byte lẻ
    expect(decodeLatin1String('B\xe1\xba\xa2NG TH\xe1\xbb\x90NG K\xca C\xe1\xbb\x90T TH\xc9P 1 M\xd3NG')).toBe('BẢNG THỐNG KÊ CỐT THÉP 1 MÓNG')
    // Chỉ có byte lẻ: phải dựa vào phông của kiểu chữ
    expect(decodeLatin1String('XO\xc0I', 'UNICODE')).toBe('XOÀI')
    expect(decodeLatin1String('31 C\xe2y', 'UNICODE')).toBe('31 Cây')
    expect(decodeLatin1String('c\xa9y b\xe3ng m\xb8t', 'TCVN3')).toBe('cây bóng mát')
    expect(decodeCadBytes(Uint8Array.from([0x54, 0x68, 0xe9, 0x70]), 'UNICODE')).toBe('Thép')
    expect(decodeCadBytes(Uint8Array.from([0x54, 0x68, 0xe9, 0x70]), 'TCVN3')).toBe('Thộp')
  })
  it('phông theo kiểu chữ và mã đổi phông trong MTEXT', () => {
    expect(fontEncoding('arial.ttf')).toBe('UNICODE')
    expect(fontEncoding('Times New Roman')).toBe('UNICODE')
    expect(fontEncoding('.VnTime')).toBe('TCVN3')
    expect(fontEncoding('vntimeh.shx')).toBe('TCVN3')
    expect(fontEncoding('romans.shx')).toBeNull()
    expect(fontEncoding('VNI-Times')).toBeNull()
    expect(fontEncoding('')).toBeNull()
    // Kiểu chữ TCVN3, giữa chừng đổi sang Arial (Unicode); hết nhóm {} trở lại phông kiểu chữ
    const raw = '{TUY\xd5N N1 - tr\xe5ng b\\fArial|b0|i0|c0|p34;\xc0NG \xc4\x90\xc0I} c\xa9y'
    expect(cleanMtext(decodeCadText(raw, 'TCVN3'))).toBe('TUYẾN N1 - trồng bÀNG ĐÀI cây')
  })
  it('bỏ mã định dạng MTEXT', () => {
    expect(cleanMtext('{\\fArial|b0;CHI TIẾT}\\PDòng 2')).toBe('CHI TIẾT Dòng 2')
    expect(cleanMtext('\\pi42.69327;ĐI TP TUY HÒA')).toBe('ĐI TP TUY HÒA')
    expect(cleanMtext('\\U+0110\\U+1ED3ng')).toBe('Đồng')
  })
  it('chuẩn hóa tên để so khớp', () => {
    expect(normalizeName('Dàn hoa giấy')).toBe('dan hoa giay')
    expect(normalizeName('Đài Loan')).toBe('dai loan')
  })
})

describe('Nhận tên cây từ tên khối, tên lớp, ghi chú', () => {
  const dict = buildDictionary()
  it('trùng tên, viết tắt, chứa tên', () => {
    expect(matchPlantName('XOAI', dict)).toMatchObject({ name: 'Xoài', how: 'EXACT' })
    expect(matchPlantName('DANHOAGIAY', dict)?.how).toBe('EXACT')
    expect(matchPlantName('MHyen', dict)).toMatchObject({ name: 'Muồng hoàng yến', how: 'ABBREV' })
    expect(matchPlantName('LH', dict)?.candidates).toContain('Lát hoa')
  })
  it('tên viết tắt nhiều cách hiểu: nêu đủ loài, không tự chọn', () => {
    expect(matchPlantName('BAN Tim', dict)).toMatchObject({ how: 'NHIEU_NGHIA', candidates: ['Ban tím', 'Bằng lăng tím'] })
    expect(matchPlantName('BANTIM_01', dict)?.how).toBe('NHIEU_NGHIA')
    expect(matchPlantName('Ban tím', dict)?.how).toBe('NHIEU_NGHIA')
    expect(matchPlantName('BANGLANG', dict)).toMatchObject({ name: 'Bằng lăng', how: 'EXACT' })
  })
  it('ký hiệu kỹ thuật không phải cây', () => {
    expect(isNotPlantName('_ArchTick')).toBe(true)
    expect(isNotPlantName('XREF TMB')).toBe(true)
    expect(isNotPlantName('xf nen DaTrang(1-500)')).toBe(true)
    expect(isNotPlantName('XOAI')).toBe(false)
  })
  it('tìm tên cây trong dòng ghi chú', () => {
    expect(plantInText('Trồng cây xoài ĐK 10cm', dict)).toBe('Xoài')
    expect(plantInText('Hàng rào loại 2', dict)).toBeNull()
  })
})

describe('Phân tích bản vẽ mẫu (DXF)', () => {
  const model = parseDxf(sampleDxf())
  const a = analyzeCad(model)
  const sym = (key: string) => a.symbols.find((s) => s.key === key)!
  const main = a.areas.find((x) => x.selected)!
  const selected = new Set([main.key])

  it('đọc khối, ký hiệu, chữ', () => {
    expect(model.version).toBe('AC1021')
    expect(Object.keys(model.blocks)).toEqual(expect.arrayContaining(['XOAI', 'CB1', 'LH', 'TICK', 'NHOM']))
    expect(model.texts.some((t) => t.text === 'Cây bụi (hoa giấy)')).toBe(true)
  })

  it('tách khu vực: mặt bằng chính chọn sẵn, hình chi tiết và bảng ký hiệu không chọn', () => {
    expect(main.kind).toBe('BAN_VE')
    expect(main.title).toContain('MẶT BẰNG TRỒNG CÂY')
    const detail = a.areas.find((x) => x.title.includes('CHI TIẾT 1'))!
    expect(detail.kind).toBe('CHI_TIET')
    expect(detail.selected).toBe(false)
    expect(a.areas.some((x) => x.kind === 'BANG_KY_HIEU' && !x.selected)).toBe(true)
  })

  it('bảng ký hiệu: ghép đúng tên cây, không đếm ký hiệu mẫu', () => {
    const xoai = sym('XOAI')
    expect(xoai.confidence).toBe('CHAC')
    expect(xoai.source).toBe('BANG_KY_HIEU')
    expect(xoai.suggestedName).toBe('Xoài - cây bóng mát')
    expect(xoai.legendCount).toBe(1)
    expect(selectedCount(xoai.areaCounts, selected)).toBe(SAMPLE_COUNTS.xoaiMain)
    expect(sym('CB1').suggestedName).toBe('Hoa giấy - cây bụi')
    expect(selectedCount(sym('CB1').areaCounts, selected)).toBe(SAMPLE_COUNTS.cb1Main)
  })

  it('bung khối nhóm chứa cây, đếm từng cây con', () => {
    const child = sym('NHOM > XOAI')
    expect(child.parent).toBe('NHOM')
    expect(selectedCount(child.areaCounts, selected)).toBe(SAMPLE_COUNTS.nhomPlaced * 2)
    expect(a.symbols.some((s) => s.key === 'NHOM')).toBe(false)
  })

  it('tên khối viết tắt khớp tên lớp thì chắc chắn; ký hiệu kỹ thuật bị loại', () => {
    expect(sym('LH')).toMatchObject({ confidence: 'CHAC', suggestedName: 'Lát hoa' })
    expect(a.symbols.some((s) => s.block === 'TICK')).toBe(false)
    expect(a.stats.ignored).toContainEqual({ block: 'TICK', count: SAMPLE_COUNTS.ticks })
  })
})

describe('Đưa số lượng vào dự toán', () => {
  const base = { plantName: 'Xoài', pushed: false, areaCounts: { KV1: 10, KV2: 4 } }
  it('chặn khi còn ký hiệu chưa xác nhận; cộng ký hiệu cùng giá', () => {
    const plan = cadPushPlan(
      [
        { ...base, id: 'a', label: 'XOAI', decision: 'CAY', priceItemId: 'p1' },
        { ...base, id: 'b', label: 'NHOM > XOAI', decision: 'CAY', priceItemId: 'p1', areaCounts: { KV1: 8 } },
        { ...base, id: 'c', label: 'CV', decision: null, priceItemId: null },
        { ...base, id: 'd', label: 'TICK', decision: 'KHONG_PHAI_CAY', priceItemId: null },
        { ...base, id: 'e', label: 'CHI TIET', decision: null, priceItemId: null, areaCounts: { KV2: 5 } },
      ],
      new Set(['KV1']),
    )
    expect(plan.lines).toEqual([{ priceItemId: 'p1', quantity: 18, symbolIds: ['a', 'b'], labels: ['XOAI: 10', 'NHOM > XOAI: 8'] }])
    expect(plan.undecided.map((s) => s.id)).toEqual(['c'])
  })
  it('cây chưa chọn giá, đã đưa vào trước đó', () => {
    const plan = cadPushPlan(
      [
        { ...base, id: 'a', label: 'A', decision: 'CAY', priceItemId: null },
        { ...base, id: 'b', label: 'B', decision: 'CAY', priceItemId: 'p', pushed: true },
      ],
      new Set(['KV1']),
    )
    expect(plan.missingPrice.map((s) => s.id)).toEqual(['a'])
    expect(plan.alreadyPushed.map((s) => s.id)).toEqual(['b'])
    expect(plan.lines).toEqual([])
  })
  it('gợi ý giá chỉ khi có đúng một hạng mục trùng tên', () => {
    const items = [
      { id: '1', name: 'Cây xoài ĐK 10cm' },
      { id: '2', name: 'Hoa giấy bụi cao 0,8m' },
      { id: '3', name: 'Hoa giấy bụi cao 1,2m' },
    ]
    expect(suggestPriceItem('Xoài - cây bóng mát', items)).toBe('1')
    expect(suggestPriceItem('Hoa giấy - cây bụi', items)).toBeNull()
    expect(suggestPriceItem(null, items)).toBeNull()
  })
})
