# Phần mềm quản trị Công ty TNHH VERDORA

Phần mềm web nội bộ của Công ty TNHH VERDORA (MSDN 4202073368, thương hiệu Mộc Thảo Garden và Farm), chuyển đổi từ phần mềm của Công ty TNHH Lâm Mộc Thảo theo Điều lệ VERDORA và bộ hồ sơ nội bộ VERDORA 2026 (thư mục "HO SO NOI BO VERDORA 2026").

Giai đoạn đầu có 03 người dùng: Giám đốc (người đại diện theo pháp luật), Chủ tịch HĐTV (không thuộc Ban Giám đốc), kế toán dịch vụ thuê ngoài. Chưa bổ nhiệm Phó Giám đốc (NQ 01/2026/NQ-HĐTV Điều 3a): Giám đốc trực tiếp phụ trách Kinh doanh và Kỹ thuật - Thi công. Vai trò PGĐ và nhân viên kinh doanh có sẵn; khi tạo tài khoản PGĐ Kinh doanh, hệ thống tự áp dụng thẩm quyền của PGĐ.

**Giai đoạn 1 (bản này): bán hàng.** Khách hàng, cơ hội bán hàng, khảo sát, báo giá, hợp đồng, công nợ phải thu, việc cần làm, tổng quan.
Giai đoạn 2: hành chính nhân sự, KPI, lương. Giai đoạn 3: kho - vườn ươm, công việc - đào tạo, kế toán quản trị.

## Chức năng giai đoạn 1

| Phân hệ | Nội dung | Căn cứ |
|---|---|---|
| Tổng quan | Tiền đã thu, hợp đồng mới ký, phễu bán hàng, tuổi nợ, tỷ lệ nợ quá hạn trên 30 ngày, chất lượng dữ liệu khách hàng, việc cần xử lý | QT-KD-01, Quy chế tài chính, Quy chế phân bổ LN Điều 9 |
| Khách hàng | Hồ sơ khách lẻ / tổ chức, nguồn khách N1 - N4, khu vực R1 - R4, tên viết tắt, đánh dấu người có liên quan, người liên hệ, hạn mức nợ, lịch sử chăm sóc, chống trùng MST và số điện thoại | QT-KD-01 bước 1, mục 4; Quy chế tài chính Điều 6 |
| Cơ hội bán hàng | Tiếp nhận nhu cầu, phân loại, bảng theo giai đoạn, cảnh báo chậm 15 phút / 02 ngày làm việc, phiếu khảo sát BM-KD-01, phiếu đăng ký người mang về BM-KD-13, lý do không thành | QT-KD-01 bước 1 - 6; QC-KD-01 |
| Báo giá | Lập báo giá theo bảng giá, tính chi phí môi giới, biên LN gộp sau môi giới, biên LNĐG; tự xác định cấp duyệt (Giám đốc; PGĐ KD khi bổ nhiệm); gói thầu vốn nhà nước không áp sàn chung, gửi khách, hẹn gọi lại, bản in BM-KD-02 | QT-KD-01 bước 4 - 6, mục 3; QC-KD-01 Điều 5.3; Quy chế phân bổ LN Điều 5 |
| Hợp đồng | 06 loại theo mẫu 03.1 - 03.4, 03.9, 03.10 (thiết kế HĐTK); số HĐxx/VDR-[tên viết tắt đối tác]; kế toán rà soát; cấp ký: Giám đốc dưới 250 triệu, Chủ tịch HĐTV phê duyệt từ 250 triệu, HĐTV thông qua bằng nghị quyết từ 50% tổng tài sản hoặc khi khách hàng là người có liên quan; mã công trình CT-YYYY-xxx; Phiếu giao vai trò; tạm ứng; nghiệm thu; thanh lý | QT-KD-01 bước 7, 8; Điều lệ Điều 12.2.d; Quy chế tài chính Điều 8; Quy chế phân bổ LN Điều 4; Quy chế văn thư 06.1 |
| Môi giới, phát triển KH | Phiếu BM-KD-13, xác nhận, khoản chi theo hợp đồng, số được hưởng theo tiền thực thu, đề nghị chi, duyệt chi đúng thẩm quyền, chuyển khoản, Biên bản xác nhận, Bảng tổng hợp theo quý | QC-KD-01 (QĐ 11/2026/QĐ-VDR); gói thầu vốn nhà nước không có bên môi giới ngoài |
| Công nợ phải thu | Mỗi hóa đơn / đợt một dòng, phiếu thu, tuổi nợ, biện pháp theo số ngày quá hạn, bản in BM-KD-08 và BM-KD-09 | Quy chế tài chính Điều 6, 7; file 04.3 |
| Việc cần làm | Việc hẹn và việc hệ thống tự tạo: khảo sát, báo giá, gọi lại, hỏi thăm sau 7 và 30 ngày, nhắc nợ | QT-KD-01 bước 3 - 12 |
| Kiểm soát tự duyệt | Danh sách báo giá, hợp đồng do cùng một người lập và duyệt trong tháng, bản in gửi Chủ tịch HĐTV | Quyết định của Giám đốc 13/12/2026 |
| Danh mục, thiết lập | Hàng hóa - dịch vụ, mảng kinh doanh và biên lợi nhuận, nhóm kế hoạch L1 - L6, người dùng, thông tin công ty, tham số quy chế | QT-KD-01 mục 3; Quy chế 05.1 Điều 5; Kế hoạch kinh doanh 2027 |

Chi tiết từng quy tắc và các điểm cần Ban Giám đốc xác nhận: [docs/QUY-TAC-NGHIEP-VU.md](docs/QUY-TAC-NGHIEP-VU.md).
Hướng dẫn sử dụng theo vai trò: [docs/HUONG-DAN-SU-DUNG.md](docs/HUONG-DAN-SU-DUNG.md).
Triển khai lên máy chủ: [docs/TRIEN-KHAI.md](docs/TRIEN-KHAI.md).

## Công nghệ

- Next.js 16 (React 19, TypeScript), giao diện Tailwind CSS 4. Chạy trên trình duyệt máy tính và điện thoại.
- PostgreSQL 16, truy cập qua Prisma 6.
- Kiểm thử: Vitest (quy tắc nghiệp vụ), Playwright (luồng bán hàng end-to-end).

## Chạy trên máy cá nhân

Yêu cầu: Node.js 22, PostgreSQL 16.

```bash
npm install
cp .env.example .env            # sửa DATABASE_URL
npm run db:deploy               # tạo bảng
SEED_PASSWORD='MatKhauTam@2026' npm run db:seed        # thông tin công ty, mảng kinh doanh, 03 tài khoản
SEED_PASSWORD='MatKhauTam@2026' npm run db:seed:demo   # tùy chọn: thêm tài khoản NVKD mẫu và dữ liệu mẫu để làm quen
npm run dev                     # mở http://localhost:3000
```

Tài khoản khởi tạo. Email thật đặt bằng biến môi trường khi chạy `db:seed`, không ghi trong mã nguồn; không đặt thì dùng email mặc định dưới đây (đổi sau tại Thiết lập > Người dùng):

| Vai trò | Biến môi trường | Email mặc định |
|---|---|---|
| Giám đốc - ông Trần Quyết Chiến | `SEED_EMAIL_GIAM_DOC` | giamdoc@verdora.local |
| Chủ tịch HĐTV - ông Vương Chí Long | `SEED_EMAIL_CHU_TICH` | chutich@verdora.local |
| Kế toán dịch vụ (thuê ngoài) | `SEED_EMAIL_KE_TOAN` | ketoan@verdora.local |
| Nhân viên kinh doanh mẫu (chỉ khi chạy dữ liệu mẫu) | | kinhdoanh@verdora.local |

Không đặt `SEED_PASSWORD` thì hệ thống sinh mật khẩu ngẫu nhiên cho từng tài khoản, in ra màn hình một lần và buộc đổi ở lần đăng nhập đầu.

## Lệnh thường dùng

| Lệnh | Việc |
|---|---|
| `npm run dev` | Chạy bản phát triển |
| `npm run typecheck` | Kiểm tra kiểu TypeScript |
| `npm test` | Kiểm thử quy tắc nghiệp vụ (phê duyệt, biên LN, chi phí môi giới, tuổi nợ, đánh số, đọc số bằng chữ) |
| `npm run build && npm run test:e2e` | Kiểm thử end-to-end; mỗi lần chạy tạo một cơ sở dữ liệu kiểm thử mới rồi xóa khi xong |
| `npm run db:migrate` | Tạo migration khi đổi `prisma/schema.prisma` (chỉ trên máy phát triển) |

## Cấu trúc mã nguồn

```
prisma/schema.prisma        Cấu trúc dữ liệu
prisma/seed.ts              Dữ liệu khởi tạo và dữ liệu mẫu
src/lib/rules/              Quy tắc nghiệp vụ thuần (có kiểm thử): phê duyệt, giá, môi giới, tuổi nợ, ngày làm việc, đánh số
src/lib/permissions.ts      Quyền xem, quyền thao tác theo vai trò
src/app/(app)/...           Các màn hình; mỗi phân hệ có actions.ts xử lý ghi dữ liệu
src/app/(print)/in/...      Bản in theo chuẩn trình bày VERDORA (logo, lề NĐ 30/2020): BM-KD-02, 08, 09, 13; Biên bản xác nhận kết quả môi giới; Bảng tổng hợp chi phí môi giới; Danh sách tự lập, tự duyệt
public/logo-verdora.png     Logo nền trắng (bản Giám đốc chốt 11/12/2026)
tests/                      Kiểm thử quy tắc
e2e/                        Kiểm thử end-to-end
```

Quy ước: tiền VND lưu số nguyên; ngày thuần (hạn thanh toán, ngày hóa đơn) lưu 00:00 UTC; mốc thời gian hiển thị theo giờ Việt Nam. Mỗi quy tắc trong mã có chú thích dẫn chiếu văn bản gốc (ví dụ `QT-KD-01 bước 5`, `QC-KD-01 Điều 6`).
