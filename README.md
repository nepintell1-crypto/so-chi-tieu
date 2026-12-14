# MyLife Hub

Trợ lý cá nhân chạy trên điện thoại (Android, iPhone) và máy tính: việc cần làm, lịch tháng, mua sắm và thu chi trong một app. Nâng cấp từ app **Sổ chi tiêu**; cài như một app từ trình duyệt, dùng được cả khi không có mạng.

## Chức năng (giai đoạn 1, 2 và 3)
- **Hôm nay**: tiền đã chi trong ngày, còn được chi theo ngân sách, cảnh báo 80%, việc đến hạn (dời sang mai 1 chạm), nhắc ghi chi, thẻ Tổng kết ngày từ 22:00.
- **Lịch**: lịch tháng, mỗi ô ngày ghi số tiền đã chi và chấm màu báo việc, lịch hẹn, hoá đơn đến hạn; chạm ngày để xem chi tiết.
- **Lịch hẹn**: giờ bắt đầu–kết thúc hoặc cả ngày, địa điểm, lặp lại (tuần, tháng, năm), nhắc trước (đúng giờ đến 1 ngày), đính kèm giấy mời.
- **Hoá đơn định kỳ** (Tiền > Hoá đơn): điện, nước, internet, học phí…; chu kỳ 1/2/3/6/12 tháng, nhắc trước hạn. Bấm "Đã trả" là ghi chi và chuyển sang kỳ sau; kỳ sau gợi ý theo số tiền lần trước.
- **Tập trung**: đồng hồ mặc định 60 phút làm / 5 phút nghỉ, gắn với một việc, thống kê phút tập trung trong ngày và 7 ngày.
- **Nhắc việc theo quy tắc**: hoá đơn sắp/quá hạn, lịch hẹn, việc có giờ, chưa ghi chi sau 20:00, bản tin 7:30 sáng, tổng kết 22:00. Có thông báo trên máy khi app đang mở (app không có máy chủ nên không báo được khi đã đóng hẳn).
- **Nút +**: ghi nhanh khoản thu chi (Số tiền → Danh mục → Lưu, có × nghìn / × triệu, gợi ý nội dung cũ, hoàn tác 5 giây), thêm việc, lịch hẹn, món cần mua.
- **Việc**: thẻ Công việc / Cá nhân / Việc nhà, ưu tiên Cao / Vừa / Thấp, hạn và giờ, lặp lại (ngày, tuần, tháng, cuối tháng), chi phí dự kiến, đính kèm ảnh chụp và tài liệu (PDF, Word, Excel…).
- **Mua sắm**: gõ nhiều món cách nhau dấu phẩy, tự xếp nhóm hàng, nhớ giá lần trước. Tích "Đã mua" thì chọn: ghi riêng món đó, gộp cả lần đi chợ thành 1 khoản, hoặc không ghi.
- **Tiền**: Tổng quan, Sổ thu chi, Ngân sách, Báo cáo năm + xuất Excel theo mẫu cũ (Ngày | KH | Nội dung thu chi | Thu+/Chi- | Số tiền | Ghi chú). Khoản mục `T` (Công ty) có trạng thái Chờ hoàn / Đã hoàn.
- **Bảo mật**: khoá mã PIN 4–6 số khi mở app và khi quay lại sau một lúc (ngay / 1 / 5 / 15 phút); nhập sai 5 lần phải chờ. Quên PIN chỉ có cách xoá dữ liệu trên máy rồi khôi phục từ file sao lưu. File sao lưu có thể đặt mật khẩu (AES-256-GCM, khoá tạo bằng PBKDF2-SHA256).
- **Cài đặt**: thêm danh mục thu chi (mã 1 chữ cái) và nhóm hàng; mục đã có dữ liệu chỉ ẩn, không xoá. Sao lưu (nhẹ hoặc kèm tệp), khôi phục cả file sao lưu của Sổ chi tiêu cũ.

Danh mục mặc định: `+` Thu nhập, `A` Ăn chơi, `C` Thiết yếu cá nhân, `G` Gia đình, `K` Chi khác, `T` Công ty, `B` Cho con.

## Dữ liệu
Dữ liệu chỉ lưu trong trình duyệt trên máy đang dùng (IndexedDB), không gửi đi đâu. Lần đầu mở bản mới, dữ liệu của Sổ chi tiêu (localStorage `sochitieu.v1`) được chuyển sang tự động, đối chiếu số khoản và tổng tiền từng tháng; bản cũ được giữ nguyên để phòng hờ. Xoá dữ liệu trình duyệt hoặc gỡ app sẽ mất dữ liệu, nên sao lưu định kỳ.

## Cấu trúc
| File | Vai trò |
|---|---|
| `index.html` | Trang chính |
| `styles.css` | Giao diện "Premium Dark Luxury" |
| `store.js` | Lưu dữ liệu (IndexedDB), chuyển dữ liệu từ Sổ chi tiêu |
| `app.js` | Các màn hình và chức năng |
| `manifest.webmanifest`, `icons/` | Thông tin để cài lên màn hình chính |
| `sw.js` | Lưu sẵn file để chạy offline. Sửa app thì tăng `VERSION` trong file này |
| `vendor/xlsx.full.min.js` | Thư viện SheetJS 0.18.5 (Apache-2.0) để tạo file Excel |

## Tab Calo (sổ calo giảm cân)

- Tab **Calo** ở thanh dưới: ghi món ăn theo bữa, tìm món, chọn khẩu phần, trừ calo vận động, theo dõi cân nặng và BMI, đặt hồ sơ (chiều cao, cân nặng, mục tiêu).
- Màn **Hôm nay** có thẻ "Calo hôm nay" cho biết còn bao nhiêu kcal.
- Nút **+** có thêm loại **Món ăn**.
- Dữ liệu calo lưu trong trình duyệt (khóa `so-calo-giam-can-v1`) và đi kèm bản **Sao lưu** của app.
- Ước lượng calo từ ảnh hoặc mô tả chỉ chạy khi mở app trong Claude.

## Tab Huyết áp

- Tab **Huyết áp** ở thanh dưới: ghi tâm thu, tâm trương, nhịp tim, ngày giờ đo và ghi chú; đo nhiều lần trong ngày được.
- Xem lần đo gần nhất kèm mức (theo khuyến cáo của Hội Tim mạch Việt Nam), trung bình 7 và 30 ngày, biểu đồ 7 ngày, 30 ngày, 3 tháng, và danh sách các lần đo.
- Màn **Hôm nay** có thẻ "Huyết áp hôm nay" với nút Ghi huyết áp.
- Dữ liệu lưu trong trình duyệt (khóa `mylife-huyet-ap-v1`) và đi kèm bản **Sao lưu** của app.
