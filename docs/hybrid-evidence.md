# Profile Hà Nội với model phân tầng

`config/hanoi-evidence-hybrid.yaml` kế thừa `hanoi-evidence.yaml` và tiếp tục chạy
`workflow_version: evidence-v2`. Profile giữ chính sách nhận diện, truy xuất, kiểm chứng
claim, OCR và ngân sách của profile gốc. `enable_generation` vẫn tắt theo cấu hình kế thừa.

| Vai trò | Model | Thinking | Giới hạn output ban đầu |
|---|---|---|---:|
| coordinator | `gemini-3.5-flash-lite` | `minimal` | 2048 |
| visual | `gemini-3.5-flash` | `high` | 4096 |
| knowledge | `gemini-3.5-flash-lite` | `minimal` | 4096 |
| generation | `gemini-3.5-flash-lite` | `minimal` | 2048 |
| aggregator | `gemini-3.5-flash-lite` | `minimal` | 4096 |
| judge | `gemini-3.5-flash` | `high` | 8192 |

Các giới hạn output kế thừa profile gốc và `budget.max_output_tokens`; YAML mới chỉ
đổi model/thinking và bật ảnh crop cho Judge. `minimal` gửi mức thinking tường minh tới
Gemini. `thinking_level: null` bỏ tham số thinking để provider dùng mặc định, không có
nghĩa là tắt thinking. Khả năng dùng từng model/mức thinking phụ thuộc endpoint được cấu
hình; preflight kiểm tra các vai trò bắt buộc trước khi chạy.

## Bật profile

Chọn một dòng `HERITAGE_CONFIG` trong `.env`, hoặc đặt biến môi trường trước khi khởi
động dịch vụ:

```dotenv
HERITAGE_CONFIG=config/hanoi-evidence-hybrid.yaml
```

Đặt cùng giá trị cho API, worker và UI chạy workflow tại máy. Khởi động lại các tiến
trình để tải cấu hình mới. UI dùng HTTP lấy kết quả từ API nên cấu hình model nằm ở
API/worker. Có thể trở về profile gốc bằng `HERITAGE_CONFIG=config/hanoi-evidence.yaml`.

Profile ghim model cho từng vai trò. `GEMINI_MODEL` thay model mặc định của provider;
nó không thay các model đã ghim trong `roles`. Muốn đổi một vai trò, dùng biến riêng:

```dotenv
KNOWLEDGE_MODEL=gemini-3.8-flash
```

`<ROLE>_PROVIDER` và `<ROLE>_API_KEY` vẫn được hỗ trợ. Nếu đổi provider, cần đổi model
phù hợp và khai báo credential/endpoint tương ứng. Biến `HERITAGE_ACCURACY_ENABLED`
vẫn có quyền ghi đè `accuracy.enabled`; thông thường nên để biến này không được đặt.

## Ảnh crop và giới hạn gọi model

Profile bật `accuracy.image.judge_crop_enabled`, cho phép tối đa hai crop từ ảnh gốc
gửi kèm ảnh toàn cảnh trong lượt gọi Judge sẵn có, không thêm lượt suy luận Visual.
Crop lấy từ các vùng nhỏ đã đăng ký trong bằng chứng và vẫn chịu ngân sách tool.
`crop_min_short_side: 640` đặt kích thước cạnh ngắn
đích; `crop_max_upscale: 4` giới hạn phóng đại, nên crop nhỏ có thể chưa đạt 640 pixel.
Phóng to không tạo thêm chi tiết gốc. Judge cần đối chiếu đối tượng/vùng crop với câu
hỏi và ảnh toàn cảnh trước khi dùng bằng chứng. Chính sách `allow_han_nom_reading:
false` vẫn giữ nguyên; crop không mở quyền suy diễn cách đọc Hán-Nôm.

Gateway đã có phục hồi output bị cắt: khi gặp `MAX_TOKENS`, nó có thể gọi lại với
giới hạn gấp đôi, tối đa `budget.max_output_tokens_ceiling: 8192`, theo
`truncation_retries: 1`. Vì vậy visual có thể tăng 4096 lên 8192; judge đã bắt đầu ở
8192 nên không có mức cao hơn để thử lại vì cắt output. Giới hạn bao gồm ngân sách
thinking theo cơ chế của model; output dành cho nội dung trả lời có thể ít hơn.
Mọi lần gọi lại vẫn chịu trần số lần gọi và deadline kế thừa. Workflow không trả kết
quả JSON dở dang để thay cho kết quả kiểm chứng hợp lệ.

`fallback_providers: []` tiếp tục tắt chuyển provider tự động. Thêm fallback là lựa
chọn cấu hình riêng; khi chuyển provider, gateway dùng model của provider dự phòng,
không giữ model Gemini của vai trò. Lỗi cấu hình hoặc output bị cắt không tự bảo đảm
có thể phục hồi bằng fallback.

## Tương thích

Profile dùng cùng API và các trạng thái kết quả của `evidence-v2`. Hợp đồng vùng ảnh
công khai tiếp tục dùng `[xmin, ymin, xmax, ymax]` chuẩn hóa trong khoảng 0–1 so với
ảnh gốc, để frontend và kết quả đã lưu tiếp tục đọc được. Schema khóa tọa độ tường
minh ở đầu vào model được chuyển về hợp đồng này tại biên xử lý. Tính năng crop cho
Judge chỉ được bật trong profile mới; profile gốc vẫn dùng thiết lập mặc định.
