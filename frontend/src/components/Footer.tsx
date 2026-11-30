import { Mail, MapPin, Phone } from "lucide-react";
import { Link } from "react-router-dom";
import { useState, type FormEvent } from "react";
import { SiteWordmark } from "./SiteHeader";

function ContactForm() {
  const [status, setStatus] = useState("");
  function openEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email"));
    const subject = encodeURIComponent("Tư vấn Âm Sắc Việt");
    const body = encodeURIComponent(
      `Tôi muốn nhận tư vấn. Email liên hệ: ${email}`,
    );
    const draft = document.createElement("a");
    draft.href = `mailto:disanviet@gmail.com?subject=${subject}&body=${body}`;
    draft.click();
    setStatus("Gửi email trong ứng dụng thư để hoàn tất yêu cầu.");
  }
  return (
    <>
      <form className="site-contact-form" onSubmit={openEmail}>
        <input
          name="email"
          type="email"
          required
          maxLength={254}
          aria-label="Email nhận tư vấn"
          placeholder="username@gmail.com"
        />
        <button type="submit">Đăng ký</button>
      </form>
      {status && <small role="status">{status}</small>}
    </>
  );
}

export function Footer({ publicSite = false }: { publicSite?: boolean }) {
  if (publicSite) {
    return (
      <footer className="site-footer">
        <div className="site-footer-inner">
          <div className="site-footer-brand">
            <Link to="/" aria-label="Âm Sắc Việt · Trang chủ">
              <SiteWordmark />
            </Link>
            <small>© 2026 Âm Sắc Việt</small>
          </div>
          <div>
            <h2>Thông tin</h2>
            <Link to="/gioi-thieu">Về chúng tôi</Link>
            <Link to="/nhac-cu">Sản phẩm</Link>
            <Link to="/tro-choi">Trò chơi</Link>
          </div>
          <address>
            <h2>Liên hệ</h2>
            <a href="tel:+84349678811">
              <Phone size={16} />
              0349 678 811
            </a>
            <a href="mailto:disanviet@gmail.com">
              <Mail size={16} />
              disanviet@gmail.com
            </a>
            <span>
              <MapPin size={16} />
              Giảng Võ, Ba Đình, Hà Nội
            </span>
          </address>
          <div>
            <h2>Nhận tư vấn ngay</h2>
            <ContactForm />
          </div>
        </div>
      </footer>
    );
  }
  return (
    <footer className="app-footer">
      <span>DI SẢN VIỆT NAM</span>
      <span>Run đã lưu ≠ di sản yêu thích ≠ nguồn chứng cứ</span>
      <span>Frontend · v1</span>
    </footer>
  );
}
