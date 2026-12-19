import { expect, test, type Browser, type Page } from '@playwright/test'

const PASSWORD = 'Kiem-thu-2026'
const GD = 'giamdoc@verdora.local'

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

test('tính giá nhanh: nhập tay chi phí, giá khuyến nghị nâng lên giá sàn, cảnh báo, lập báo giá nháp', async ({ browser }) => {
  const gd = await as(browser, GD)

  // Khách hàng để lập báo giá
  await gd.goto('/khach-hang/moi')
  await gd.getByLabel('Tên khách hàng').fill('Công ty Kiểm Thử Tính Giá')
  await gd.getByRole('button', { name: 'Lưu khách hàng' }).click()
  await expect(gd.getByRole('heading', { level: 1 })).toContainText('Công ty Kiểm Thử Tính Giá')

  // 1. Thông tin chung: Thi công cảnh quan (biên mục tiêu 25-35%, sàn LNĐG 15%), dự phòng 5%, có bảo hành
  await gd.goto('/tinh-gia/moi')
  await gd.getByLabel(/^Tên công trình, đơn hàng/).fill('Trồng cây sao đen đường nội bộ')
  await gd.getByLabel(/^Mảng kinh doanh/).selectOption('THI_CONG')
  await gd.getByLabel(/^Dự phòng phát sinh/).fill('5')
  await gd.getByLabel(/Có cam kết bảo hành cây/).check()
  await gd.getByRole('button', { name: 'Lưu và nhập chi phí' }).click()
  await expect(gd.getByRole('heading', { level: 1 })).toContainText('TG-VDR-')
  await expect(gd.getByText('Chưa có dòng chi phí nào.')).toBeVisible()

  // 2. Dòng thiếu đơn vị tính: báo lỗi, không lưu, giữ nguyên nội dung đã nhập
  await gd.getByLabel('Tên khoản dòng 1').fill('Cây sao đen')
  await gd.getByLabel('Số lượng dòng 1').fill('100')
  await gd.getByLabel('Đơn giá dòng 1').fill('1.200.000')
  await gd.getByLabel('Hao hụt dòng 1').fill('5')
  await gd.getByRole('button', { name: 'Lưu và tính giá' }).click()
  await expect(gd.getByText(/Dòng 1 \(Cây sao đen\): nhập đơn vị tính.*Chưa lưu dòng nào/)).toBeVisible()
  await expect(gd.getByLabel('Tên khoản dòng 1')).toHaveValue('Cây sao đen')
  await expect(gd.getByText(vnd(126_000_000)).first()).toBeVisible()

  // 3. Đủ 3 dòng: cây (hao hụt 5%), nhân công, vận chuyển
  await gd.getByLabel('Đơn vị tính dòng 1').fill('cây')
  await gd.getByLabel('Loại chi phí dòng 2').selectOption('NHAN_CONG')
  await gd.getByLabel('Tên khoản dòng 2').fill('Nhân công trồng')
  await gd.getByLabel('Đơn vị tính dòng 2').fill('công')
  await gd.getByLabel('Số lượng dòng 2').fill('50')
  await gd.getByLabel('Đơn giá dòng 2').fill('300000')
  await gd.getByLabel('Loại chi phí dòng 3').selectOption('VAN_CHUYEN')
  await gd.getByLabel('Tên khoản dòng 3').fill('Vận chuyển cây')
  await gd.getByLabel('Đơn vị tính dòng 3').fill('chuyến')
  await gd.getByLabel('Số lượng dòng 3').fill('4')
  await gd.getByLabel('Đơn giá dòng 3').fill('2.500.000')
  await gd.getByRole('button', { name: 'Lưu và tính giá' }).click()
  await expect(gd.getByText('Đã lưu 3 dòng, đã tính lại giá')).toBeVisible()

  // Chi phí trực tiếp 151.000.000 + dự phòng 5% 7.550.000 = giá vốn 158.550.000.
  // Biên giữa khoảng 30% cho 226.500.000, thấp hơn sàn LNĐG: 158.550.000 / (1 - (3% + 14% + 15%)) = 233.161.765.
  await expect(gd.getByText(vnd(158_550_000)).first()).toBeVisible()
  await expect(gd.getByText(vnd(233_161_765)).first()).toBeVisible()
  await expect(gd.getByText(vnd(251_814_706)).first()).toBeVisible()
  await expect(gd.getByText(/giá khuyến nghị đã nâng lên bằng giá sàn/)).toBeVisible()
  await expect(gd.getByText(/hợp đồng do Chủ tịch HĐTV phê duyệt/)).toBeVisible()

  // 4. Lập báo giá nháp: tổng tiền hàng đúng bằng giá khuyến nghị
  await gd.getByLabel(/^Khách hàng/).first().selectOption({ label: 'Công ty Kiểm Thử Tính Giá' })
  await gd.getByRole('button', { name: 'Lập báo giá nháp theo giá khuyến nghị' }).click()
  await expect(gd.getByRole('heading', { level: 1 })).toContainText('/BG-VDR')
  await expect(gd.getByText(vnd(233_161_765)).first()).toBeVisible()
  await expect(gd.getByText('Dự phòng phát sinh').first()).toBeVisible()

  // Phiếu đã lập báo giá thì không sửa được
  await gd.goto('/tinh-gia')
  await gd.getByRole('link', { name: /^TG-VDR-/ }).first().click()
  await expect(gd.getByText(/Đã lập báo giá/)).toBeVisible()
  await expect(gd.getByRole('button', { name: 'Lưu và tính giá' })).toHaveCount(0)
})
