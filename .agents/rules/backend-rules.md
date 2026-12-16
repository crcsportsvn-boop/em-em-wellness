# Quy Chuẩn Nghiệp Vụ & Kiến Trúc Backend - Êm Êm Wellness

Mọi triển khai Backend, API và cơ sở dữ liệu cho dự án **Êm Êm Wellness** phải tuân thủ các ràng buộc cốt lõi trong `BACKEND_USECASES.md` và `GEMINI.md`:

## 1. Phạm Vi Nghiệp Vụ
- Luồng đặt chỗ dừng ở bước **cấp mã đặt chỗ** sau khi khách xác nhận thông tin, thời gian và gói dịch vụ.
- **Không** tích hợp thanh toán trực tuyến, đặt cọc hay quản lý tài chính. Tài liệu `booking_plan.md` có đề cập Sepay không áp dụng cho phạm vi hiện tại.

## 2. Quy Tắc Lịch Hẹn & Chống Xung Đột
- **Minimum Lead Time**: Khách đặt trực tuyến phải đặt trước giờ bắt đầu ca tối thiểu `45 - 60 phút`. Các khung giờ sát nút phải tự động ẩn khỏi danh sách đặt trên web và hiển thị gợi ý liên hệ Hotline hoặc Zalo.
- **Khóa Liên Hoàn cho gói 90 phút**: Khi khách chọn gói `90 phút` (Toàn Thân), hệ thống bắt buộc khóa đồng thời cả khung giờ được chọn và khung giờ liền kề ngay sau đó để tránh đặt trùng.
- **Thời gian đệm vệ sinh**: Luôn tính `BUFFER_MINUTES = 20` phút giữa các ca để thay ga giường, khăn trải và sát khuẩn dụng cụ.
- **Khóa lịch nội bộ & Khách vãng lai**: Hỗ trợ khóa nhanh khung giờ theo thời gian thực khi kỹ thuật viên bận đột xuất hoặc có khách đến trực tiếp.

## 3. Trạng Thái Đơn & Giao Dịch
- **Giải phóng khung giờ tự động**: Khi đơn chuyển sang trạng thái `cancelled` hoặc bị xóa khỏi hàng chờ, khung giờ tương ứng phải lập tức trở về `available`.
- **Giao dịch nguyên tử khi dời lịch**: Thao tác dời lịch hẹn phải thực hiện trong một giao dịch nguyên tử giữa việc giải phóng khung giờ cũ và chiếm giữ khung giờ mới, không để xảy ra trạng thái treo hoặc mất lịch.
- **Thẻ Combo 5 / 10 buổi**: Khi khách dùng thẻ Combo và nhập số điện thoại, hệ thống tra cứu số buổi còn lại, hiển thị chi phí `0 VNĐ` và tự động trừ `1` buổi sau khi hoàn tất ca trị liệu.
