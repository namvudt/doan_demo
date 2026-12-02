# Tài khoản kiểm thử Âm Sắc Việt

Sau khi clone, dựng backend demo theo [RUN.md](../RUN.md). Lệnh sau tạo hai tài khoản quyền `user` trong cơ sở dữ liệu demo của bạn.

```powershell
$demo = @('-p', 'heritage-ui-polish-review', '-f', 'frontend/docker/compose.demo.yaml')
docker compose @demo exec -T api python -m scripts.seed_demo_accounts
```

Mở `/dang-nhap` trên frontend chạy với `VITE_FRONTEND_MODE=api` và đăng nhập bằng email ở bảng dưới. Hai tài khoản giúp kiểm tra lịch sử hội thoại và bộ sưu tập theo từng người dùng.

| Tên hiển thị | Email đăng nhập | Mật khẩu demo |
| --- | --- | --- |
| `test123` | `test123@example.test` | `test123-demo!` |
| `test456` | `test456@example.test` | `test456-demo!` |

Chạy lại lệnh seed sẽ tạo các tài khoản còn thiếu và giữ thông tin tài khoản đã có. Các mật khẩu trong bảng là dữ liệu mẫu công khai cho môi trường demo local. Giữ khóa model trong file `.env` phía server.
