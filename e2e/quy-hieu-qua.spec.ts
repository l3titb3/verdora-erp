import { expect, test, type Browser, type Page } from '@playwright/test'

const PASSWORD = 'Kiem-thu-2026'
const USERS = { gd: 'giamdoc@verdora.local', ct: 'chutich@verdora.local', kt: 'ketoan@verdora.local', nv: 'kinhdoanh@verdora.local' }
// Quý không có hợp đồng, bảng lương của các kịch bản khác: chưa có nhân sự cố định, chưa có điểm đóng góp
const Q = '2028-Q2'

async function as(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  page.on('dialog', (d) => d.accept())
  await page.goto('/dang-nhap')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Mật khẩu').fill(PASSWORD)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Chào')
  return page
}

test('Quỹ hiệu quả quý (05.1 Điều 9): Kế toán lập số liệu, Giám đốc đề xuất, HĐTV phê duyệt theo nghị quyết, in bảng chia', async ({ browser }) => {
  // Nhân viên kinh doanh không xem được
  const nv = await as(browser, USERS.nv)
  await nv.goto('/quy-hieu-qua')
  await expect(nv.getByRole('heading', { level: 1 })).toContainText('Chào')

  // Kế toán nhập số liệu quý: LN trước thưởng = 400.000.000 - 300.000.000 - 20.000.000 = 80.000.000; quỹ 15% = 12.000.000
  const kt = await as(browser, USERS.kt)
  await kt.goto(`/quy-hieu-qua?quy=${Q}`)
  await expect(kt.getByRole('heading', { level: 1 })).toHaveText('Quỹ hiệu quả quý')
  await expect(kt.getByText('Quý 2/2028', { exact: true })).toBeVisible()
  await expect(kt.getByText('Chưa có số liệu Quý 1/2028: lợi nhuận lũy kế năm chưa gồm quý này')).toBeVisible()
  await kt.getByLabel('Doanh thu thuần của quý (đồng)').fill('1.000.000.000')
  await kt.getByLabel('Lợi nhuận gộp của quý (đồng)').fill('400.000.000')
  await kt.getByLabel('Chi phí chung thực tế (đồng)').fill('300.000.000')
  await kt.getByLabel('Thưởng đội thi công (đồng)').fill('20.000.000')
  await kt.getByLabel(/^Tỷ lệ nợ quá hạn/).fill('0')
  // Thiếu điều kiện dòng tiền: lưu nhưng không trích quỹ
  await kt.getByLabel(/^Số dư tiền sau khi chi quỹ/).check()
  await kt.getByRole('button', { name: 'Tính quỹ' }).click()
  // Biểu mẫu nạp lại theo số đã lưu (thông báo thành công không giữ lại): chờ kết quả kiểm tra điều kiện
  await expect(kt.getByText('Chưa đủ điều kiện', { exact: true })).toBeVisible()
  await expect(kt.getByText('Không đạt: Dòng tiền thuần từ hoạt động kinh doanh của quý dương')).toBeVisible()
  await kt.getByLabel(/^Dòng tiền thuần từ hoạt động kinh doanh/).check()
  await kt.getByRole('button', { name: 'Tính lại quỹ' }).click()
  await expect(kt.getByText('Đủ điều kiện', { exact: true })).toBeVisible()
  await expect(kt.getByText('Lợi nhuận trước thưởng của quý', { exact: true }).locator('..')).toContainText('80.000.000')
  await expect(kt.getByText('Quỹ hiệu quả quý (15%)', { exact: true }).locator('..')).toContainText('12.000.000')
  await expect(kt.getByText('Chi ngay 70% · giữ lại', { exact: true }).locator('..')).toContainText('8.400.000 · 3.600.000')
  await expect(kt.getByText(/100% quỹ chia cho Ban Giám đốc theo điểm đóng góp/)).toBeVisible()
  // Chưa có điểm đóng góp: phần mềm không tự chia, báo để HĐTV quyết định
  await expect(kt.getByText(/Tầng Ban Giám đốc chưa có điểm đóng góp trong quý: 12\.000\.000 đồng chưa chia được/)).toBeVisible()
  await expect(kt.getByRole('button', { name: 'Đề xuất trình HĐTV' })).toHaveCount(0)

  // Giám đốc đề xuất từ Việc cần làm; không tự phê duyệt
  const gd = await as(browser, USERS.gd)
  await gd.goto('/viec-can-lam')
  await gd.getByRole('link', { name: 'Quỹ hiệu quả Quý 2/2028 chờ Giám đốc đề xuất trình HĐTV' }).click()
  await expect(gd.getByRole('heading', { level: 1 })).toHaveText('Quỹ hiệu quả quý')
  await gd.getByRole('button', { name: 'Đề xuất trình HĐTV' }).click()
  await expect(gd.getByText('Giám đốc đã đề xuất, chờ HĐTV phê duyệt')).toBeVisible()
  await expect(gd.getByRole('button', { name: 'HĐTV phê duyệt' })).toHaveCount(0)
  await expect(gd.getByText('Chờ HĐTV phê duyệt. Giám đốc không tự phê duyệt phần của mình.')).toBeVisible()
  // Đã trình: Kế toán không sửa được số liệu
  await kt.reload()
  await expect(kt.getByRole('button', { name: 'Tính lại quỹ' })).toHaveCount(0)

  // Chủ tịch HĐTV phê duyệt, ghi số nghị quyết
  const ct = await as(browser, USERS.ct)
  await ct.goto('/viec-can-lam')
  await ct.getByRole('link', { name: 'Quỹ hiệu quả Quý 2/2028 chờ HĐTV phê duyệt' }).click()
  await expect(ct.getByRole('heading', { level: 1 })).toHaveText('Quỹ hiệu quả quý')
  await ct.getByLabel(/^Số nghị quyết HĐTV/).fill('05/2028/NQ-HĐTV')
  await ct.getByRole('button', { name: 'HĐTV phê duyệt' }).click()
  await expect(ct.getByText('HĐTV đã phê duyệt', { exact: true })).toBeVisible()
  await expect(ct.getByText(/HĐTV phê duyệt: Nghị quyết số 05\/2028\/NQ-HĐTV/)).toBeVisible()

  // Bản in bảng phân chia có cột ký nhận (05.1 Điều 12)
  await kt.goto(`/in/quy-hieu-qua/${Q}`)
  const printed = await kt.locator('body').innerText()
  expect(printed).toContain('BẢNG PHÂN CHIA QUỸ HIỆU QUẢ QUÝ 2/2028')
  expect(printed).toContain('Theo Nghị quyết HĐTV số 05/2028/NQ-HĐTV')
  expect(printed).toMatch(/Quỹ hiệu quả quý \(15% lợi nhuận trước thưởng\)\s+12\.000\.000/)
  expect(printed).toContain('Ký nhận')
  expect(printed).toContain('05.1')

  // Tham số: Kế toán chỉ xem; Giám đốc sửa, tổng 03 vai trò phải bằng 100%
  await kt.goto('/quy-hieu-qua/tham-so')
  await expect(kt.getByRole('button', { name: 'Lưu tham số' })).toHaveCount(0)
  await gd.goto('/quy-hieu-qua/tham-so')
  await gd.getByLabel(/^Tỷ lệ vai trò Kinh doanh/).fill('50')
  await gd.getByRole('button', { name: 'Lưu tham số' }).click()
  await expect(gd.locator('p[role="alert"]')).toHaveText('Tổng tỷ lệ 03 vai trò phải bằng 100%')
})
