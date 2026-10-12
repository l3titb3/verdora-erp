import { expect, test, type Browser, type Page } from '@playwright/test'

const PASSWORD = 'Kiem-thu-2026'
const USERS = {
  gd: 'giamdoc@lammocthao.local',
  pgdkd: 'pgd.kinhdoanh@lammocthao.local',
  ct: 'pgd.kythuat@lammocthao.local',
  kt: 'ketoan@lammocthao.local',
  nv: 'kinhdoanh@lammocthao.local',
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
  await expect(nv.getByText('PGĐ Kinh doanh').first()).toBeVisible()
  await nv.getByRole('button', { name: 'Lưu báo giá nháp' }).click()
  await expect(nv.getByRole('heading', { level: 1 })).toContainText('/BG-LMT')
  const quoteUrl = nv.url()
  await nv.getByRole('button', { name: 'Trình duyệt' }).click()
  await expect(nv.getByText('Đang chờ PGĐ phụ trách Kinh doanh duyệt.')).toBeVisible()

  // 4. PGĐ Kinh doanh duyệt (biên 35% đạt sàn 15%, biên LNĐG 23% đạt sàn 15%, tổng 86,4 triệu dưới 100 triệu)
  const pgd = await as(browser, USERS.pgdkd)
  await pgd.goto(quoteUrl)
  await pgd.getByRole('button', { name: 'Duyệt báo giá' }).click()
  await expect(pgd.getByText(/Đã duyệt: Vương Chí Long/)).toBeVisible()

  // 5. Gửi khách, khách đồng ý, lập hợp đồng
  await nv.goto(quoteUrl)
  await nv.getByRole('button', { name: 'Ghi nhận đã gửi khách' }).click()
  await expect(nv.getByText(/Gửi khách lúc/)).toBeVisible()
  await nv.getByRole('button', { name: 'Khách đồng ý' }).click()
  await nv.getByRole('link', { name: 'Lập hợp đồng từ báo giá' }).click()
  await nv.getByRole('button', { name: 'Lưu hợp đồng (soạn thảo)' }).click()
  await expect(nv.getByRole('heading', { level: 1 })).toContainText('/HĐTC/LMT-')
  const contractUrl = nv.url()

  // 6. Khách tổ chức chưa có MST: không được trình ký
  await nv.getByRole('button', { name: 'Trình duyệt' }).click()
  await expect(nv.getByText('chưa có mã số thuế')).toBeVisible()
  await nv.getByRole('link', { name: 'Khách sạn Kiểm Thử' }).first().click()
  await nv.getByRole('link', { name: 'Sửa' }).click()
  await nv.getByLabel('Mã số thuế').fill('4201234567')
  await nv.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await nv.goto(contractUrl)
  await nv.getByRole('button', { name: 'Trình duyệt' }).click()
  await expect(nv.getByText('Đang chờ Phòng HCKT rà soát.')).toBeVisible()

  // 7. Kế toán rà soát; PGĐ KD không có thẩm quyền ký hợp đồng thi công
  const kt = await as(browser, USERS.kt)
  await kt.goto(contractUrl)
  await kt.getByRole('button', { name: 'Xác nhận đã rà soát hình thức' }).click()
  await expect(kt.getByText(/Rà soát: Kế toán dịch vụ/)).toBeVisible()
  await pgd.goto(contractUrl)
  await expect(pgd.getByRole('button', { name: 'Phê duyệt, ký hợp đồng' })).toHaveCount(0)

  // 8. Giám đốc phê duyệt, ký: cấp mã công trình, tạo khoản tạm ứng 30%
  const gd = await as(browser, USERS.gd)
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

test('môi giới QC-KD-01: đăng ký BM-KD-13 → báo giá tính khoản chi → ký → nhận cọc → chi đợt 1', async ({ browser }) => {
  // 1. PGĐ Kinh doanh tạo khách hàng tổ chức, cơ hội thi công
  const pgd = await as(browser, USERS.pgdkd)
  await pgd.goto('/khach-hang/moi')
  await pgd.getByLabel('Tên khách hàng').fill('Resort Môi Giới')
  await pgd.getByLabel('Mã số thuế').fill('4209876543')
  await pgd.getByRole('button', { name: 'Lưu khách hàng' }).click()
  await expect(pgd.getByRole('heading', { level: 1 })).toHaveText('Resort Môi Giới')
  const customerId = pgd.url().split('/').pop()
  await pgd.goto(`/co-hoi/moi?khach=${customerId}`)
  await pgd.getByLabel('Nhu cầu của khách').fill('Thi công cảnh quan resort')
  await pgd.getByLabel('Mảng kinh doanh').selectOption('THI_CONG')
  await pgd.getByLabel('Giá trị dự kiến (đồng)').fill('80.000.000')
  await pgd.getByRole('button', { name: 'Lưu cơ hội' }).click()
  await expect(pgd.getByRole('heading', { level: 1 })).toHaveText('Thi công cảnh quan resort')
  const oppUrl = pgd.url()

  // 2. Đăng ký người mang về: Chủ tịch HĐTV kiêm PGĐ Kỹ thuật mang công trình về
  await pgd.getByRole('combobox', { name: /^Người mang về/ }).selectOption({ label: 'Phạm Quyền - Chủ tịch HĐTV, kiêm PGĐ phụ trách Kỹ thuật - Thi công' })
  await pgd.getByLabel(/Xác nhận người mang về không phải/).check()
  await pgd.getByRole('button', { name: 'Lập phiếu đăng ký' }).click()
  await expect(pgd.getByText('Chờ xác nhận')).toBeVisible()

  // 3. Giám đốc xác nhận phiếu
  const gd = await as(browser, USERS.gd)
  await gd.goto(oppUrl)
  await gd.getByRole('button', { name: 'Giám đốc xác nhận phiếu' }).click()
  await expect(gd.getByText('Giám đốc đã xác nhận')).toBeVisible()

  // 4. Báo giá: khoản chi 5% tính vào dự toán; biên sau môi giới 30%, biên LNĐG 18% đạt sàn
  await pgd.goto(oppUrl)
  await pgd.getByRole('link', { name: '+ Lập báo giá' }).click()
  await pgd.getByLabel('Tên hạng mục').fill('Thi công cảnh quan trọn gói')
  await pgd.getByLabel('Đơn vị tính').fill('Gói')
  await pgd.getByLabel('Số lượng').fill('1')
  await pgd.getByLabel('Đơn giá').fill('80000000')
  await pgd.getByLabel('Giá vốn').fill('52000000')
  await expect(pgd.getByText('Chi phí môi giới 5%')).toBeVisible()
  await expect(pgd.getByText('4.000.000').first()).toBeVisible()
  await pgd.getByRole('button', { name: 'Lưu báo giá nháp' }).click()
  await expect(pgd.getByRole('heading', { level: 1 })).toContainText('/BG-LMT')
  const quoteUrl = pgd.url()
  await expect(pgd.getByText('18%')).toBeVisible()
  await pgd.getByRole('button', { name: 'Trình duyệt' }).click()
  // Biên đạt sàn, dưới 100 triệu: cấp duyệt PGĐ Kinh doanh (Giám đốc duyệt được mọi cấp)
  await expect(pgd.getByRole('button', { name: 'Duyệt báo giá' })).toBeVisible()
  await gd.goto(quoteUrl)
  await gd.getByRole('button', { name: 'Duyệt báo giá' }).click()
  await expect(gd.getByText(/Đã duyệt: Trần Quyết Chiến/)).toBeVisible()

  // 5. Gửi khách, khách đồng ý, lập và trình hợp đồng
  await pgd.goto(quoteUrl)
  await pgd.getByRole('button', { name: 'Ghi nhận đã gửi khách' }).click()
  await expect(pgd.getByText(/Gửi khách lúc/)).toBeVisible()
  await pgd.getByRole('button', { name: 'Khách đồng ý' }).click()
  await pgd.getByRole('link', { name: 'Lập hợp đồng từ báo giá' }).click()
  await pgd.getByRole('button', { name: 'Lưu hợp đồng (soạn thảo)' }).click()
  await expect(pgd.getByRole('heading', { level: 1 })).toContainText('/HĐTC/LMT-')
  const contractUrl = pgd.url()
  await expect(pgd.getByText('5% x 80.000.000 = 4.000.000 đ')).toBeVisible()
  await pgd.getByRole('button', { name: 'Trình duyệt' }).click()
  await expect(pgd.getByText('Đang chờ Phòng HCKT rà soát.')).toBeVisible()

  // 6. Kế toán rà soát, Giám đốc ký; kế toán thu tạm ứng 30% = 25.920.000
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

  // 7. Đợt 1: 40% x 4.000.000 = 1.600.000 (không vượt 20% tiền cọc)
  await kt.goto(contractUrl)
  await kt.getByText('+ Lập đề nghị chi (còn được đề nghị 1.600.000 đ)').click()
  await kt.getByRole('button', { name: 'Lập đề nghị chi' }).click()
  await expect(kt.getByText('Đề nghị chi', { exact: true })).toBeVisible()

  // 8. Người hưởng (Chủ tịch HĐTV) không tự duyệt; khoản của Chủ tịch do Giám đốc duyệt
  const ct = await as(browser, USERS.ct)
  await ct.goto(contractUrl)
  await expect(ct.getByRole('button', { name: 'Duyệt chi' })).toHaveCount(0)
  await gd.goto(contractUrl)
  await gd.getByRole('button', { name: 'Duyệt chi' }).click()
  await expect(gd.getByText('Đã duyệt, chờ chuyển khoản')).toBeVisible()

  // 9. Kế toán ghi chuyển khoản; bảng tổng hợp quý ghi nhận
  await kt.goto(contractUrl)
  await kt.getByText('Ghi chuyển khoản').click()
  await kt.getByLabel('Số chứng từ ngân hàng').fill('UNC-001')
  await kt.getByRole('button', { name: 'Đã chuyển khoản' }).click()
  await expect(kt.getByText('Đã chuyển khoản', { exact: true })).toBeVisible()
  await gd.goto('/moi-gioi')
  await expect(gd.getByText('UNC-001')).toBeVisible()
})

test('hợp đồng vệ sinh môi trường do Giám đốc ký, không thuộc GUQ 02/2026', async ({ browser }) => {
  const pgd = await as(browser, USERS.pgdkd)
  await pgd.goto('/khach-hang/moi')
  await pgd.getByLabel('Tên khách hàng').fill('Ban quản lý Khu dân cư VS')
  await pgd.getByLabel('Mã số thuế').fill('4201112223')
  await pgd.getByRole('button', { name: 'Lưu khách hàng' }).click()
  await expect(pgd.getByRole('heading', { level: 1 })).toHaveText('Ban quản lý Khu dân cư VS')
  const customerId = pgd.url().split('/').pop()
  await pgd.goto(`/hop-dong/moi?khach=${customerId}`)
  await pgd.getByLabel('Loại hợp đồng').selectOption('VSMT')
  await pgd.getByLabel('Mảng kinh doanh').selectOption('VSMT')
  await pgd.getByLabel('Tên, nội dung hợp đồng').fill('Vệ sinh, thu gom rác khu dân cư 12 tháng')
  await pgd.getByLabel('Giá trị chưa VAT (đồng)').fill('100.000.000')
  await pgd.getByLabel('Ngày bắt đầu').fill('2026-11-01')
  await pgd.getByLabel('Ngày kết thúc').fill('2027-10-31')
  await pgd.getByRole('button', { name: 'Lưu hợp đồng (soạn thảo)' }).click()
  await expect(pgd.getByRole('heading', { level: 1 })).toContainText('/HĐMT/LMT-')
  await expect(pgd.getByText('Giám đốc phê duyệt, ký theo Giấy ủy quyền 01/2026/GUQ-LMT')).toBeVisible()
})
