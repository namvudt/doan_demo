import {
  BookOpen,
  Camera,
  Gamepad2,
  Heart,
  Landmark,
  Music2,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";

const values = [
  {
    title: "Giữ bản sắc",
    copy: "Đưa kiến trúc, ký ức và tư liệu địa phương đến gần người đọc.",
    icon: Landmark,
  },
  {
    title: "Tạo kết nối",
    copy: "Khuyến khích tìm hiểu cùng gia đình, bạn bè và cộng đồng.",
    icon: Users,
  },
  {
    title: "Khơi trải nghiệm",
    copy: "Bắt đầu bằng một địa danh, một hình ảnh hoặc một câu hỏi.",
    icon: Camera,
  },
  {
    title: "Truyền cảm hứng",
    copy: "Tạo thêm lý do để đến thăm và trân trọng những nơi mình đã tìm hiểu.",
    icon: Heart,
  },
  {
    title: "Đổi mới sáng tạo",
    copy: "Dùng công nghệ để mở thêm cách tiếp cận với di sản.",
    icon: ShieldCheck,
  },
];

export function AboutPage() {
  return (
    <div className="public-content public-about">
      <section className="about-intro">
        <div>
          <h1>Âm Sắc Việt</h1>
          <p className="about-subtitle">Lưu giữ thanh âm · Thắp sáng di sản</p>
          <p>
            Âm Sắc Việt là dự án giáo dục kết hợp văn hóa truyền thống với công
            nghệ hiện đại. Dự án đưa nhạc cụ dân tộc và di tích Việt Nam đến gần
            hơn với cộng đồng thông qua hình ảnh, tư liệu và trò chơi.
          </p>
          <p>
            Mỗi hồ sơ là một điểm khởi đầu để tìm hiểu thêm về lịch sử, kiến
            trúc và đời sống của cộng đồng gìn giữ di sản.
          </p>
        </div>
        <img
          src="/am-sac-viet/linh-vat.png"
          alt="Linh vật Âm Sắc Việt"
          width="429"
          height="534"
        />
      </section>
      <section className="about-split">
        <img src="/heritages/hoi-an.jpg" alt="Phố cổ Hội An" loading="lazy" />
        <div>
          <h2>Sứ mệnh</h2>
          <p>
            Giúp người học và du khách tiếp cận thông tin về di sản bằng tiếng
            Việt, từ hồ sơ cơ bản đến tư liệu dùng để kiểm chứng.
          </p>
          <ul className="about-highlights">
            <li>
              <Landmark size={20} /> Bảo tồn di sản
            </li>
            <li>
              <BookOpen size={20} /> Lan tỏa văn hóa
            </li>
            <li>
              <Users size={20} /> Kết nối cộng đồng
            </li>
          </ul>
        </div>
      </section>
      <section className="about-split about-vision">
        <div>
          <h2>Tầm nhìn</h2>
          <p>
            Mỗi chuyến tham quan có thể bắt đầu bằng việc hiểu rõ hơn về nơi
            mình sắp đến. Âm Sắc Việt hướng tới trải nghiệm tìm hiểu di sản dễ
            tiếp cận và có nguồn để đối chiếu.
          </p>
          <ul className="about-highlights">
            <li>
              <Camera size={20} /> Không gian trải nghiệm mới
            </li>
            <li>
              <Users size={20} /> Đồng hành cùng thế hệ trẻ
            </li>
            <li>
              <Heart size={20} /> Khơi gợi niềm tự hào bản sắc
            </li>
          </ul>
        </div>
        <img
          src="/heritages/hoang-thanh.jpg"
          alt="Hoàng thành Thăng Long"
          loading="lazy"
        />
      </section>
      <section className="about-values">
        <h2>Giá trị cốt lõi</h2>
        <div>
          {values.map(({ title, copy, icon: Icon }) => (
            <article key={title}>
              <Icon size={27} aria-hidden="true" />
              <h3>{title}</h3>
              <p>{copy}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="home-section">
        <h2>Chúng tôi cung cấp</h2>
        <div className="public-card-grid">
          <Link className="home-activity" to="/nhac-cu">
            <Music2 size={24} />
            <h3>Nhạc cụ dân tộc</h3>
          </Link>
          <Link className="home-activity" to="/di-san/di-tich">
            <BookOpen size={24} />
            <h3>Hồ sơ di sản</h3>
          </Link>
          <Link className="home-activity" to="/tro-choi">
            <Gamepad2 size={24} />
            <h3>Trò chơi di sản</h3>
          </Link>
          <Link className="home-activity" to="/hoi-dap">
            <Camera size={24} />
            <h3>Hỏi đáp từ ảnh</h3>
          </Link>
        </div>
      </section>
    </div>
  );
}
