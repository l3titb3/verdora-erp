import { expect, test, type Browser, type Page } from '@playwright/test'

const PASSWORD = 'Kiem-thu-2026'
// Tài khoản mặc định của prisma/seed.ts khi không đặt SEED_EMAIL_* (03 tài khoản + nhân viên kinh doanh mẫu)
const USERS = {
  gd: 'giamdoc@verdora.local',
  ct: 'chutich@verdora.local',
  kt: 'ketoan@verdora.local',
  nv: 'kinhdoanh@verdora.local',
}

async function as(browser: Browser, email: string): Promise<Page> {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto('/dang-nhap')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Mật khẩu').fill(PASSWORD)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Chào')
  return page
}

test('vòng bán hàng: tiếp nhận → báo giá → duyệt → hợp đồng → ký → thu tạm ứng', async ({ browser }) => {
  // 1. Nhân viên kinh doanh tiếp nhận nhu cầu của khách mới
  const nv = await as(browser, USERS.nv)
  await nv.goto('/co-hoi/moi')
  await nv.getByLabel('Tên khách hàng').fill('Khách sạn Kiểm Thử')
  await nv.getByLabel('Điện thoại').fill('0911 222 333')
  await nv.getByLabel('Nhu cầu của khách').fill('Cải tạo sân vườn khách sạn')
  await nv.getByLabel('Mảng kinh doanh').selectOption('THI_CONG')
  await nv.getByLabel('Giá trị dự kiến (đồng)').fill('120.000.000')
  await nv.getByRole('button', { name: 'Lưu cơ hội' }).click()
  await expect(nv.getByRole('heading', { level: 1 })).toHaveText('Cải tạo sân vườn khách sạn')
  const oppUrl = nv.url()

  // 2. Lập phiếu khảo sát BM-KD-01
  await nv.getByLabel('Diện tích, kích thước khu vực').fill('300 m2')
  await nv.getByRole('button', { name: 'Lưu phiếu khảo sát' }).click()
  await expect(nv.getByText('Đã lưu phiếu khảo sát')).toBeVisible()

  // 3. Lập báo giá từ cơ hội
  await nv.getByRole('link', { name: '+ Lập báo giá' }).click()
  await nv.getByLabel('Tên hạng mục').fill('Thi công sân vườn trọn gói')
  await nv.getByLabel('Đơn vị tính').fill('Gói')
  await nv.getByLabel('Số lượng').fill('1')
  await nv.getByLabel('Đơn giá').fill('80000000')
  await nv.getByLabel('Giá vốn').fill('52000000')
  await nv.getByLabel('Nhóm chi phí (Bảng dự toán BM-KD-14)').selectOption('B')
  // Chưa bổ nhiệm PGĐ Kinh doanh: mọi báo giá trình Giám đốc
  await expect(nv.getByText(/Báo giá trình Giám đốc duyệt/)).toBeVisible()
  await nv.getByRole('button', { name: 'Lưu báo giá nháp' }).click()
  await expect(nv.getByRole('heading', { level: 1 })).toContainText('/BG-VDR')
  const quoteUrl = nv.url()
  await nv.getByRole('button', { name: 'Trình duyệt' }).click()
  await expect(nv.getByText('Đang chờ Giám đốc duyệt.')).toBeVisible()

  // 4. Chưa bổ nhiệm PGĐ: Giám đốc duyệt (biên 35%, biên LNĐG 21% đạt sàn 15%)
  const gd = await as(browser, USERS.gd)
  await gd.goto(quoteUrl)
  await gd.getByRole('button', { name: 'Duyệt báo giá' }).click()
  await expect(gd.getByText(/Đã duyệt: Trần Quyết Chiến/)).toBeVisible()

  // 5. Gửi khách, khách đồng ý, lập hợp đồng
  await nv.goto(quoteUrl)
  await nv.getByRole('button', { name: 'Ghi nhận đã gửi khách' }).click()
  await expect(nv.getByText(/Gửi khách lúc/)).toBeVisible()
  await nv.getByRole('button', { name: 'Khách đồng ý' }).click()
  await nv.getByRole('link', { name: 'Lập hợp đồng từ báo giá' }).click()
  await nv.getByRole('button', { name: 'Lưu hợp đồng (soạn thảo)' }).click()
  await expect(nv.getByRole('heading', { level: 1 })).toContainText('/HĐTC/VDR-')
  const contractUrl = nv.url()

  // 6. Khách tổ chức chưa có MST: không được trình ký
  await nv.getByRole('button', { name: 'Trình duyệt' }).click()
  await expect(nv.getByText('chưa có mã số thuế')).toBeVisible()
  await nv.getByRole('link', { name: 'Khách sạn Kiểm Thử' }).first().click()
  // Trang hợp đồng đang soạn cũng có nút "Sửa": chờ sang trang khách hàng rồi mới bấm
  await nv.waitForURL(/\/khach-hang\/[^/]+$/)
  await nv.getByRole('link', { name: 'Sửa' }).click()
  await nv.waitForURL(/\/khach-hang\/[^/]+\/sua$/)
  await nv.getByLabel('Mã số thuế').fill('4201234567')
  await nv.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await nv.goto(contractUrl)
  await nv.getByRole('button', { name: 'Trình duyệt' }).click()
  await expect(nv.getByText('Đang chờ Phòng HCKT rà soát.')).toBeVisible()

  // 7. Kế toán rà soát; Chủ tịch HĐTV không ký hợp đồng dưới 250 triệu
  const kt = await as(browser, USERS.kt)
  await kt.goto(contractUrl)
  await kt.getByRole('button', { name: 'Xác nhận đã rà soát hình thức' }).click()
  await expect(kt.getByText(/Rà soát: Kế toán dịch vụ/)).toBeVisible()
  const ct = await as(browser, USERS.ct)
  await ct.goto(contractUrl)
  await expect(ct.getByRole('button', { name: 'Phê duyệt, ký hợp đồng' })).toHaveCount(0)

  // 8. Giám đốc phê duyệt, ký: cấp mã công trình, tạo khoản tạm ứng 30%
  await gd.goto(contractUrl)
  await gd.getByRole('button', { name: 'Phê duyệt, ký hợp đồng' }).click()
  await expect(gd.getByText('Đã ký, đang thực hiện').first()).toBeVisible()
  await expect(gd.getByText(/Mã công trình CT-\d{4}-001/)).toBeVisible()
  await expect(gd.getByText('Tạm ứng đợt 1')).toBeVisible()

  // 9. Kế toán thu tạm ứng: 86.400.000 x 30% = 25.920.000
  await kt.goto(contractUrl)
  await kt.getByRole('link', { name: 'Tạm ứng đợt 1' }).click()
  await expect(kt.getByText('25.920.000 đ').first()).toBeVisible()
  await kt.getByRole('button', { name: 'Ghi phiếu thu' }).click()
  await expect(kt.getByText('Đã thu đủ')).toBeVisible()

  // 10. Cơ hội chuyển sang Đã ký; Tổng quan ghi nhận tiền thu
  await nv.goto(oppUrl)
  await expect(nv.getByRole('heading', { name: 'Báo giá' })).toBeVisible()
  await expect(nv.getByRole('heading', { name: 'Cập nhật giai đoạn' })).toHaveCount(0)
  await gd.goto('/')
  await expect(gd.getByText('Tiền đã thu tháng này').locator('..')).toContainText('25,92 triệu')

  // 11. Tiến độ công trình QT-KT-01: bước 1, báo cáo tiến độ, nghiệm thu, kiểm tra bảo hành
  await gd.goto(contractUrl)
  await expect(gd.getByText('Đang ở bước 1/10')).toBeVisible()
  await gd.getByText('Cập nhật bước 1', { exact: true }).click()
  await gd.getByLabel('Ngày hoàn thành').first().fill(new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10))
  await gd.getByLabel('Số, tên hồ sơ').first().fill('QĐ giao Chỉ huy công trình số 01')
  await gd.getByRole('button', { name: 'Lưu', exact: true }).first().click()
  await expect(gd.getByText('Đã ghi nhận hoàn thành bước 1')).toBeVisible()
  await expect(gd.getByText('Đang ở bước 2/10')).toBeVisible()
  await gd.getByText('+ Báo cáo tiến độ').click()
  await gd.getByLabel('Phần trăm hoàn thành lũy kế (%)').fill('100')
  await gd.getByLabel('Nội dung công việc').fill('Hoàn thiện trồng cây, vệ sinh mặt bằng')
  await gd.getByRole('button', { name: 'Lưu báo cáo' }).click()
  await expect(gd.getByText('Đã lưu báo cáo tiến độ')).toBeVisible()
  await gd.getByRole('button', { name: 'Ghi nhận nghiệm thu / giao xong' }).click()
  await expect(gd.getByText(/Kiểm tra 15 ngày\/lần/)).toBeVisible()
  await gd.getByText('+ Ghi kết quả kiểm tra bảo hành').click()
  await gd.getByLabel('Số lượng cây kiểm tra').fill('100')
  await gd.getByLabel('Số cây bất thường').fill('6')
  await gd.getByRole('button', { name: 'Lưu kết quả kiểm tra' }).click()
  await expect(gd.getByText('Tỷ lệ cây sống 94% dưới mức 95%').first()).toBeVisible()
  await gd.goto('/cong-trinh')
  await expect(gd.getByText('Tỷ lệ sống dưới 95%')).toBeVisible()
  await expect(gd.getByRole('link', { name: /CT-\d{4}-001/ })).toBeVisible()

  // 12. Dự toán - quyết toán (05.1 Điều 4.3; QT-KT-01 mục 4): dự toán lấy từ giá vốn báo giá (nhóm B nhân công 52.000.000)
  await gd.goto(contractUrl)
  await expect(gd.getByText('Chưa lập dự toán')).toBeVisible()
  await gd.getByText('Lập dự toán', { exact: true }).click()
  await expect(gd.getByLabel('Nhân công trực tiếp (đồng)')).toHaveValue('52000000')
  await gd.getByRole('button', { name: 'Lưu dự toán' }).click()
  await expect(gd.getByText('Đã lưu dự toán. Trình Giám đốc duyệt.')).toBeVisible()
  await gd.getByRole('button', { name: 'Duyệt dự toán' }).click()
  await expect(gd.getByText('Dự toán đã duyệt', { exact: true })).toBeVisible()
  // Nhân viên phụ trách mua ngoài dự toán 3.000.000 đồng: chờ Giám đốc duyệt
  await nv.goto(contractUrl)
  await nv.getByText('+ Ghi chi phí').click()
  await nv.getByLabel('Nội dung chi').fill('Mua thêm đất trồng')
  await nv.getByLabel('Số tiền chưa VAT (đồng)').fill('3.000.000')
  await nv.getByLabel('Khoản chi nằm trong dự toán đã duyệt').uncheck()
  await nv.getByRole('button', { name: 'Lưu khoản chi' }).click()
  await expect(nv.getByText('Đã ghi khoản chi ngoài dự toán trên 2.000.000 đồng. Chờ Giám đốc duyệt.')).toBeVisible()
  await nv.getByLabel('Nội dung chi').fill('Tiền công tổ thi công')
  await nv.getByLabel('Khoản mục').selectOption('NHAN_CONG')
  await nv.getByLabel('Số tiền chưa VAT (đồng)').fill('50000000')
  await nv.getByRole('button', { name: 'Lưu khoản chi' }).click()
  await expect(nv.getByText('Đã ghi chi phí')).toBeVisible()
  await gd.goto(contractUrl)
  await expect(gd.getByText('1 khoản mua ngoài dự toán trên 2.000.000 đồng chờ Giám đốc duyệt.')).toBeVisible()
  await gd.getByRole('button', { name: 'Duyệt', exact: true }).click()
  await expect(gd.getByText('1 khoản mua ngoài dự toán trên 2.000.000 đồng chờ Giám đốc duyệt.')).toHaveCount(0)
  await expect(gd.getByRole('row', { name: /Mua thêm đất trồng/ })).toContainText('Đã duyệt')
  // Chốt quyết toán: tiền đã thu 25.920.000 gồm VAT = 24.000.000 chưa VAT
  await gd.locator('summary', { hasText: 'Chốt quyết toán' }).click()
  gd.once('dialog', (d) => d.accept())
  await gd.getByRole('button', { name: 'Chốt quyết toán' }).click()
  await expect(gd.getByText(/Đã quyết toán \d{2}\/\d{2}\/\d{4}/)).toBeVisible()
  await expect(gd.getByText(/24\.000\.000 · /)).toBeVisible()

  // 13. Bản in theo bộ biểu mẫu BM-KD v5, dữ liệu lấy từ phiếu khảo sát, báo giá, hợp đồng
  const contractId = contractUrl.split('/').pop()
  const printed = async (path: string) => {
    await gd.goto(path)
    return gd.locator('body').innerText()
  }
  const survey = await printed(oppUrl.replace('/co-hoi/', '/in/khao-sat/'))
  expect(survey).toContain('PHIẾU KHẢO SÁT HIỆN TRẠNG')
  expect(survey).toContain('300 m2')
  expect(survey).toContain('BM-KD-01')
  const delivery = await printed(`/in/giao-nhan/${contractId}`)
  expect(delivery).toContain('BIÊN BẢN GIAO NHẬN HÀNG HÓA')
  expect(delivery).toContain('Thi công sân vườn trọn gói')
  expect(delivery).toMatch(/Căn cứ Hợp đồng\/Đơn hàng số: .*\/HĐTC\/VDR-/)
  const extra = await printed(`/in/phat-sinh/${contractId}`)
  expect(extra).toContain('BIÊN BẢN XÁC NHẬN KHỐI LƯỢNG PHÁT SINH')
  expect(extra).toMatch(/mã CT-\d{4}-001/)
  const acceptance = await printed(`/in/nghiem-thu/${contractId}`)
  expect(acceptance).toContain('BIÊN BẢN NGHIỆM THU')
  expect(acceptance).toContain('Thi công sân vườn trọn gói')
  const warranty = await printed(`/in/kiem-tra-bao-hanh/${contractId}`)
  expect(warranty).toContain('BIÊN BẢN KIỂM TRA BẢO HÀNH')
  // Dòng nhóm B (nhân công) không phải cây nên không đưa vào bảng kiểm tra cây
  expect(warranty).not.toContain('Thi công sân vườn trọn gói')
  const liquidation = await printed(`/in/thanh-ly/${contractId}`)
  expect(liquidation).toContain('BIÊN BẢN THANH LÝ HỢP ĐỒNG')
  expect(liquidation).toContain('đã thanh toán: 25.920.000 đồng')
  const estimate = await printed(quoteUrl.replace('/bao-gia/', '/in/du-toan/'))
  expect(estimate).toContain('BẢNG DỰ TOÁN CHI PHÍ')
  expect(estimate).toMatch(/Cộng B\s+80\.000\.000/)
  expect(estimate).toMatch(/TỔNG GIÁ TRỊ DỰ TOÁN\s+86\.400\.000/)
  expect(estimate).toMatch(/Số: \.{5}\/\d{4}\/DT-VDR/)

  // 14. Báo cáo tuần (01.2): hợp đồng ký và tiền thu trong tuần hiện tại; tải Excel
  const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
  await gd.goto(`/bao-cao?loai=tuan&ky=${todayKey}`)
  await expect(gd.getByRole('row', { name: /^Hợp đồng ký, giá trị chưa VAT 1 80\.000\.000$/ })).toBeVisible()
  await expect(gd.getByRole('row', { name: /^Tiền thu \(gồm VAT\) 1 25\.920\.000$/ })).toBeVisible()
  await expect(gd.getByRole('row', { name: /HĐTC\/VDR-.*80\.000\.000 6\.400\.000 86\.400\.000/ })).toBeVisible()
  const [download] = await Promise.all([gd.waitForEvent('download'), gd.getByRole('link', { name: 'Tải Excel' }).click()])
  expect(download.suggestedFilename()).toMatch(/^VERDORA_Bao cao tuan_\d{4}-\d{2}-\d{2}\.xlsx$/)
  const file = await download.createReadStream().then(async (st) => {
    const parts: Buffer[] = []
    for await (const ch of st) parts.push(ch as Buffer)
    return Buffer.concat(parts)
  })
  expect(file.subarray(0, 2).toString()).toBe('PK')
})

test('phân quyền: nhân viên chỉ thấy khách mình phụ trách', async ({ browser }) => {
  const gd = await as(browser, USERS.gd)
  await gd.goto('/khach-hang/moi')
  await gd.getByLabel('Tên khách hàng').fill('Khách riêng của Giám đốc')
  await gd.getByLabel('Người phụ trách').selectOption({ label: 'Trần Quyết Chiến' })
  await gd.getByRole('button', { name: 'Lưu khách hàng' }).click()
  await expect(gd.getByRole('heading', { level: 1 })).toHaveText('Khách riêng của Giám đốc')
  const url = gd.url()

  const nv = await as(browser, USERS.nv)
  await nv.goto(url)
  await expect(nv.getByText('Không tìm thấy trang hoặc bạn không có quyền xem')).toBeVisible()
  await nv.goto('/thiet-lap/nguoi-dung')
  await expect(nv.getByRole('heading', { level: 1 })).toContainText('Chào')
})

test('khách lẻ không được cho nợ', async ({ browser }) => {
  const gd = await as(browser, USERS.gd)
  await gd.goto('/khach-hang/moi')
  await gd.getByLabel('Tên khách hàng').fill('Anh Khách Lẻ')
  await gd.getByLabel('Loại khách hàng').selectOption('CA_NHAN')
  await gd.getByLabel('Hạn mức nợ (đồng)').fill('5000000')
  await gd.getByRole('button', { name: 'Lưu khách hàng' }).click()
  await expect(gd.getByText('Khách lẻ thanh toán 100% khi giao hàng, không cho nợ')).toBeVisible()
})

test('môi giới QC-KD-01: Chủ tịch HĐTV mang công trình về → báo giá tính khoản chi → ký → nhận cọc → chi đợt 1', async ({ browser }) => {
  // 1. Giám đốc tạo khách hàng tổ chức, cơ hội thi công
  const gd = await as(browser, USERS.gd)
  await gd.goto('/khach-hang/moi')
  await gd.getByLabel('Tên khách hàng').fill('Resort Môi Giới')
  await gd.getByLabel('Mã số thuế').fill('4209876543')
  await gd.getByLabel('Tên viết tắt (dùng trong số hợp đồng)').fill('rmg')
  await gd.getByRole('button', { name: 'Lưu khách hàng' }).click()
  await expect(gd.getByRole('heading', { level: 1 })).toHaveText('Resort Môi Giới')
  const customerId = gd.url().split('/').pop()
  await gd.goto(`/co-hoi/moi?khach=${customerId}`)
  await gd.getByLabel('Nhu cầu của khách').fill('Thi công cảnh quan resort')
  await gd.getByLabel('Mảng kinh doanh').selectOption('THI_CONG')
  await gd.getByLabel('Giá trị dự kiến (đồng)').fill('80.000.000')
  await gd.getByRole('button', { name: 'Lưu cơ hội' }).click()
  await expect(gd.getByRole('heading', { level: 1 })).toHaveText('Thi công cảnh quan resort')
  const oppUrl = gd.url()

  // 2. Đăng ký người mang về: Chủ tịch HĐTV; Giám đốc xác nhận
  await gd.getByRole('combobox', { name: /^Người mang về/ }).selectOption({ label: 'Vương Chí Long - Chủ tịch Hội đồng thành viên' })
  await gd.getByLabel(/Xác nhận người mang về không phải/).check()
  await gd.getByRole('button', { name: 'Lập phiếu đăng ký' }).click()
  await expect(gd.getByText('Chờ xác nhận')).toBeVisible()
  await gd.getByRole('button', { name: 'Giám đốc xác nhận phiếu' }).click()
  await expect(gd.getByText('Giám đốc đã xác nhận')).toBeVisible()

  // 3. Báo giá: khoản chi 5% tính vào dự toán; biên sau môi giới 30%, biên LNĐG 30% - 14% = 16% đạt sàn 15%
  await gd.goto(oppUrl)
  await gd.getByRole('link', { name: '+ Lập báo giá' }).click()
  await gd.getByLabel('Tên hạng mục').fill('Thi công cảnh quan trọn gói')
  await gd.getByLabel('Đơn vị tính').fill('Gói')
  await gd.getByLabel('Số lượng').fill('1')
  await gd.getByLabel('Đơn giá').fill('80000000')
  await gd.getByLabel('Giá vốn').fill('52000000')
  await expect(gd.getByText('Chi phí môi giới 5%')).toBeVisible()
  await expect(gd.getByText('4.000.000').first()).toBeVisible()
  await gd.getByRole('button', { name: 'Lưu báo giá nháp' }).click()
  await expect(gd.getByRole('heading', { level: 1 })).toContainText('/BG-VDR')
  const quoteUrl = gd.url()
  await expect(gd.getByText('16%')).toBeVisible()
  await gd.getByRole('button', { name: 'Trình duyệt' }).click()
  await gd.getByRole('button', { name: 'Duyệt báo giá' }).click()
  await expect(gd.getByText(/Đã duyệt: Trần Quyết Chiến/)).toBeVisible()

  // 4. Gửi khách, khách đồng ý, lập và trình hợp đồng; số hợp đồng dùng tên viết tắt của khách
  await gd.goto(quoteUrl)
  await gd.getByRole('button', { name: 'Ghi nhận đã gửi khách' }).click()
  await expect(gd.getByText(/Gửi khách lúc/)).toBeVisible()
  await gd.getByRole('button', { name: 'Khách đồng ý' }).click()
  await gd.getByRole('link', { name: 'Lập hợp đồng từ báo giá' }).click()
  await gd.getByRole('button', { name: 'Lưu hợp đồng (soạn thảo)' }).click()
  await expect(gd.getByRole('heading', { level: 1 })).toContainText('/HĐTC/VDR-RMG')
  const contractUrl = gd.url()
  await expect(gd.getByText('5% x 80.000.000 = 4.000.000 đ')).toBeVisible()
  await gd.getByRole('button', { name: 'Trình duyệt' }).click()
  await expect(gd.getByText('Chờ duyệt').first()).toBeVisible()

  // 5. Kế toán rà soát, Giám đốc ký; kế toán thu tạm ứng 30% = 25.920.000
  const kt = await as(browser, USERS.kt)
  await kt.goto(contractUrl)
  await kt.getByRole('button', { name: 'Xác nhận đã rà soát hình thức' }).click()
  await expect(kt.getByText(/Rà soát: Kế toán dịch vụ/)).toBeVisible()
  await gd.goto(contractUrl)
  await gd.getByRole('button', { name: 'Phê duyệt, ký hợp đồng' }).click()
  await expect(gd.getByText('Đã ký, đang thực hiện').first()).toBeVisible()
  await kt.goto(contractUrl)
  await kt.getByRole('link', { name: 'Tạm ứng đợt 1' }).click()
  await kt.getByRole('button', { name: 'Ghi phiếu thu' }).click()
  await expect(kt.getByText('Đã thu đủ')).toBeVisible()

  // 6. Đợt 1: 40% x 4.000.000 = 1.600.000 (không vượt 20% tiền cọc)
  await kt.goto(contractUrl)
  await kt.getByText('+ Lập đề nghị chi (còn được đề nghị 1.600.000 đ)').click()
  await kt.getByRole('button', { name: 'Lập đề nghị chi' }).click()
  await expect(kt.getByText('Đề nghị chi', { exact: true })).toBeVisible()

  // 7. Người hưởng (Chủ tịch HĐTV) không tự duyệt; khoản của Chủ tịch do Giám đốc duyệt (QC-KD-01 Điều 8.1)
  const ct = await as(browser, USERS.ct)
  await ct.goto(contractUrl)
  await expect(ct.getByRole('button', { name: 'Duyệt chi' })).toHaveCount(0)
  await gd.goto(contractUrl)
  await gd.getByRole('button', { name: 'Duyệt chi' }).click()
  await expect(gd.getByText('Đã duyệt, chờ chuyển khoản')).toBeVisible()

  // 8. Kế toán ghi chuyển khoản; bảng tổng hợp quý ghi nhận
  await kt.goto(contractUrl)
  await kt.getByText('Ghi chuyển khoản').click()
  await kt.getByLabel('Số chứng từ ngân hàng').fill('UNC-001')
  await kt.getByRole('button', { name: 'Đã chuyển khoản' }).click()
  await expect(kt.getByText('Đã chuyển khoản', { exact: true })).toBeVisible()
  await gd.goto('/moi-gioi')
  await expect(gd.getByText('UNC-001')).toBeVisible()

  // 9. Báo giá, hợp đồng Giám đốc tự lập, tự duyệt có trong danh sách Chủ tịch HĐTV xem hằng tháng
  await ct.goto('/kiem-soat-tu-duyet')
  await expect(ct.getByRole('heading', { name: /Báo giá tự lập, tự duyệt \(1\)/ })).toBeVisible()
  await expect(ct.getByRole('heading', { name: /Hợp đồng tự lập, tự duyệt \(1\)/ })).toBeVisible()
  await expect(ct.getByText(/\/HĐTC\/VDR-RMG/)).toBeVisible()
})

test('khách hàng là người có liên quan: HĐTV thông qua bằng nghị quyết trước khi ký', async ({ browser }) => {
  const gd = await as(browser, USERS.gd)
  await gd.goto('/khach-hang/moi')
  await gd.getByLabel('Tên khách hàng').fill('Công ty Người Có Liên Quan')
  await gd.getByLabel('Mã số thuế').fill('4201112223')
  await gd.getByLabel('Là thành viên, Giám đốc hoặc người có liên quan của họ').check()
  await gd.getByPlaceholder(/Ghi rõ quan hệ/).fill('Doanh nghiệp do người thân của thành viên làm chủ')
  await gd.getByRole('button', { name: 'Lưu khách hàng' }).click()
  await expect(gd.getByRole('heading', { level: 1 })).toHaveText('Công ty Người Có Liên Quan')
  const customerId = gd.url().split('/').pop()

  // Hợp đồng vệ sinh môi trường 20 triệu (dưới hạn mức của Giám đốc) vẫn phải qua HĐTV
  await gd.goto(`/hop-dong/moi?khach=${customerId}`)
  await gd.getByLabel('Loại hợp đồng').selectOption('VSMT')
  await gd.getByLabel('Mảng kinh doanh').selectOption('VSMT')
  await gd.getByLabel('Tên, nội dung hợp đồng').fill('Vệ sinh khuôn viên 12 tháng')
  await gd.getByLabel('Giá trị chưa VAT (đồng)').fill('20.000.000')
  await gd.getByLabel('Ngày bắt đầu').fill('2027-01-01')
  await gd.getByLabel('Ngày kết thúc').fill('2027-12-31')
  await gd.getByRole('button', { name: 'Lưu hợp đồng (soạn thảo)' }).click()
  await expect(gd.getByRole('heading', { level: 1 })).toContainText('/HĐMT/VDR-')
  await expect(gd.getByText(/HĐTV thông qua bằng nghị quyết/).first()).toBeVisible()
  await expect(gd.getByText('Người có liên quan: cần Nghị quyết HĐTV')).toBeVisible()
  const contractUrl = gd.url()
  await gd.getByRole('button', { name: 'Trình duyệt' }).click()

  const kt = await as(browser, USERS.kt)
  await kt.goto(contractUrl)
  await kt.getByRole('button', { name: 'Xác nhận đã rà soát hình thức' }).click()
  await expect(kt.getByText(/Rà soát: Kế toán dịch vụ/)).toBeVisible()

  // Giám đốc không tự ký; đề xuất HĐTV thông qua
  await gd.goto(contractUrl)
  await expect(gd.getByRole('button', { name: 'Phê duyệt, ký hợp đồng' })).toHaveCount(0)
  await gd.getByRole('button', { name: 'Đề xuất HĐTV thông qua' }).click()
  await expect(gd.getByText(/Đề xuất: Trần Quyết Chiến/)).toBeVisible()

  // Chủ tịch HĐTV ghi số nghị quyết; thiếu số nghị quyết thì không ký được
  const ct = await as(browser, USERS.ct)
  await ct.goto(contractUrl)
  await ct.getByRole('button', { name: 'Phê duyệt, ký hợp đồng' }).click()
  await expect(ct.getByText('Nhập số và ngày Nghị quyết HĐTV thông qua hợp đồng')).toBeVisible()
  await ct.getByLabel('Số Nghị quyết HĐTV').fill('02/2027/NQ-HĐTV')
  await ct.getByLabel('Ngày Nghị quyết').fill('2026-12-01')
  await ct.getByRole('button', { name: 'Phê duyệt, ký hợp đồng' }).click()
  await expect(ct.getByText('Đã ký, đang thực hiện').first()).toBeVisible()
  await expect(ct.getByText(/Nghị quyết HĐTV số 02\/2027\/NQ-HĐTV/)).toBeVisible()
})

test('hợp đồng từ 250 triệu: Giám đốc đề xuất, Chủ tịch HĐTV phê duyệt', async ({ browser }) => {
  const gd = await as(browser, USERS.gd)
  await gd.goto('/khach-hang/moi')
  await gd.getByLabel('Tên khách hàng').fill('Khu đô thị Lớn')
  await gd.getByLabel('Mã số thuế').fill('4203334445')
  await gd.getByRole('button', { name: 'Lưu khách hàng' }).click()
  await expect(gd.getByRole('heading', { level: 1 })).toHaveText('Khu đô thị Lớn')
  const customerId = gd.url().split('/').pop()
  await gd.goto(`/hop-dong/moi?khach=${customerId}`)
  await gd.getByLabel('Loại hợp đồng').selectOption('CHAM_SOC')
  await gd.getByLabel('Mảng kinh doanh').selectOption('CHAM_SOC')
  await gd.getByLabel('Tên, nội dung hợp đồng').fill('Chăm sóc cây xanh khu đô thị 12 tháng')
  // 240.000.000 + VAT 8% = 259.200.000: ngưỡng tính trên giá trị gồm thuế
  await gd.getByLabel('Giá trị chưa VAT (đồng)').fill('240.000.000')
  await gd.getByLabel('Ngày bắt đầu').fill('2027-01-01')
  await gd.getByLabel('Ngày kết thúc').fill('2027-12-31')
  await gd.getByRole('button', { name: 'Lưu hợp đồng (soạn thảo)' }).click()
  await expect(gd.getByRole('heading', { level: 1 })).toContainText('/HĐDV/VDR-')
  await expect(gd.getByText('Giám đốc đề xuất; Chủ tịch HĐTV phê duyệt; Giám đốc ký (QT-KD-01 bước 7)').first()).toBeVisible()
})
