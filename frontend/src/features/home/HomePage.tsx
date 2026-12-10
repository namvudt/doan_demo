import {
  ArrowRight,
  Gamepad2,
  Landmark,
  Music2,
  MessageCircle,
} from "lucide-react";
import { Link } from "react-router-dom";

const activities = [
  {
    title: "Tìm kiếm di tích",
    detail: "Tra cứu hồ sơ theo địa phương và loại hình.",
    icon: Landmark,
    to: "/di-san/di-tich",
  },
  {
    title: "Khám phá nhạc cụ",
    detail: "Tìm hiểu nhạc cụ dân tộc và hộp trải nghiệm.",
    icon: Music2,
    to: "/nhac-cu",
  },
  {
    title: "Hỏi đáp di sản",
    detail: "Dùng ảnh của bạn để hỏi về một di tích.",
    icon: MessageCircle,
    to: "/hoi-dap",
  },
  {
    title: "Thử thách mảnh ghép",
    detail: "Chọn một vùng và thử tài hiểu biết về di sản.",
    icon: Gamepad2,
    to: "/tro-choi",
  },
];

const featured = [
  {
    name: "Tháp Rùa",
    place: "Hà Nội",
    image: "demo-thap-rua.jpg",
    slug: "thap-rua",
  },
  {
    name: "Văn Miếu",
    place: "Hà Nội",
    image: "van-mieu.jpg",
    slug: "van-mieu-quoc-tu-giam",
  },
  {
    name: "Đô thị cổ Hội An",
    place: "Quảng Nam",
    image: "hoi-an.jpg",
    slug: "do-thi-co-hoi-an",
  },
  {
    name: "Cố đô Huế",
    place: "Huế",
    image: "co-do-hue.jpg",
    slug: "quan-the-di-tich-co-do-hue",
  },
];

const steps = [
  "Chọn di tích hoặc chuẩn bị một bức ảnh.",
  "Nhập câu hỏi bạn muốn tìm hiểu.",
  "Xem câu trả lời và kiểm tra các nguồn đi kèm.",
  "Khám phá thêm qua hồ sơ di tích và bản đồ.",
];

export function HomePage() {
  return (
    <div className="public-home">
      <section className="home-hero">
        <div className="public-content">
          <h1>Âm Sắc Việt</h1>
          <p>
            Khám phá di tích, nhạc cụ dân tộc và những câu chuyện lưu giữ bản
            sắc Việt.
          </p>
          <Link className="button primary" to="/di-san/di-tich">
            Tìm kiếm di tích <ArrowRight size={17} />
          </Link>
        </div>
      </section>
      <div className="public-content">
        <section className="home-section">
          <h2>Cùng chúng tôi khám phá</h2>
          <div className="public-card-grid">
            {activities.map(({ title, detail, icon: Icon, to }) => (
              <Link className="home-activity" to={to} key={title}>
                <span>
                  <Icon size={25} aria-hidden="true" />
                </span>
                <h3>{title}</h3>
                <p>{detail}</p>
              </Link>
            ))}
          </div>
        </section>
        <section className="home-section">
          <h2>Di tích nổi bật</h2>
          <div className="public-card-grid">
            {featured.map((item) => (
              <Link
                className="home-featured"
                key={item.name}
                to={`/di-san/di-tich/${item.slug}`}
              >
                <img src={"/heritages/" + item.image} alt="" loading="lazy" />
                <div>
                  <h3>{item.name}</h3>
                  <p>{item.place}</p>
                </div>
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
        <section className="home-section">
          <h2>Quy trình trải nghiệm</h2>
          <ol className="home-steps">
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <Link className="button primary" to="/hoi-dap">
            Bắt đầu hỏi đáp <ArrowRight size={17} />
          </Link>
        </section>
      </div>
    </div>
  );
}
