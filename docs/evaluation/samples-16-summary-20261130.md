# Thống kê kết quả 16 ảnh sample — 30/11/2026

Log hiện có **16 ảnh khác nhau, 18 câu hỏi khác nhau**, vì hai ảnh Trấn Quốc được hỏi hai câu mỗi ảnh. Có **36 record trong các lượt benchmark hoàn tất và 1 record review bổ sung**, tổng 37 lần xử lý đã lưu. Không có một job độc lập chạy đúng 16 câu trên cùng phiên bản code.

Thống kê dưới đây lấy **kết quả live mới nhất theo từng case ID**, kể cả lần review bổ sung đã xác minh liên kết với đúng parent run của câu tôn giáo Trấn Quốc. Không chọn kết quả tốt nhất theo đáp án. Các lượt cũ vẫn được giữ trong tổng lịch sử; demo, replay offline, unit test, diagnostic chưa hoàn tất và job full benchmark đang queued không được cộng vào.

## Trạng thái mới nhất theo 18 câu hỏi

| Trạng thái | Số câu | Tỷ lệ |
| --- | ---: | ---: |
| `answered` — hệ thống báo đã trả lời | 12 | 66,67% |
| `needs_clarification` — cần thông tin bổ sung | 4 | 22,22% |
| `partial` — trả lời một phần | 1 | 5,56% |
| `insufficient_evidence` — thiếu căn cứ | 1 | 5,56% |
| `verification_unavailable` — thất bại kỹ thuật toàn lượt | 0 | 0% |
| Tổng | 18 | 100% trước làm tròn |

**66,67% là tỷ lệ `answered`, không phải accuracy.** Ít nhất một câu trong số này bị nhận sai di tích: case `graph_Q1091048_VN_005798_2`, metadata tham chiếu ghi Chùa Bút Tháp nhưng câu trả lời dùng Chùa Keo. Hạng di tích trùng chuỗi không làm câu trả lời đúng chủ thể.

Không còn record mới nhất ở trạng thái thất bại toàn lượt, nhưng câu Sơn La vẫn có lỗi Knowledge 504 và chỉ trả lời một phần. Không thể suy ra tất cả agent/API đều thành công từ con số 0 ở dòng `verification_unavailable`.

Nếu chỉ dùng prediction trong checkpoint và **không** tính review bổ sung, trạng thái là 11 answered, 4 cần hỏi thêm, 1 partial, 2 thiếu căn cứ. Review bổ sung chuyển riêng câu tôn giáo Trấn Quốc từ thiếu căn cứ sang answered.

## Chi tiết theo 16 ảnh

| STT | Ảnh | Số câu | Nội dung và kết quả live mới nhất | Trạng thái |
| --- | --- | ---: | --- | --- |
| 1 | `VN_001137.jpg` | 1 | Lý Sơn thuộc quốc gia nào: trả **Việt Nam**, có tư liệu đối chiếu | Answered |
| 2 | `VN_002074.jpg` | 2 | Nhận diện **Chùa Trấn Quốc**; câu tôn giáo trả **Phật giáo** sau một lần review bổ sung có nguồn | 2 answered |
| 3 | `VN_002252.jpg` | 1 | Trả đủ **gác chuông/lầu chuông** và **đỉnh hương/lư hương** | Answered |
| 4 | `VN_002260.jpg` | 1 | Mặt tiền nhà thờ có **3 cửa chính dạng vòm** | Answered |
| 5 | `VN_002506.jpg` | 1 | Nhận diện Nhà tù Sơn La có điều kiện; chưa đủ căn cứ trả quốc gia của Sơn La; Knowledge gặp **504** | Partial |
| 6 | `VN_002896.jpg` | 1 | Giữ phần quan sát và gợi ý Tràm Chim; hỏi danh sách/khu vực để so sánh điểm gần nhất | Cần hỏi bổ sung |
| 7 | `VN_003258.jpg` | 1 | Chưa đủ bằng chứng xác định đúng loại vật thể và số cột cờ; không trả số đoán | Thiếu căn cứ |
| 8 | `VN_003300.jpg` | 1 | Nhận diện có điều kiện **Thác Datanla** | Answered |
| 9 | `VN_003358.jpg` | 2 | Câu tên chùa trả **Trấn Quốc**; câu ý nghĩa văn hóa/lịch sử vẫn yêu cầu bổ sung | 1 answered + 1 cần hỏi thêm |
| 10 | `VN_003555.jpg` | 1 | Tường tòa nhà màu **trắng**; lượt mới nhất không có lỗi | Answered |
| 11 | `VN_003784.jpg` | 1 | Câu điểm gần vùng Mũi Cà Mau nhất/loại hình: hỏi phạm vi so sánh, chưa có đáp án nearest | Cần hỏi bổ sung |
| 12 | `VN_004399.jpg` | 1 | Có **2 tháp chuông chính** nhìn thấy | Answered |
| 13 | `VN_004794.jpg` | 1 | Giữ nhận diện có điều kiện **Bảo tàng Lịch sử Thành phố Hồ Chí Minh**, hỏi danh sách/khu vực/bán kính | Cần hỏi bổ sung |
| 14 | `VN_005423.jpg` | 1 | Có **2 cột cổng chính** | Answered |
| 15 | `VN_005454.jpg` | 1 | Trả **Lâm Đồng**, ghi rõ suy luận theo dữ kiện trong câu hỏi | Answered |
| 16 | `VN_005798.jpg` | 1 | Trả hạng di tích dựa trên **Chùa Keo**, trong khi ảnh tham chiếu là **Chùa Bút Tháp** | **Answered nhưng sai chủ thể** |

Đây là tóm tắt output và các lỗi đã được audit, không thay thế duyệt đáp án lịch sử. Nhận diện `probable` vẫn là kết luận có điều kiện. Với các câu nearest, cần thông tin tập so sánh và bằng chứng khoảng cách; không đưa gold path benchmark vào input để hoàn thành câu trả lời.

## Phạm vi và tài nguyên

| Chỉ số | Kết quả |
| --- | --- |
| Ảnh / câu hỏi khác nhau | 16 / 18 |
| Upstream split theo câu hỏi khác nhau | 9 test + 9 validation |
| Nhóm câu hỏi khác nhau | 10 Original + 4 KG + 4 Graph |
| Lượt xử lý hoàn tất đã lưu | 36 prediction + 1 review = 37 |
| Request provider theo checkpoint và review | 157 |
| Token có usage của toàn bộ 37 lượt | 562.273 |
| Logical model calls của toàn bộ lịch sử | 154; khác request do có fallback trong một logical call |
| Model ghi trong calls | `gemini-3.5-flash` |
| Record có `errors` trong toàn lịch sử | 6/37; không bao gồm các lỗi tùy chọn chỉ nằm ở metadata |
| Thời gian trung bình của 17 full run mới nhất | 149,08 giây/câu |
| Trung vị 17 full run mới nhất | 141,33 giây/câu |
| Review bổ sung của câu tôn giáo Trấn Quốc | 10,33 giây, 1 logical call, 7.747 token có usage |

Thời gian full run bao gồm pacing trong lượt; không phải inference thuần, không gồm toàn bộ khoảng nghỉ giữa các case. Không dùng tổng thời gian từ nhiều ngày/job làm wall time của một job duy nhất. Tổng usage 562.273 token gồm các lần thử cũ; không chỉ chi phí của 18 kết quả được chọn.

Có chi tiết provider event cho **143/157 request**; 14 request smoke cũ chỉ có checkpoint counts. Trong phần event đã lưu, ghi nhận **5 HTTP 504, 3 HTTP 503, không có HTTP 429**. Không suy rằng phần log thiếu chi tiết chắc chắn không có lỗi. Lỗi 503 có thể được phục hồi bằng cơ chế dự phòng đã cấu hình; không đồng nghĩa case thất bại.

Các kết quả mới nhất còn trộn nhiều phiên bản và ngày chạy. **Chỉ hai case màu/bảo tàng được chạy live trên bản code cuối** ở `viettravel-system-regression-v3`. Tỉnh/Tràm Chim có live ở v2 và được replay qua bản cuối; các mẫu còn lại là kết quả từ những lượt trước. Chưa phải kiểm chứng bản cuối trên toàn bộ 16 ảnh.

## Các lượt chạy đóng góp vào thống kê lịch sử

| Lượt | Số record | Request | Token có usage |
| --- | ---: | ---: | ---: |
| Smoke 16/11 | 3 | 14 | 49.190 |
| Calibration baseline 27/11 | 3 | 6 | 10.807 |
| Calibration adapted 27/11 | 3 | 14 | 44.509 |
| Review câu tôn giáo Trấn Quốc | 1 | 1 | 7.747 |
| Validation small v1 | 6 | 29 | 109.897 |
| Validation small v2 | 6 | 29 | 117.747 |
| Validation relations v3 | 3 | 17 | 68.801 |
| Test small v1 | 6 | 25 | 85.107 |
| System regression v2 | 4 | 14 | 41.931 |
| System regression v3 | 2 | 8 | 26.537 |
| Tổng | 37 | 157 | 562.273 |

Các hàng có thể chứa cùng case ID. Không cộng số record này thành số sample độc lập, và không lấy 12/18 làm accuracy đã được kiểm chứng.

## Truy xuất dữ liệu

- [JSON thống kê và đủ 18 câu hỏi, đáp án tham chiếu, output, lỗi, artifact nguồn và hash](samples-16-summary-20261130.json).
- [Báo cáo cải tiến hệ thống và kiểm thử bản cuối](../system-flow-improvements-20261130.md).
- Raw prediction/checkpoint được giữ trong `reports/evaluation/`; ảnh và metadata trong `data/evaluation/`. Các thư mục này bị gitignore.
- Script tái tạo local: `reports/evaluation/samples-16-stats-20261130/build_report.py`; chỉ đọc artifact và ghi báo cáo, không gọi API model.

Lượt thống kê này không chạy thêm sample, không thay scorer hoặc cập nhật code hệ thống.
