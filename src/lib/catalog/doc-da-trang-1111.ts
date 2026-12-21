/**
 * Danh mục nạp sẵn từ hồ sơ dự toán KCN Dốc Đá Trắng (file "11.11 Copy of Tien luong cay xanh.xls", bộ đối chiếu Ken
 * đồng ý 18/12/2026). Tệp sinh tự động, không sửa tay: số liệu lấy nguyên văn sheet "Công trình" (cột "Dữ liệu đã dùng"
 * cho hao phí, giá; cột báo giá "BG" cho cây xanh).
 *
 * - Hao phí là số đơn vị tư vấn đã dùng, CHƯA đối chiếu phụ lục gốc TT 38/2026/TT-BXD: nạp ở trạng thái nháp, Giám đốc
 *   đối chiếu rồi duyệt.
 * - Giá vật liệu là giá đến hiện trường Dốc Đá Trắng (giá gốc cộng cước trong file), làm tròn đến đồng.
 * - Mã tài nguyên tự đặt khi file nguồn ghi "." hoặc trùng mã: A24.TH100X4, A24.TO20X1,2, A24.TO76X2,5, A24.TO90X2,5,
 *   A24.0900B (bu lông 4.100 đ, khác A24.0900 giá 20.000 đ). Mã cây xanh CX.* tự đặt; tên giữ nguyên văn file.
 */

export type SeedKind = 'VL' | 'NC' | 'MAY'

export const SEED_SOURCE = 'Hồ sơ dự toán KCN Dốc Đá Trắng (file 11.11)'

export const SEED_RESOURCES: { code: string; name: string; unit: string; kind: SeedKind }[] = [
  { code: "N1", name: "Nhân công nhóm 1", unit: "công", kind: "NC" },
  { code: "M101.0105", name: "Máy đào 1,25 m3", unit: "ca", kind: "MAY" },
  { code: "M101.0115", name: "Máy đào 1,25 m3 gắn đầu búa thủy lực / hàm kẹp", unit: "ca", kind: "MAY" },
  { code: "M101.0503", name: "Máy ủi 110 CV", unit: "ca", kind: "MAY" },
  { code: "M106.0205", name: "Ô tô tự đổ 12T", unit: "ca", kind: "MAY" },
  { code: "M106.0204", name: "Ô tô tự đổ 10T", unit: "ca", kind: "MAY" },
  { code: "M101.0803", name: "Máy đầm đất cầm tay 70 kg", unit: "ca", kind: "MAY" },
  { code: "A24.0797A", name: "Xi măng PCB30", unit: "kg", kind: "VL" },
  { code: "A24.0180", name: "Cát vàng", unit: "m3", kind: "VL" },
  { code: "A24.0009", name: "Đá 2x4", unit: "m3", kind: "VL" },
  { code: "A24.0524", name: "Nước", unit: "lít", kind: "VL" },
  { code: "N2", name: "Nhân công nhóm 2", unit: "công", kind: "NC" },
  { code: "M104.0102", name: "Máy trộn bê tông 250 lít", unit: "ca", kind: "MAY" },
  { code: "M112.1101", name: "Máy đầm bàn 1 kW", unit: "ca", kind: "MAY" },
  { code: "A24.0796A", name: "Xi măng PCB40", unit: "kg", kind: "VL" },
  { code: "A24.0008", name: "Đá 1x2", unit: "m3", kind: "VL" },
  { code: "Z999", name: "Vật liệu khác", unit: "%", kind: "VL" },
  { code: "M112.1301", name: "Máy dầm dùi 1,5 kW", unit: "ca", kind: "MAY" },
  { code: "A24.0973", name: "Ván ép phủ phim", unit: "m2", kind: "VL" },
  { code: "A24.0939", name: "Thép hộp 60x120x3mm", unit: "m", kind: "VL" },
  { code: "A24.0897", name: "Thép hộp 50x50x3mm", unit: "m", kind: "VL" },
  { code: "A24.0262", name: "Cột chống thép ống", unit: "kg", kind: "VL" },
  { code: "A24.0543", name: "Que hàn", unit: "kg", kind: "VL" },
  { code: "A24.0123", name: "Bu lông M16", unit: "cái", kind: "VL" },
  { code: "M112.4003", name: "Máy hàn 23 kW", unit: "ca", kind: "MAY" },
  { code: "M112.2601", name: "Máy cắt uốn cốt thép 5 kW", unit: "ca", kind: "MAY" },
  { code: "M999", name: "Máy khác", unit: "%", kind: "MAY" },
  { code: "A24.0738", name: "Thép tròn D<=10mm", unit: "kg", kind: "VL" },
  { code: "A24.0293", name: "Dây thép", unit: "kg", kind: "VL" },
  { code: "A24.0739", name: "Thép tròn D<=18mm", unit: "kg", kind: "VL" },
  { code: "A24.0712", name: "Thép hình", unit: "kg", kind: "VL" },
  { code: "A24.0726", name: "Thép tấm", unit: "kg", kind: "VL" },
  { code: "A24.0001", name: "Ô xy", unit: "chai", kind: "VL" },
  { code: "A24.0931", name: "Khí gas", unit: "kg", kind: "VL" },
  { code: "N3", name: "Nhân công nhóm 3", unit: "công", kind: "NC" },
  { code: "M112.1502", name: "Máy khoan đứng 4,5 kW", unit: "ca", kind: "MAY" },
  { code: "M102.0302", name: "Cần cẩu bánh xích 10T", unit: "ca", kind: "MAY" },
  { code: "A24.0900", name: "Bu lông neo M16", unit: "cái", kind: "VL" },
  { code: "A24.0068", name: "Đinh tán f22", unit: "cái", kind: "VL" },
  { code: "A24.0407", name: "Gỗ chèn", unit: "m3", kind: "VL" },
  { code: "M102.0202", name: "Cần cẩu bánh hơi 16T", unit: "ca", kind: "MAY" },
  { code: "M108.0303", name: "Máy nén khí diezel 360 m3/h", unit: "ca", kind: "MAY" },
  { code: "A25.0527", name: "Sơn lót mạ kẽm", unit: "kg", kind: "VL" },
  { code: "A25.0528", name: "Sơn phủ mạ kẽm", unit: "kg", kind: "VL" },
  { code: "A24.TH100X4", name: "Thép hộp 100x100x4", unit: "kg", kind: "VL" },
  { code: "A24.TO20X1,2", name: "Thép ống phi 20xd1,2", unit: "kg", kind: "VL" },
  { code: "A24.TO76X2,5", name: "Thép ống phi 76xd2,5", unit: "kg", kind: "VL" },
  { code: "A24.TO90X2,5", name: "Thép ống phi 90xd2,5", unit: "kg", kind: "VL" },
  { code: "A24.0900B", name: "Bu lông", unit: "cái", kind: "VL" },
]

/** Mã định mức: [mã tài nguyên, hao phí] theo thứ tự file nguồn */
export const SEED_NORMS: { code: string; name: string; unit: string; setCode: string; source: string; components: [string, number][] }[] = [
  { code: "AB.25123", name: "Đào móng hố trồng cây, chiều rộng móng <= 6m, bằng máy đào 1,25m3, đất cấp III", unit: "100m3", setCode: "TT38-2026-PL2", source: "file 11.11, sheet Công trình, dòng 25", components: [["N1", 4.41], ["M101.0105", 0.321]] },
  { code: "AB.51812", name: "Phá đá bằng máy đào 1,25m3 gắn đầu búa thủy lực, đá cấp IV", unit: "100m3", setCode: "TT38-2026-PL2", source: "file 11.11, sheet Công trình, dòng 29", components: [["N1", 2.05], ["M101.0115", 3.546]] },
  { code: "AB.55311", name: "Xúc đá hỗn hợp lên phương tiện vận chuyển bằng máy đào 1,25m3", unit: "100m3", setCode: "TT38-2026-PL2", source: "file 11.11, sheet Công trình, dòng 33", components: [["N1", 0.89], ["M101.0105", 0.297], ["M101.0503", 0.053]] },
  { code: "AB.56411", name: "Vận chuyển đá bằng ôtô tự đổ 12 tấn trong phạm vi <= 1000m, đá hỗn hợp", unit: "100m3", setCode: "TT38-2026-PL2", source: "file 11.11, sheet Công trình, dòng 34", components: [["M106.0205", 0.895]] },
  { code: "AB.41433", name: "Vận chuyển đất bằng ôtô tự đổ 10 tấn trong phạm vi <= 1000m, đất cấp III", unit: "100m3", setCode: "TT38-2026-PL2", source: "file 11.11, sheet Công trình, dòng 35", components: [["M106.0204", 0.924]] },
  { code: "AB.51911", name: "Đào đá cấp IV nền đường bằng máy đào 1,25m3", unit: "100m3", setCode: "TT38-2026-PL2", source: "file 11.11, sheet Công trình, dòng 78", components: [["N1", 2.19], ["M101.0105", 2.115], ["M101.0503", 0.282]] },
  { code: "AB.31133", name: "Đào nền đường bằng máy đào 1,25m3, đất cấp III", unit: "100m3", setCode: "TT38-2026-PL2", source: "file 11.11, sheet Công trình, dòng 84", components: [["N1", 4.06], ["M101.0105", 0.311], ["M101.0503", 0.04]] },
  { code: "AB.65120", name: "Đắp đất móng giàn hoa bằng đầm đất cầm tay 70kg, độ chặt yêu cầu K=0,90 ( đất tận dụng)", unit: "100m3", setCode: "TT38-2026-PL2", source: "file 11.11, sheet Công trình, dòng 111", components: [["N1", 6.19], ["M101.0803", 3.845]] },
  { code: "AF.11110", name: "Đổ bê tông thủ công bằng máy trộn, bê tông lót móng, chiều rộng <= 250 cm, đá 2x4, mác 100", unit: "m3", setCode: "TT38-2026-PL2", source: "file 11.11, sheet Công trình, dòng 105", components: [["A24.0797A", 210.125], ["A24.0180", 0.562725], ["A24.0009", 0.91225], ["A24.0524", 176.3], ["N2", 1.07], ["M104.0102", 0.095], ["M112.1101", 0.089]] },
  { code: "AF.11210", name: "Đổ bê tông thủ công bằng máy trộn, bê tông móng, chiều rộng <= 250 cm, đá 1x2, mác 250", unit: "m3", setCode: "TT38-2026-PL2", source: "file 11.11, sheet Công trình, dòng 107", components: [["A24.0796A", 308.525], ["A24.0180", 0.531975], ["A24.0008", 0.876375], ["A24.0524", 187.575], ["Z999", 1], ["N2", 1.23], ["M104.0102", 0.095], ["M112.1301", 0.089]] },
  { code: "AF.89441", name: "Ván khuôn bằng ván ép phủ phim, khung thép hình, dàn giáo công cụ kết hợp cột chống bằng hệ giáo ống. Ván khuôn móng giàn", unit: "100m2", setCode: "TT38-2026-PL2", source: "file 11.11, sheet Công trình, dòng 109", components: [["A24.0973", 10.5], ["A24.0939", 1.778], ["A24.0897", 1.72], ["A24.0262", 2.495], ["A24.0543", 21.51], ["A24.0123", 43], ["Z999", 5], ["N2", 22.52], ["M112.4003", 5.37], ["M112.2601", 1.49], ["M999", 2]] },
  { code: "AF.61110", name: "Công tác gia công lắp dựng cốt thép. Cốt thép móng, đường kính cốt thép <= 10mm", unit: "tấn", setCode: "TT38-2026-PL2", source: "file 11.11, sheet Công trình, dòng 118", components: [["A24.0738", 1005], ["A24.0293", 16.07], ["N2", 10.75], ["M112.2601", 0.4]] },
  { code: "AF.61120", name: "Công tác gia công lắp dựng cốt thép. Cốt thép móng, đường kính cốt thép <= 18mm", unit: "tấn", setCode: "TT38-2026-PL2", source: "file 11.11, sheet Công trình, dòng 120", components: [["A24.0739", 1020], ["A24.0293", 9.28], ["A24.0543", 4.64], ["N2", 7.67], ["M112.4003", 1.12], ["M112.2601", 0.32]] },
  { code: "AI.11132", name: "Gia công đỉnh móng giàn hoa giấy", unit: "tấn", setCode: "TT38-2026-PL2", source: "file 11.11, sheet Công trình, dòng 122", components: [["A24.0712", 25], ["A24.0726", 1025], ["A24.0001", 3.5], ["A24.0931", 7], ["A24.0543", 21.76], ["Z999", 0.5], ["N3", 14.8], ["M112.4003", 5.18], ["M112.2601", 1.25], ["M112.1502", 1.5], ["M102.0302", 0.38], ["M999", 1]] },
  { code: "AI.61111", name: "Lắp dựng đỉnh móng giàn hoa giấy", unit: "tấn", setCode: "TT38-2026-PL2", source: "file 11.11, sheet Công trình, dòng 124", components: [["A24.0900", 306.16024], ["A24.0068", 20], ["A24.0543", 5.04], ["A24.0293", 0.24], ["A24.0712", 1], ["A24.0407", 0.03], ["Z999", 1], ["N3", 9.71], ["M102.0202", 0.32], ["M112.4003", 1.2], ["M112.1502", 0.9], ["M108.0303", 0.25], ["M999", 1]] },
  { code: "SB.82220", name: "Sơn sắt thép, sơn mạ kẽm đỉnh móng dàn hoa giấy", unit: "1m2", setCode: "TT38-2026-PL6", source: "file 11.11, sheet Công trình, dòng 126", components: [["A25.0527", 0.115], ["A25.0528", 0.214], ["Z999", 1], ["N3", 0.108]] },
  { code: "AI.11911", name: "Gia công hệ khung dàn hoa giấy", unit: "tấn", setCode: "TT38-2026-PL2", source: "file 11.11, sheet Công trình, dòng 128", components: [["A24.0543", 17.85], ["A24.0001", 1.7], ["A24.0931", 3.4], ["A24.TH100X4", 496.07], ["A24.TO20X1,2", 44.46], ["A24.TO76X2,5", 432.147], ["A24.TO90X2,5", 77.319], ["Z999", 0.5], ["N3", 19.88], ["M112.4003", 4.25], ["M112.2601", 0.4], ["M102.0302", 0.4]] },
  { code: "AI.63311", name: "Lắp dựng kết cấu thép hệ khung dàn hoa giấy", unit: "tấn", setCode: "TT38-2026-PL2", source: "file 11.11, sheet Công trình, dòng 131", components: [["A24.0712", 0.45], ["A24.0900B", 12], ["A24.0543", 12], ["Z999", 1], ["N3", 9.5], ["M102.0202", 0.27], ["M112.4003", 3]] },
]

/** Giá chưa VAT: [mã tài nguyên, giá] */
export const SEED_PRICES: Record<SeedKind, [string, number][]> = {"NC": [["N1", 227549], ["N2", 273521], ["N3", 286151]], "MAY": [["M101.0105", 4684368], ["M101.0115", 4951300], ["M101.0503", 2483788], ["M106.0205", 3186016], ["M106.0204", 2821228], ["M101.0803", 467970], ["M104.0102", 388502], ["M112.1101", 338431], ["M112.1301", 343051], ["M112.4003", 446406], ["M112.2601", 348269], ["M112.1502", 71138], ["M102.0302", 2529029], ["M102.0202", 2426813], ["M108.0303", 1667229]], "VL": [["A24.0797A", 1678], ["A24.0180", 507591], ["A24.0009", 320318], ["A24.0524", 10], ["A24.0796A", 1678], ["A24.0008", 370318], ["A24.0973", 250000], ["A24.0939", 139333], ["A24.0897", 75000], ["A24.0262", 18232], ["A24.0543", 19941], ["A24.0123", 4100], ["A24.0738", 16441], ["A24.0293", 21841], ["A24.0739", 16191], ["A24.0712", 15761], ["A24.0726", 15801], ["A24.0001", 50000], ["A24.0931", 70141], ["A24.0900", 20000], ["A24.0068", 30], ["A24.0407", 2800000], ["A25.0527", 200451], ["A25.0528", 200451], ["A24.TH100X4", 17141], ["A24.TO20X1,2", 18232], ["A24.TO76X2,5", 18232], ["A24.TO90X2,5", 18232], ["A24.0900B", 4100]]}

/** Báo giá cây xanh Công ty TNHH Khát Vọng Trẻ Ninh Sơn: [mã, tên nguyên văn, đơn vị, giá chưa VAT, dòng file nguồn] */
export const SEED_PLANT_QUOTE: { supplier: string; includes: string; items: [string, string, string, number, number][] } = {
  supplier: 'Công ty TNHH Khát Vọng Trẻ Ninh Sơn',
  includes: 'Vận chuyển, đắp đất trồng, chăm sóc cây đến khi sống, sinh trưởng và bảo hành 12 tháng',
  items: [
    ["CX.XOAI", "Cây bóng mát trồng vỉa hè ( xoài ) ĐK14-16CM,H=4-5M", "cây", 5520000, 9],
    ["CX.GHG", "Cây leo bóng mát trồng vỉa hè ( dàn hoa giấy ) ĐK6-12CM,H=2,5-3,5M", "cây", 3120000, 11],
    ["CX.LVD", "Cây bóng mát trồng vỉa hè ( lộc vừng đỏ ) ĐK14-16CM,H=4-5M", "cây", 6000000, 15],
    ["CX.KH", "Cây bóng mát trồng vỉa hè ( kèn hồng ) ĐK14-16CM,H=4-5M", "cây", 4680000, 17],
    ["CX.CL", "Cây Chà Là ĐK20-25CM,H=3-4M", "cây", 26400000, 19],
    ["CX.COC", "cọc chống cây", "cọc", 54000, 21],
    ["CX.MD", "Cây bụi ( mẫu đơn ) cao 0.6-0.8M, tán rộng 0,7-0,8M", "cây", 324000, 38],
    ["CX.HGB", "Cây bụi ( hoa giấy ) cao 0.6-0.8M,tán rộng 0,7-0,8M", "cây", 264000, 40],
    ["CX.MVP", "Cây bụi ( mai vạn phúc ) cao 0.6-0.8M,tán rộng 0,7-0,8M", "cây", 288000, 42],
    ["CX.NGAU", "Cây bụi ( ngâu ) cao 0.6-0.8M,tán rộng 0,7-0,8M", "cây", 780000, 44],
    ["CX.HLB", "Cây bụi ( hồng lộc ) cao 0.6-0.8M,tán rộng 0,7-0,8M", "cây", 576000, 46],
    ["CX.PHILAO", "Cây xanh cách ly- Phi lao giống", "cây", 26400, 57],
    ["CX.HLV", "Cây Viền (Hồng Lộc) cao 0.5-0.6M, tán rộng 0,7-0,8M", "md", 1920000, 64],
    ["CX.ACO", "Cây Viền (Ắc Ó) cao 0.4-0.5M, 10 Cây/M", "m2", 144000, 66],
    ["CX.CUC", "Cỏ (cúc mặt trời )", "m2", 120000, 70],
    ["CX.COLT", "Cỏ ( cỏ lá tre )", "m2", 144000, 74],
  ],
}
