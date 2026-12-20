import { expect, test, type Browser, type Page } from '@playwright/test'
import { DOC_DA_TRANG_LINES } from '../tests/fixtures/doc-da-trang'
import { SAMPLE_COUNTS, sampleDxf } from '../tests/fixtures/cad-dxf'

const PASSWORD = 'Kiem-thu-2026'
const USERS = { gd: 'giamdoc@verdora.local', nv: 'kinhdoanh@verdora.local', kt: 'ketoan@verdora.local' }

async function as(browser: Browser, email: string): Promise<Page> {
  const context = await browser.newContext()
  const page = await context.newPage()
  page.on('dialog', (d) => d.accept())
  await page.goto('/dang-nhap')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Mật khẩu').fill(PASSWORD)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Chào')
  return page
}

const vnd = (n: number) => n.toLocaleString('vi-VN')
const KIND_TO_TABLE = { NC: 'NHAN_CONG', MAY: 'CA_MAY', VL: 'VAT_LIEU' } as const

test('dự toán theo định mức: nhập định mức, bảng giá thử nghiệm, lập, tra tỷ lệ TT 36, duyệt, in, xuất Excel', async ({ browser }) => {
  // Hai công tác của bộ đối chiếu Dốc Đá Trắng (file 11.11), có thành phần "Vật liệu khác %"
  const picked = DOC_DA_TRANG_LINES.filter((l) => ['AB.25123', 'AF.11213'].includes(l.code))
  expect(picked).toHaveLength(2)
  const comps = new Map<string, (typeof picked)[number]['components'][number]>()
  for (const l of picked) for (const c of l.components) comps.set(c.code, c)

  const gd = await as(browser, USERS.gd)

  // 1. Tài nguyên
  await gd.goto('/du-toan/danh-muc?tab=tai-nguyen')
  await gd.getByLabel(/^Mỗi dòng: mã \| tên \| đơn vị/).fill([...comps.values()].map((c) => `${c.code} | ${c.name} | ${c.unit} | ${c.kind}`).join('\n'))
  await gd.getByRole('button', { name: 'Lưu tài nguyên' }).click()
  await expect(gd.getByText(`Đã lưu ${comps.size} tài nguyên`)).toBeVisible()

  // 2. Ba bảng giá thử nghiệm (nhân công, ca máy, vật liệu), Giám đốc duyệt
  for (const kind of ['NC', 'MAY', 'VL'] as const) {
    await gd.goto('/du-toan/danh-muc?tab=bang-gia')
    await gd.getByLabel(/^Tên bảng/).fill(`Thử nghiệm 11.11 - ${kind}`)
    await gd.getByLabel(/^Loại/).selectOption(KIND_TO_TABLE[kind])
    await gd.getByLabel(/^Ngày áp dụng/).fill('2026-11-11')
    await gd.getByLabel('Bảng giá thử nghiệm (chỉ để kiểm tra phần mềm)').check()
    await gd.getByRole('button', { name: 'Lập bảng giá' }).click()
    await expect(gd.getByRole('heading', { level: 1 })).toHaveText(`Thử nghiệm 11.11 - ${kind}`)
    const rows = [...comps.values()].filter((c) => c.kind === kind && c.price !== null)
    await gd.getByLabel(/^Mỗi dòng: mã tài nguyên \| giá/).fill(rows.map((c) => `${c.code} | ${String(c.price).replace('.', ',')}`).join('\n'))
    await gd.getByRole('button', { name: 'Lưu giá' }).click()
    await expect(gd.getByText(`Đã lưu ${rows.length} dòng giá`)).toBeVisible()
    await gd.getByRole('button', { name: 'Duyệt bảng giá' }).click()
    await expect(gd.getByText('Đã duyệt', { exact: true }).first()).toBeVisible()
  }

  // 3. Mã định mức (hao phí theo file đối chiếu), Giám đốc duyệt
  for (const l of picked) {
    await gd.goto('/du-toan/danh-muc?tab=dinh-muc')
    await gd.getByLabel(/^Bộ định mức/).selectOption({ label: 'TT38-2026-PL2 - Định mức dự toán xây dựng công trình (Phụ lục II TT 38/2026/TT-BXD)' })
    await gd.getByLabel(/^Mã hiệu/).fill(l.code)
    await gd.getByLabel(/^Tên công tác/).fill(l.name)
    await gd.getByLabel(/^Đơn vị định mức/).fill(l.unit)
    await gd.getByLabel(/^Hao phí: mỗi dòng/).fill(l.components.map((c) => `${c.code} | ${String(c.qty).replace('.', ',')}`).join('\n'))
    await gd.getByRole('button', { name: 'Lưu định mức' }).click()
    await expect(gd.getByRole('heading', { level: 1 })).toContainText(l.code)
    await gd.getByRole('button', { name: /^Duyệt/ }).click()
    await expect(gd.getByText(/Đã duyệt/).first()).toBeVisible()
  }

  // 4. Lập dự toán, chọn 3 bảng giá
  await gd.goto('/du-toan/moi')
  await gd.getByLabel(/^Tên công trình/).fill('KCN Dốc Đá Trắng - kiểm thử phần mềm')
  await gd.getByLabel(/^Bảng giá nhân công/).selectOption({ index: 1 })
  await gd.getByLabel(/^Bảng giá ca máy/).selectOption({ index: 1 })
  await gd.getByLabel(/^Bảng giá vật liệu/).selectOption({ index: 1 })
  await gd.getByRole('button', { name: 'Lưu và thêm công tác' }).click()
  await expect(gd.getByRole('heading', { level: 1 })).toHaveText(/Dự toán DT-VDR-\d{4}-001/)
  // Lưu xong mở màn hình 1. Dự toán hạng mục (mẫu giao diện Ken duyệt 20/12/2026)
  await expect(gd).toHaveURL(/\/du-toan\/[^/]+\/hang-muc$/)
  const id = gd.url().split('/').at(-2)!
  const url = `/du-toan/${id}`

  const addForm = gd.locator('form').filter({ has: gd.getByRole('button', { name: 'Thêm công tác' }) })
  for (const l of picked) {
    await addForm.getByLabel(/^Mã định mức/).selectOption({ label: `${l.code} - ${l.name} (${l.unit}) · TT38-2026-PL2` })
    await addForm.getByLabel(/^Khối lượng/).fill(String(l.quantity).replace('.', ','))
    await addForm.getByRole('button', { name: 'Thêm công tác' }).click()
    await expect(gd.getByText(`Đã thêm ${l.code}`, { exact: true })).toBeVisible()
    // Đơn giá trên phần mềm khớp số tính độc lập từ file 11.11
    const row = gd.locator('tr').filter({ hasText: l.name }).first()
    for (const v of [l.expectedUnit.vl, l.expectedUnit.nc, l.expectedUnit.m]) await expect(row).toContainText(vnd(v))
    await expect(row).toContainText(vnd(l.expectedAmount.vl + l.expectedAmount.nc + l.expectedAmount.m))
  }
  await expect(gd.getByText(/Dự toán dùng bảng giá thử nghiệm/)).toBeVisible()

  // 5. Trình duyệt khi chưa có tỷ lệ bị chặn; tra tỷ lệ theo TT 36/2026 (Hạ tầng kỹ thuật, quy mô ≤ 40 tỷ: 5,5%)
  await gd.getByRole('link', { name: /Thông tin, phê duyệt/ }).click()
  await gd.getByRole('button', { name: 'Trình Giám đốc duyệt' }).click()
  await expect(gd.getByText('Chưa chọn tỷ lệ chi phí chung, thu nhập chịu thuế tính trước').last()).toBeVisible()
  await gd.getByRole('link', { name: /Tổng hợp kinh phí/ }).click()
  await gd.getByLabel(/^Loại công trình \(Bảng 3.3/).selectOption('Hạ tầng kỹ thuật')
  await gd.getByRole('button', { name: 'Tra theo TT 36/2026' }).click()
  await expect(gd.getByText('Đã tra tỷ lệ theo TT 36/2026')).toBeVisible()
  const direct = picked.reduce((s, l) => s + l.expectedAmount.vl + l.expectedAmount.nc + l.expectedAmount.m, 0)
  await expect(gd.locator('tr').filter({ hasText: 'Chi phí trực tiếp (T)' })).toContainText(vnd(direct))
  await expect(gd.locator('tr').filter({ hasText: 'Chi phí chung (C)' })).toContainText(vnd(Math.round(direct * 0.055)))

  // Tổng quan, giá bán: giá vốn = T, giá khuyến nghị mảng Thi công (mặc định) biên 30%, không thấp hơn sàn LNĐG 15% sau chi phí chung 14%
  await gd.goto(url)
  await expect(gd.getByRole('heading', { name: /Tổng quan dự án/ })).toBeVisible()
  await expect(gd.locator('tr').filter({ hasText: 'Cả công trình' })).toContainText(vnd(direct))
  await gd.goto(`${url}/gia-ban`)
  const rec = Math.max(Math.round(direct / 0.7), Math.round(direct / (1 - 0.29)))
  await expect(gd.locator('tr').filter({ hasText: 'Giá khuyến nghị' })).toContainText(vnd(rec))
  await expect(gd.locator('tr').filter({ hasText: 'Bán bằng dự toán Nhà nước' })).toBeVisible()
  await gd.getByLabel(/^Thử một mức giá/).fill(String(direct))
  await gd.getByRole('button', { name: 'Tính lãi lỗ' }).click()
  await expect(gd.locator('tr').filter({ hasText: 'Giá nhập thử' })).toContainText('Lỗ')
  await gd.goto(`${url}/thuyet-minh`)
  await expect(gd.getByRole('heading', { name: 'THUYẾT MINH DỰ TOÁN', exact: true })).toBeVisible()
  await gd.goto(`${url}/can-cu-gia`)
  await expect(gd.locator('tr').filter({ hasText: 'Chi phí trực tiếp (T)' })).toContainText(vnd(direct))

  await gd.goto(`${url}/thong-tin`)
  await gd.getByRole('button', { name: 'Trình Giám đốc duyệt' }).click()
  await expect(gd.getByText('Chờ duyệt', { exact: true }).first()).toBeVisible()
  await gd.getByRole('button', { name: 'Duyệt dự toán' }).click()
  await expect(gd.getByText('Đã duyệt', { exact: true }).first()).toBeVisible()

  // 6. Bản in và file Excel
  await gd.goto(`/in/du-toan-chi-tiet/${id}`)
  await expect(gd.getByText('BẢNG TỔNG HỢP DỰ TOÁN CHI PHÍ XÂY DỰNG')).toBeVisible()
  await expect(gd.getByText(/DÙNG BẢNG GIÁ THỬ NGHIỆM/)).toBeVisible()
  const xlsx = await gd.request.get(`/du-toan/${id}/xuat`)
  expect(xlsx.status()).toBe(200)
  expect(xlsx.headers()['content-type']).toContain('spreadsheetml')

  // Giai đoạn 2: file Word theo chuẩn trình bày công ty
  const word = await gd.request.get(`/du-toan/${id}/word`)
  expect(word.status()).toBe(200)
  expect(word.headers()['content-type']).toContain('wordprocessingml')
  expect((await word.body()).subarray(0, 2).toString()).toBe('PK')

  // Giai đoạn 2: bù chênh lệch giá vật liệu theo bảng giá mới (một vật liệu tăng 1.000 đồng)
  const vl = [...comps.values()].find((c) => c.kind === 'VL' && c.price !== null && c.unit.trim() !== '%')!
  await gd.goto('/du-toan/danh-muc?tab=bang-gia')
  await gd.getByLabel(/^Tên bảng/).fill('Thử nghiệm bù giá - VL')
  await gd.getByLabel(/^Loại/).selectOption('VAT_LIEU')
  await gd.getByLabel(/^Ngày áp dụng/).fill('2026-12-01')
  await gd.getByLabel('Bảng giá thử nghiệm (chỉ để kiểm tra phần mềm)').check()
  await gd.getByRole('button', { name: 'Lập bảng giá' }).click()
  await expect(gd.getByRole('heading', { level: 1 })).toHaveText('Thử nghiệm bù giá - VL')
  await gd.getByLabel(/^Mỗi dòng: mã tài nguyên \| giá/).fill(`${vl.code} | ${String(vl.price! + 1000).replace('.', ',')}`)
  await gd.getByRole('button', { name: 'Lưu giá' }).click()
  await expect(gd.getByText('Đã lưu 1 dòng giá')).toBeVisible()
  await gd.getByRole('button', { name: 'Duyệt bảng giá' }).click()
  await expect(gd.getByText('Đã duyệt', { exact: true }).first()).toBeVisible()
  await gd.goto(`/du-toan/${id}/bu-gia`)
  const opt = await gd.locator('select[name="bang"] option', { hasText: 'Thử nghiệm bù giá - VL' }).getAttribute('value')
  await gd.locator('select[name="bang"]').selectOption(opt!)
  await gd.getByRole('button', { name: 'Tính bù giá' }).click()
  const r4 = (n: number) => Math.round(n * 1e4) / 1e4
  const vlQty = r4(picked.reduce((s, l) => s + r4(l.quantity) * (l.components.find((c) => c.code === vl.code)?.qty ?? 0), 0))
  await expect(gd.getByRole('row', { name: /Chênh lệch bù/ })).toContainText(vnd(Math.round(vlQty * 1000)))
  const adj = await gd.request.get(gd.url().replace('/bu-gia?', '/bu-gia/xuat?'))
  expect(adj.status()).toBe(200)

  // 7. Đã duyệt: tạo phiên bản mới để sửa
  await gd.goto(`${url}/thong-tin`)
  await gd.getByRole('button', { name: 'Tạo phiên bản mới để sửa' }).click()
  await expect(gd.getByRole('heading', { level: 1 })).toHaveText(/\(lần 2\)/)
  const url2 = gd.url().replace(/\/$/, '')
  await gd.goto(`${url2}/hang-muc`)

  // Giai đoạn 2: nhập khối lượng từ Excel. Một dòng lỗi thì không nhập dòng nào; tệp mẫu chưa có dòng số liệu
  const importForm = gd.locator('form').filter({ has: gd.getByRole('button', { name: 'Nhập khối lượng' }) })
  const header = 'Hạng mục\tMã hiệu\tNội dung\tĐơn vị\tKhối lượng'
  await importForm.getByLabel(/^Hoặc dán bảng/).fill(`${header}\nTuyến N1\t${picked[0].code}\t${picked[0].name}\t${picked[0].unit}\t1,5\n\tZZ.999\tKhông có\tm3\t2`)
  await importForm.getByRole('button', { name: 'Nhập khối lượng' }).click()
  await expect(importForm.getByText(/ZZ\.999\): chưa có mã định mức hoặc hạng mục báo giá đã duyệt/)).toBeVisible()
  await expect(gd.getByText(/công tác \(2\)/)).toBeVisible()
  await importForm.getByLabel(/^Hoặc dán bảng/).fill(`${header}\nTuyến N1\t${picked[0].code}\t${picked[0].name}\t${picked[0].unit}\t1,5\n\t${picked[1].code}\t${picked[1].name}\t${picked[1].unit}\t2`)
  await importForm.getByRole('button', { name: 'Nhập khối lượng' }).click()
  await expect(importForm.getByText('Đã nhập 2 dòng.')).toBeVisible()
  await expect(gd.getByText(/công tác \(4\)/)).toBeVisible()
  const template = await gd.request.get('/du-toan/mau-nhap-khoi-luong')
  expect(template.status()).toBe(200)
  await importForm.getByLabel(/^Hoặc dán bảng/).fill('')
  await importForm.getByLabel(/^Tệp Excel/).setInputFiles({ name: 'mau.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: await template.body() })
  await importForm.getByRole('button', { name: 'Nhập khối lượng' }).click()
  await expect(importForm.getByText(/Không có dòng nào có mã hiệu và khối lượng/)).toBeVisible()

  // Hạng mục: thêm hạng mục, mẫu cấu kiện báo thiếu mã định mức thì không thêm dòng nào
  const itemForm = gd.locator('form').filter({ has: gd.getByRole('button', { name: 'Thêm hạng mục' }) })
  await itemForm.getByLabel(/^Tên hạng mục/).fill('Tuyến N1')
  await itemForm.getByRole('button', { name: 'Thêm hạng mục' }).click()
  await expect(gd.getByText('Đã thêm hạng mục Tuyến N1')).toBeVisible()
  await expect(gd.getByRole('link', { name: /Tuyến N1 \(0\)/ })).toBeVisible()
  await gd.goto(`${url2}/mau-cau-kien?mau=HO_CAY_BONG_MAT&n=24`)
  await expect(gd.locator('tr').filter({ hasText: 'Đào hố trồng cây bóng mát' })).toContainText('0,0966')
  await expect(gd.getByText(/Chưa có mã định mức đã duyệt: AB\.41433/).first()).toBeVisible()
  await gd.getByRole('button', { name: 'Sinh công tác theo mẫu' }).click()
  await expect(gd.getByText(/Chưa có mã định mức đã duyệt: AB\.41433.*Chưa nhập dòng nào/)).toBeVisible()

  // Cước vận chuyển: khung nhập tay (Ken chốt 19/12/2026). Thiếu nguồn đơn giá cước thì không thêm
  await gd.goto(`${url2}/van-chuyen`)
  const vcForm = gd.locator('form').filter({ has: gd.getByRole('button', { name: 'Thêm dòng cước' }) })
  const fillVc = async () => {
    await vcForm.getByLabel(/^Tên vật liệu vận chuyển/).fill('đá 1x2')
    await vcForm.getByLabel(/^Đơn vị tính cước/).fill('m3')
    await vcForm.getByLabel(/^Khối lượng vận chuyển/).fill('12,4')
    await vcForm.getByLabel(/^Loại xe/).fill('ô tô tự đổ 10 tấn')
    await vcForm.getByLabel(/^Đơn giá cước/).fill('47.591')
  }
  await fillVc()
  await vcForm.getByRole('button', { name: 'Thêm dòng cước' }).click()
  await expect(vcForm.getByText(/Ghi nguồn đơn giá cước/)).toBeVisible()
  await fillVc()
  await vcForm.getByLabel(/^Nguồn đơn giá cước/).fill('Kiểm thử phần mềm')
  await vcForm.getByRole('button', { name: 'Thêm dòng cước' }).click()
  await expect(gd.getByText('Đã thêm cước vận chuyển đá 1x2')).toBeVisible()
  const vcRow = gd.locator('tr').filter({ hasText: 'Vận chuyển đá 1x2 bằng ô tô tự đổ 10 tấn' }).first()
  await expect(vcRow).toContainText(vnd(47591))
  await expect(vcRow).toContainText(vnd(Math.round(12.4 * 47591)))
  await gd.goto(`${url2}/tong-hop`)
  await expect(gd.locator('tr').filter({ hasText: 'Chi phí vật liệu (VL)' })).toContainText(`gồm cước vận chuyển ${vnd(Math.round(12.4 * 47591))}`)
  await gd.goto(`${url2}/van-chuyen`)
  // Theo ca xe, khối lượng lấy từ bảng tổng hợp vật liệu x hệ số đổi
  await vcForm.getByLabel(/^Vật liệu trong bảng tổng hợp/).selectOption(vl.code)
  await vcForm.getByLabel(/^Hệ số đổi đơn vị/).fill('1,5')
  await vcForm.getByLabel(/^Loại xe/).fill('ô tô 10 tấn')
  await vcForm.getByLabel(/^Cách tính cước/).selectOption('THEO_CA_XE')
  await vcForm.getByLabel(/^Giá ca xe/).fill('2.821.228')
  await vcForm.getByLabel(/^Tải trọng mỗi chuyến/).fill('10')
  await vcForm.getByLabel(/^Số chuyến mỗi ca/).fill('2')
  await vcForm.getByLabel(/^Nguồn đơn giá cước/).fill('Kiểm thử phần mềm')
  await vcForm.getByRole('button', { name: 'Thêm dòng cước' }).click()
  await expect(gd.getByText(`Đã thêm cước vận chuyển ${vl.name}`)).toBeVisible()
  const vcRow2 = gd.locator('tr').filter({ hasText: `Vận chuyển ${vl.name} bằng ô tô 10 tấn` }).first()
  await expect(vcRow2).toContainText(vnd(141061))
  await expect(vcRow2).toContainText(`${vl.code}:`)
  await expect(gd.getByText('Dòng cước vận chuyển (2)')).toBeVisible()
  // Sửa đơn giá cước của dòng đầu
  await vcRow.getByText(/Hao phí, đơn giá/).click()
  const vcEdit = vcRow.locator('form').filter({ has: gd.getByRole('button', { name: 'Lưu dòng cước' }) })
  await vcEdit.getByLabel(/^Đơn giá cước/).fill('50000')
  await vcEdit.getByRole('button', { name: 'Lưu dòng cước' }).click()
  await expect(gd.getByText('Đã lưu dòng cước vận chuyển')).toBeVisible()
  await expect(gd.locator('tr').filter({ hasText: 'Vận chuyển đá 1x2 bằng ô tô tự đổ 10 tấn' }).first()).toContainText(vnd(620000))
  for (const path of ['xuat', 'word']) expect((await gd.request.get(`${url2}/${path}`)).status()).toBe(200)
  await gd.goto(`${url2}/hang-muc?hm=tat-ca`)
  await expect(gd.getByText(/công tác \(6\)/)).toBeVisible()

  // 1C. Đọc bản vẽ CAD 2D: tải DXF, tự tách khu vực, tự đọc bảng ký hiệu; chưa chọn giá thì không đưa vào dự toán
  await gd.goto(`${url2}/doc-ban-ve`)
  await expect(gd.getByText('Chưa có bản vẽ nào được đọc cho dự toán này.')).toBeVisible()
  const cadFile = gd.getByLabel('File bản vẽ')
  await cadFile.setInputFiles({ name: 'ghi-chu.txt', mimeType: 'text/plain', buffer: Buffer.from('khong phai ban ve') })
  await gd.getByRole('button', { name: 'Tải lên và đọc' }).click()
  await expect(gd.getByText('Chỉ nhận file .dwg hoặc .dxf (bản vẽ 2D)')).toBeVisible()
  await cadFile.setInputFiles({ name: 'mat-bang-mau.dxf', mimeType: 'application/dxf', buffer: Buffer.from(sampleDxf(), 'latin1') })
  await gd.getByRole('button', { name: 'Tải lên và đọc' }).click()
  await expect(gd.getByText('Bản vẽ: mat-bang-mau.dxf')).toBeVisible()
  await expect(gd.getByText(/MẶT BẰNG TRỒNG CÂY/)).toBeVisible()
  await expect(gd.getByText('Hình chi tiết', { exact: true })).toBeVisible()
  const xoaiRow = gd.getByRole('row').filter({ hasText: 'Xoài - cây bóng mát' }).filter({ hasText: 'Bảng ký hiệu' }).first()
  await expect(xoaiRow).toContainText(String(SAMPLE_COUNTS.xoaiMain))
  await expect(gd.getByRole('row').filter({ hasText: 'NHOM > XOAI' })).toContainText(String(SAMPLE_COUNTS.nhomPlaced * 2))
  await expect(gd.getByText('Đã xác nhận hết')).toBeVisible()
  await gd.getByRole('button', { name: 'Đưa vào dự toán' }).click()
  await expect(gd.getByText(/ký hiệu là cây nhưng chưa chọn hạng mục báo giá/)).toBeVisible()
  // Chọn thêm hình chi tiết: số xoài cộng thêm
  await gd.getByRole('checkbox', { name: /CHI TIẾT 1/ }).check()
  await gd.getByRole('button', { name: 'Lưu khu vực đếm' }).click()
  await expect(gd.getByText('Đã lưu khu vực đếm')).toBeVisible()
  await expect(xoaiRow).toContainText(String(SAMPLE_COUNTS.xoaiMain + SAMPLE_COUNTS.xoaiDetail))
  // Đổi một ký hiệu sang "Chưa xác nhận" thì bị chặn khi đưa vào dự toán
  await gd.getByRole('row').filter({ hasText: 'Lát hoa' }).getByLabel('Loại ký hiệu').selectOption('')
  await gd.getByRole('button', { name: 'Lưu xác nhận' }).click()
  await expect(gd.getByText('Đã lưu 1 ký hiệu')).toBeVisible()
  await expect(gd.getByText('1 ký hiệu chưa xác nhận')).toBeVisible()
  await gd.getByRole('button', { name: 'Đưa vào dự toán' }).click()
  await expect(gd.getByText(/Còn 1 ký hiệu chưa xác nhận trong khu vực đã chọn \(LH\)/)).toBeVisible()
  await expect(gd.getByText('Chưa có khóa')).toBeVisible()
  await gd.getByRole('button', { name: 'Xóa kết quả đọc' }).click()
  await expect(gd.getByText('Chưa có bản vẽ nào được đọc cho dự toán này.')).toBeVisible()
  await gd.goto(`${url2}/hang-muc?hm=tat-ca`)
  await expect(gd.getByText(/công tác \(6\)/)).toBeVisible()

  // 8. Nhân viên kinh doanh chỉ thấy dự toán mình lập, không nhập được định mức
  const nv = await as(browser, USERS.nv)
  await nv.goto('/du-toan')
  await expect(nv.getByText('0 dự toán')).toBeVisible()
  const res = await nv.goto(url)
  expect(res?.status()).toBe(404)
  await nv.goto('/du-toan/danh-muc?tab=dinh-muc')
  await expect(nv.getByRole('button', { name: 'Lưu định mức' })).toHaveCount(0)

  // Kế toán xem được dự toán, không sửa
  const kt = await as(browser, USERS.kt)
  await kt.goto(url)
  await expect(kt.getByText(/Đã có phiên bản mới/)).toBeVisible()
  await expect(kt.getByRole('link', { name: /\(lần 2\)/ })).toBeVisible()
  await expect(kt.getByRole('button', { name: 'Thêm công tác' })).toHaveCount(0)
  await expect(kt.getByRole('button', { name: 'Xóa dự toán' })).toHaveCount(0)
  await expect(kt.getByRole('button', { name: 'Lưu trữ' })).toHaveCount(0)

  // 9. Xóa phiên bản nháp, lưu trữ dự toán đã hoàn thành, mở lại, nút Đóng về danh sách
  await gd.goto(`${url}/thong-tin`)
  await expect(gd.getByRole('button', { name: 'Xóa dự toán' })).toHaveCount(0)
  await gd.goto(`${url2}/thong-tin`)
  await expect(gd.getByRole('button', { name: 'Lưu trữ' })).toHaveCount(0)
  await gd.getByRole('button', { name: 'Xóa dự toán' }).click()
  await expect(gd.getByRole('heading', { level: 1 })).not.toHaveText(/\(lần 2\)/)
  await expect(gd).toHaveURL(new RegExp(`${url}/?$`))
  expect((await gd.request.get(url2)).status()).toBe(404)
  await gd.goto(`${url}/thong-tin`)
  await expect(gd.getByRole('button', { name: 'Tạo phiên bản mới để sửa' })).toBeVisible()
  await gd.getByRole('button', { name: 'Lưu trữ' }).click()
  await expect(gd.getByText(/Dự toán đã lưu trữ lúc/)).toBeVisible()
  await expect(gd.getByRole('button', { name: 'Tạo phiên bản mới để sửa' })).toHaveCount(0)
  const myRow = (p: typeof gd) => p.getByRole('row').filter({ hasText: 'KCN Dốc Đá Trắng - kiểm thử phần mềm' })
  await gd.goto('/du-toan')
  await expect(myRow(gd)).toHaveCount(0)
  await gd.goto('/du-toan?loc=luu-tru')
  await expect(myRow(gd)).toHaveCount(1)
  await expect(myRow(gd)).toContainText('Đã lưu trữ')
  await myRow(gd).getByRole('link', { name: 'Mở', exact: true }).click()
  await gd.getByRole('button', { name: 'Mở lại' }).click()
  await expect(gd.getByText(/Dự toán đã lưu trữ lúc/)).toHaveCount(0)
  await gd.getByRole('link', { name: 'Đóng' }).click()
  await expect(gd).toHaveURL(/\/du-toan$/)
  await expect(myRow(gd)).toHaveCount(1)
  // Lưu trữ, mở lại ngay trên danh sách; dự toán đã duyệt không có nút Xóa
  await expect(myRow(gd).getByRole('button', { name: 'Xóa' })).toHaveCount(0)
  await myRow(gd).getByRole('button', { name: 'Lưu trữ' }).click()
  await expect(myRow(gd)).toHaveCount(0)
  await gd.goto('/du-toan?loc=luu-tru')
  await myRow(gd).getByRole('button', { name: 'Mở lại' }).click()
  await expect(myRow(gd)).toHaveCount(0)
  await gd.goto('/du-toan')
  await expect(myRow(gd)).toHaveCount(1)
  // Kế toán không có nút thao tác trên danh sách
  await kt.goto('/du-toan')
  await expect(myRow(kt).getByRole('button')).toHaveCount(0)
})

test('nạp sẵn danh mục file 11.11, duyệt hàng loạt, lập báo giá gửi khách từng hạng mục, tải Word', async ({ browser }) => {
  const gd = await as(browser, USERS.gd)

  // 1. Nạp danh mục mẫu: AB.25123 đã có từ bài kiểm thử trước nên bỏ qua; chạy lại không nạp thêm
  await gd.goto('/du-toan/danh-muc?tab=dinh-muc')
  await gd.getByRole('button', { name: 'Nạp danh mục mẫu' }).click()
  await expect(gd.getByText(/Đã nạp \d+ tài nguyên, 17 mã định mức, 4 bảng giá \(nháp\)/)).toBeVisible()
  await gd.getByRole('button', { name: 'Nạp danh mục mẫu' }).click()
  await expect(gd.getByText('Danh mục đã nạp từ trước, không có gì mới')).toBeVisible()
  await expect(gd.locator('tr').filter({ hasText: 'AI.11911' })).toContainText('Nháp')

  // 2. Giám đốc duyệt hàng loạt định mức, bảng giá nháp
  await gd.goto('/du-toan/danh-muc?tab=dinh-muc')
  await gd.getByRole('button', { name: 'Duyệt tất cả mã nháp' }).click()
  await expect(gd.getByText(/Đã duyệt \d+ mã định mức/)).toBeVisible()
  await expect(gd.locator('tr').filter({ hasText: 'AI.11911' })).toContainText('Đã duyệt')
  await gd.goto('/du-toan/danh-muc?tab=bang-gia')
  await gd.getByRole('button', { name: 'Duyệt tất cả bảng nháp' }).click()
  await expect(gd.getByText(/Đã duyệt \d+ bảng giá/)).toBeVisible()

  // 3. Dự toán dùng bảng giá nạp sẵn, 2 hạng mục, dán khối lượng (cây theo tên nguyên văn file, mã "BG")
  await gd.goto('/du-toan/moi')
  await gd.getByLabel(/^Tên công trình/).fill('Báo giá gửi khách - kiểm thử')
  for (const [label, name] of [
    [/^Bảng giá nhân công/, 'Giá nhân công theo hồ sơ dự toán KCN Dốc Đá Trắng'],
    [/^Bảng giá ca máy/, 'Giá ca máy theo hồ sơ dự toán KCN Dốc Đá Trắng'],
    [/^Bảng giá vật liệu/, 'Giá vật liệu đến hiện trường KCN Dốc Đá Trắng'],
  ] as const) {
    const select = gd.getByLabel(label)
    const value = await select.locator('option', { hasText: name }).getAttribute('value')
    await select.selectOption(value!)
  }
  await gd.getByRole('button', { name: 'Lưu và thêm công tác' }).click()
  await expect(gd).toHaveURL(/\/du-toan\/[^/]+\/hang-muc$/)
  const id = gd.url().split('/').at(-2)!
  const itemForm = gd.locator('form').filter({ has: gd.getByRole('button', { name: 'Thêm hạng mục' }) })
  for (const name of ['Tuyến N1', 'Tuyến D2']) {
    await itemForm.getByLabel(/^Tên hạng mục/).fill(name)
    await itemForm.getByRole('button', { name: 'Thêm hạng mục' }).click()
    await expect(gd.getByText(`Đã thêm hạng mục ${name}`)).toBeVisible()
  }
  const header = 'Hạng mục\tMã hiệu\tNội dung\tĐơn vị\tKhối lượng'
  for (const [item, rows] of [
    ['Tuyến N1', `Hố trồng\tAB.25123\tĐào hố\t100m3\t0,4027\nCây trồng\tBG\tCây Chà Là ĐK20-25CM,H=3-4M\tcây\t10`],
    ['Tuyến D2', `Hố trồng\tAB.25123\tĐào hố\t100m3\t0,1\nCây trồng\tBG\tcọc chống cây\tcọc\t40`],
  ]) {
    await gd.goto(`/du-toan/${id}/hang-muc`)
    const importForm = gd.locator('form').filter({ has: gd.getByRole('button', { name: 'Nhập khối lượng' }) })
    const sel = importForm.getByLabel(/^Hạng mục/)
    await sel.selectOption(await sel.locator('option', { hasText: item }).getAttribute('value') as string)
    await importForm.getByLabel(/^Hoặc dán bảng/).fill(`${header}\n${rows}`)
    await importForm.getByRole('button', { name: 'Nhập khối lượng' }).click()
    await expect(importForm.getByText('Đã nhập 2 dòng.')).toBeVisible()
  }

  // 4. Báo giá gửi khách: hạng mục Tuyến N1, tổng giá nhập tay 330.000.000 đ chưa VAT, đơn giá làm tròn trăm đồng;
  // đào hố đơn vị 100m3 hiện theo m3 cho khách (0,4027 x 100 = 40,27 m3)
  // Giá vốn N1: đào hố 0,4027 x (1.003.491 + 1.503.682) làm tròn từng phần = 404.106 + 605.533; cây 10 x 26.400.000
  const costN1 = 404_106 + 605_533 + 264_000_000
  await gd.goto(`/du-toan/${id}/bao-gia-gui-khach`)
  await expect(gd.getByRole('heading', { name: /Báo giá gửi khách/ })).toBeVisible()
  await gd.getByRole('link', { name: 'Hạng mục: Tuyến N1' }).click()
  await expect(gd).toHaveURL(/hm=/)
  await gd.getByLabel(/^Mức giá chưa VAT/).selectOption('MANUAL')
  await gd.getByLabel(/^Tổng giá nhập tay/).fill('330.000.000')
  await gd.getByLabel(/^Làm tròn đơn giá/).selectOption('100')
  await gd.getByRole('button', { name: 'Lưu và xem trước' }).click()
  await expect(gd.getByText('Đã lưu thông số báo giá')).toBeVisible()
  const k = 330_000_000 / costN1
  const treeUnit = Math.round((26_400_000 * k) / 100) * 100
  const holeUnit = Math.round(((404_106 + 605_533) / 40.27) * k / 100) * 100
  const subtotal = treeUnit * 10 + Math.round(40.27 * holeUnit)
  const vat = Math.round(subtotal * 0.08)
  await expect(gd.locator('tr').filter({ hasText: 'Cây Chà Là' })).toContainText(vnd(treeUnit))
  await expect(gd.locator('tr').filter({ hasText: 'AB.25123' })).toContainText('40,27')
  await expect(gd.locator('tr').filter({ hasText: 'Cộng (chưa thuế GTGT)' })).toContainText(vnd(subtotal))
  await expect(gd.locator('tr').filter({ hasText: 'Tổng cộng (đã bao gồm thuế GTGT)' })).toContainText(vnd(subtotal + vat))
  await expect(gd.locator('tr').filter({ hasText: 'Làm tròn' })).toContainText(vnd(Math.round((subtotal + vat) / 1000) * 1000))
  await expect(gd.getByText(/Dự toán chưa được Giám đốc duyệt/)).toBeVisible()
  const hm = new URL(gd.url()).searchParams.get('hm')
  const word = await gd.request.get(`/du-toan/${id}/bao-gia-gui-khach/word?hm=${hm}`)
  expect(word.status()).toBe(200)
  expect(word.headers()['content-type']).toContain('wordprocessingml')
  expect((await word.body()).subarray(0, 2).toString()).toBe('PK')

  // Cả công trình: chưa nhập tổng giá tay thì báo; chọn lại giá khuyến nghị: có tiêu đề từng hạng mục; Word tải được
  await gd.getByRole('link', { name: 'Cả công trình' }).click()
  await expect(gd.getByText('Chưa nhập tổng giá chưa VAT cho phạm vi này.')).toBeVisible()
  expect((await gd.request.get(`/du-toan/${id}/bao-gia-gui-khach/word`)).status()).toBe(400)
  await gd.getByLabel(/^Mức giá chưa VAT/).selectOption('RECOMMENDED')
  await gd.getByRole('button', { name: 'Lưu và xem trước' }).click()
  await expect(gd.getByText('Đã lưu thông số báo giá')).toBeVisible()
  await expect(gd.locator('tr').filter({ hasText: 'Tuyến D2' }).first()).toBeVisible()
  await expect(gd.locator('tr').filter({ hasText: 'cọc chống cây' })).toBeVisible()
  const all = await gd.request.get(`/du-toan/${id}/bao-gia-gui-khach/word`)
  expect(all.status()).toBe(200)
})
