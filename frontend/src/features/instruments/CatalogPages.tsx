import { Box, Music2, Search } from "lucide-react";
import {
  Link,
  useLocation,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { Breadcrumb } from "../../components/Breadcrumb";
import { CatalogFilters } from "../../components/CatalogFilters";
import { EmptyState } from "../../components/EmptyState";
import { normalizeSearch } from "../heritage/heritageRegions";

const instruments = [
  {
    slug: "dan-bau",
    name: "Đàn Bầu",
    type: "mot-day",
    typeLabel: "Đàn một dây",
    description:
      "Đàn bầu có một dây. Người chơi gảy dây và dùng cần đàn để thay đổi cao độ, tạo nên tiếng ngân và những nét luyến đặc trưng.",
    price: 100_000,
  },
  {
    slug: "dan-nguyet",
    name: "Đàn Nguyệt",
    type: "hai-day",
    typeLabel: "Đàn hai dây",
    description:
      "Đàn nguyệt có thân tròn như mặt trăng và cần dài. Người chơi gảy dây để tạo âm, đồng thời nhấn và luyến trên cần đàn.",
    price: 100_000,
  },
];

const types = instruments.map(
  ({ type, typeLabel }) => [type, typeLabel] as const,
);
const money = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
});
const photo = (slug: string) => `/am-sac-viet/${slug}.png`;

export function CatalogPage() {
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  const shop = pathname === "/cua-hang";
  const query = params.get("q") || "";
  const type = params.get("loai") || "";
  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }
  const shown = instruments.filter(
    (item) =>
      (!type || item.type === type) &&
      normalizeSearch(
        `${item.name} ${item.typeLabel}${shop ? " hộp trải nghiệm box" : ""}`,
      ).includes(normalizeSearch(query)),
  );

  return (
    <div className="page-shell instrument-page">
      <Breadcrumb
        to="/"
        label="Trang chủ"
        current={shop ? "Cửa hàng" : "Nhạc cụ"}
      />
      <header className="instrument-hero">
        <h1>
          Hộp trải nghiệm
          <br />
          nhạc cụ dân tộc
        </h1>
        <p>
          Khám phá hình dáng, cấu tạo và nét riêng của nhạc cụ truyền thống Việt
          Nam.
        </p>
      </header>
      <nav className="catalog-tabs" aria-label="Danh mục sản phẩm">
        <Link
          className={`button ${shop ? "primary" : "secondary"}`}
          aria-current={shop ? "page" : undefined}
          to={{ pathname: "/cua-hang", search: params.toString() }}
        >
          Cửa hàng
        </Link>
        <Link
          className={`button ${shop ? "secondary" : "primary"}`}
          aria-current={!shop ? "page" : undefined}
          to={{ pathname: "/nhac-cu", search: params.toString() }}
        >
          Nhạc cụ
        </Link>
      </nav>
      <CatalogFilters
        query={query}
        placeholder="Tìm nhạc cụ hoặc hộp trải nghiệm"
        filters={[
          {
            name: "loai",
            label: "Loại nhạc cụ",
            value: type,
            all: "Tất cả nhạc cụ",
            options: types,
          },
        ]}
        onChange={update}
      />
      {shop && (
        <p className="catalog-demo-note">
          Sản phẩm và giá minh họa. Liên hệ để hỏi về tình trạng bán.
        </p>
      )}
      {shown.length ? (
        <div className="public-card-grid">
          {shown.map((item) => {
            const link = `/${shop ? "cua-hang/hop-" : "nhac-cu/"}${item.slug}`;
            return (
              <article className="instrument-card" key={item.slug}>
                <Link to={link}>
                  <img src={photo(item.slug)} alt={item.name} loading="lazy" />
                  <h2>
                    {shop ? "Hộp trải nghiệm " : ""}
                    {item.name}
                  </h2>
                </Link>
                {shop && (
                  <div className="instrument-card-actions">
                    <strong>{money.format(item.price)}</strong>
                    <Link className="button primary compact" to={link}>
                      Mua ngay
                    </Link>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title="Không có kết quả phù hợp"
          icon={<Search size={24} />}
        >
          Thử một từ khóa khác hoặc đổi loại nhạc cụ.
        </EmptyState>
      )}
    </div>
  );
}

function CatalogDetail({ shop }: { shop: boolean }) {
  const { slug } = useParams();
  const item = instruments.find(
    (entry) => (shop ? `hop-${entry.slug}` : entry.slug) === slug,
  );
  const list = shop ? "/cua-hang" : "/nhac-cu";
  if (!item) {
    return (
      <div className="page-shell narrow-page">
        <EmptyState
          title={
            shop ? "Không tìm thấy hộp trải nghiệm" : "Không tìm thấy nhạc cụ"
          }
        >
          <Link className="button secondary" to={list}>
            Về danh mục
          </Link>
        </EmptyState>
      </div>
    );
  }
  const title = shop ? `Hộp trải nghiệm ${item.name}` : item.name;
  const contact = `mailto:disanviet@gmail.com?subject=${encodeURIComponent(`Hỏi mua ${title}`)}`;
  return (
    <div className="page-shell instrument-page">
      <Breadcrumb
        to={list}
        label={shop ? "Cửa hàng" : "Nhạc cụ"}
        current={title}
      />
      <section className="instrument-detail">
        <div>
          <p className="eyebrow">{item.typeLabel}</p>
          <h1>{title}</h1>
          <p>{item.description}</p>
          {shop ? (
            <>
              <strong className="instrument-price">
                {money.format(item.price)}
              </strong>
              <p>Giá minh họa. Liên hệ để xác nhận sản phẩm và cách đặt mua.</p>
              <a className="button primary" href={contact}>
                Liên hệ mua
              </a>
            </>
          ) : (
            <div className="instrument-detail-callout">
              <h2>
                <Music2 size={21} /> Khám phá {item.name}
              </h2>
              <Link
                className="button primary"
                to={`/cua-hang/hop-${item.slug}`}
              >
                <Box size={18} /> Xem hộp trải nghiệm
              </Link>
            </div>
          )}
        </div>
        <img src={photo(item.slug)} alt={item.name} />
      </section>
    </div>
  );
}

export function InstrumentDetailPage() {
  return <CatalogDetail shop={false} />;
}

export function BoxDetailPage() {
  return <CatalogDetail shop />;
}
