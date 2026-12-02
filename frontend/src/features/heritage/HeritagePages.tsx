import { Breadcrumb } from "../../components/Breadcrumb";
import { useMemo, useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowRight,
  Heart,
  ImageOff,
  Landmark,
  MapPin,
  MessageSquareText,
  Search,
  ShieldAlert,
} from "lucide-react";
import { useApp } from "../../app/AppContext";
import { usePreview } from "../../preview/PreviewProvider";
import { Button } from "../../components/Button";
import { CatalogFilters } from "../../components/CatalogFilters";
import { EmptyState } from "../../components/EmptyState";
import { Badge, StatusCard } from "../../ui/Ui";
import { ResilientImage } from "../../ui/ResilientImage";
import {
  coordinateLabel,
  toHeritageDisplay,
  useHeritageCatalog,
  useHeritageRecord,
  type HeritageDisplay,
} from "../../ui/useHeritageCatalog";
import {
  heritageRegion,
  normalizeSearch,
  regionLabels,
} from "./heritageRegions";

const categoryLabels: Record<string, string> = {
  monument: "Di tích lịch sử",
  temple: "Tín ngưỡng · tôn giáo",
  museum: "Bảo tàng",
  archaeology: "Khảo cổ",
};

function FavoriteButton({
  id,
  text = false,
  publicSite = false,
  collection = false,
}: {
  id: string;
  text?: boolean;
  publicSite?: boolean;
  collection?: boolean;
}) {
  const app = useApp();
  const preview = usePreview();
  const navigate = useNavigate();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const isPreview = app.mode === "preview";
  const saved = isPreview
    ? preview.favoriteHeritageIds.includes(id)
    : app.heritageFavorites.some((item) => item.heritage_id === id);
  if (!isPreview && !app.capabilities?.features?.heritage_favorites)
    return null;
  const label = collection
    ? "Bỏ lưu"
    : saved
      ? "Đã yêu thích"
      : publicSite
        ? "Lưu yêu thích"
        : "Yêu thích";
  const toggle = async () => {
    if (isPreview ? !preview.isAuthenticated : !app.account) {
      navigate(publicSite ? "/dang-nhap" : "/login", {
        state: { from: location.pathname + location.search },
      });
      return;
    }
    if (isPreview) {
      preview.toggleFavorite(id);
      return;
    }
    setBusy(true);
    try {
      await app.setHeritageFavorite(id, !saved);
    } catch (reason) {
      app.notify(
        reason instanceof Error ? reason.message : "Không lưu được di sản.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      className={text ? "button ghost" : saved ? "favorite active" : "favorite"}
      disabled={busy || app.heritageFavoritesLoading}
      aria-label={text ? undefined : saved ? "Bỏ yêu thích" : "Thêm yêu thích"}
      aria-pressed={collection ? undefined : saved}
      onClick={() => void toggle()}
    >
      <Heart size={17} fill={saved ? "currentColor" : "none"} />
      {text ? label : null}
    </button>
  );
}

function HeritageImage({
  item,
  detail = false,
}: {
  item: HeritageDisplay;
  detail?: boolean;
}) {
  const media = item.media[0];
  return (
    <ResilientImage
      src={media?.url}
      alt={media?.alt || `Tư liệu về ${item.name}`}
      label={item.name}
      loading={detail ? "eager" : "lazy"}
      retryable={detail}
    />
  );
}

export function HeritageCard({
  item,
  publicSite = false,
  collection = false,
}: {
  item: HeritageDisplay;
  publicSite?: boolean;
  collection?: boolean;
}) {
  const link = publicSite
    ? `/di-san/di-tich/${encodeURIComponent(item.slug)}`
    : `/heritages/${item.id}`;
  const region = heritageRegion(item.province);
  return (
    <article className="heritage-card">
      <Link to={link} className="heritage-card-image">
        <HeritageImage item={item} />
        {!publicSite && item.illustrative && (
          <Badge tone="gold">Minh họa</Badge>
        )}
      </Link>
      <div className="heritage-card-body">
        <div className="card-meta">
          <span>{categoryLabels[item.category] || item.category}</span>
          {!publicSite && (
            <>
              <span>·</span>
              <span>{item.province}</span>
            </>
          )}
        </div>
        <Link to={link}>
          <h2>{item.name}</h2>
        </Link>
        {publicSite ? (
          <p className="site-card-location">
            <MapPin size={15} />
            {item.province}
            {region && ` · ${regionLabels[region]}`}
          </p>
        ) : (
          <p>{item.introduction}</p>
        )}
        <div className="card-actions">
          <Link to={link}>
            {publicSite ? "Xem chi tiết" : "Xem hồ sơ"} <ArrowRight size={14} />
          </Link>
          <FavoriteButton
            id={item.id}
            text={publicSite}
            publicSite={publicSite}
            collection={collection}
          />
        </div>
      </div>
    </article>
  );
}

export function HeritagesPage() {
  const app = useApp();
  const preview = usePreview();
  const publicSite = useLocation().pathname.startsWith("/di-san");
  const catalog = useHeritageCatalog();
  const records = useMemo<HeritageDisplay[]>(
    () =>
      app.mode === "api"
        ? catalog.records.map(toHeritageDisplay)
        : preview.heritages,
    [app.mode, catalog.records, preview.heritages],
  );
  const [params, setParams] = useSearchParams();
  const query = params.get("q") || "";
  const province = params.get("province") || "";
  const category = params.get("category") || "";
  const region = params.get("region") || "";
  const provinces = useMemo(
    () => [...new Set(records.map((item) => item.province))].sort(),
    [records],
  );
  const filtered = useMemo(() => {
    const normalized = normalizeSearch(query);
    return records.filter((item) => {
      if (item.publicationStatus !== "published") return false;
      if (province && item.province !== province) return false;
      if (category && item.category !== category) return false;
      if (region && heritageRegion(item.province) !== region) return false;
      return (
        !normalized ||
        normalizeSearch(
          `${item.name} ${item.province} ${item.address} ${item.tags.join(" ")}`,
        ).includes(normalized)
      );
    });
  }, [records, query, province, category, region]);

  const update = (name: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  };

  return (
    <div
      className={`page-shell public-catalog${publicSite ? " site-heritage-search" : ""}`}
    >
      <Breadcrumb to="/" label="Trang chủ" current="Tìm kiếm di tích" />
      <header className="page-heading library-heading">
        <div>
          <span className="eyebrow">DI SẢN VIỆT NAM</span>
          <h1>Tìm kiếm di tích</h1>
          <p>
            Tra cứu các di tích lịch sử, văn hóa và kiến trúc trên khắp Việt
            Nam.
          </p>
          {!publicSite && (
            <Link
              to={{
                pathname: "/map",
                search: params.toString() ? "?" + params.toString() : "",
              }}
              className="button secondary"
            >
              <MapPin size={16} /> Xem bản đồ
            </Link>
          )}
        </div>
        <figure className="catalog-cover">
          <img
            src="/heritages/demo-thap-rua.jpg"
            alt="Tháp Rùa trên hồ Hoàn Kiếm"
          />
          <figcaption>Tháp Rùa, Hà Nội</figcaption>
        </figure>
      </header>

      {app.mode === "api" && !catalog.supported ? (
        <section className="api-catalog-state">
          <StatusCard
            kind={
              app.capabilitiesError
                ? "error"
                : app.capabilities
                  ? "warning"
                  : "loading"
            }
            title={
              app.capabilitiesError
                ? "Không kiểm tra được kết nối catalog"
                : app.capabilities
                  ? "Backend chưa cung cấp catalog di sản"
                  : "Đang kiểm tra catalog di sản…"
            }
          >
            {app.capabilitiesError ||
              "Bạn có thể dùng sample ảnh từ backend để bắt đầu hỏi đáp với AI."}
          </StatusCard>
          <div className="section-head">
            <div>
              <span className="eyebrow">SAMPLE ẢNH TỪ API</span>
              <h2>Chọn ảnh để hỏi</h2>
            </div>
            <Button tone="secondary" onClick={app.refreshApiSamples}>
              Tải lại
            </Button>
          </div>
          {app.apiSamplesLoading ? (
            <StatusCard kind="loading" title="Đang tải danh sách sample…" />
          ) : app.apiSamplesError ? (
            <StatusCard kind="error" title="Không tải được sample">
              {app.apiSamplesError}
            </StatusCard>
          ) : app.apiSamples.length ? (
            <div className="sample-grid">
              {app.apiSamples.map((sample) => (
                <article className="sample-card" key={sample.sample_id}>
                  <div className="sample-icon">
                    <Landmark size={22} />
                  </div>
                  <div>
                    <strong>{sample.title}</strong>
                    <small>ID: {sample.sample_id}</small>
                  </div>
                  <Link
                    to={`/chat?sample=${encodeURIComponent(sample.sample_id)}`}
                    className="button secondary compact"
                  >
                    Dùng sample
                  </Link>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              title="Backend chưa cung cấp sample"
              icon={<ImageOff size={27} />}
            >
              Bạn vẫn có thể tải ảnh của mình trong trang Hỏi đáp.
            </EmptyState>
          )}
        </section>
      ) : (
        <>
          {app.mode === "api" && !publicSite && (
            <div className="section-head">
              <Badge tone="green">Dữ liệu backend</Badge>
              <Button
                tone="ghost"
                disabled={catalog.loading}
                onClick={catalog.refresh}
              >
                Tải lại dữ liệu
              </Button>
            </div>
          )}
          {catalog.error && (
            <StatusCard kind="error" title="Không tải được catalog di sản">
              {catalog.error}{" "}
              {publicSite && (
                <Button tone="secondary" onClick={catalog.refresh}>
                  Thử lại
                </Button>
              )}
            </StatusCard>
          )}
          {app.mode === "api" && catalog.hasMore && (
            <StatusCard
              kind="warning"
              title={`Đang hiển thị ${records.length}/${catalog.total} hồ sơ`}
            >
              Bộ lọc áp dụng trên các hồ sơ đã tải.{" "}
              <Button
                tone="secondary"
                disabled={catalog.loading}
                onClick={catalog.loadMore}
              >
                Tải thêm hồ sơ
              </Button>
            </StatusCard>
          )}
          {publicSite ? (
            <CatalogFilters
              query={query}
              placeholder="Tên di tích hoặc địa danh"
              onChange={update}
              filters={[
                {
                  name: "region",
                  label: "Khu vực",
                  all: "Tất cả khu vực",
                  options: Object.entries(regionLabels),
                  value: region,
                },
                {
                  name: "category",
                  label: "Loại di tích",
                  all: "Tất cả loại di tích",
                  options: Object.entries(categoryLabels),
                  value: category,
                },
              ]}
            />
          ) : (
            <form
              className="filter-bar"
              aria-label="Bộ lọc di sản"
              onSubmit={(event) => {
                event.preventDefault();
                update("q", query.trim());
              }}
            >
              <label className="search-field">
                <Search size={18} />
                <span className="sr-only">Tìm di sản</span>
                <input
                  value={query}
                  onChange={(e) => update("q", e.target.value)}
                  placeholder="Tìm theo tên, địa phương, từ khóa…"
                />
              </label>
              <Button type="submit">Tìm kiếm</Button>
              <label>
                <span className="sr-only">Địa phương</span>
                <select
                  value={province}
                  onChange={(e) => update("province", e.target.value)}
                >
                  <option value="">Tất cả địa phương</option>
                  {provinces.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="sr-only">Loại hình</span>
                <select
                  value={category}
                  onChange={(e) => update("category", e.target.value)}
                >
                  <option value="">Tất cả loại hình</option>
                  {Object.entries(categoryLabels).map(([value, label]) => (
                    <option value={value} key={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </form>
          )}
          <div className="catalog-results-heading">
            <h2>Kết quả tìm kiếm</h2>
            <span className="result-count">
              {filtered.length} {publicSite ? "di tích" : "hồ sơ"}
              {app.mode === "preview"
                ? " minh họa"
                : publicSite
                  ? ""
                  : " từ backend"}
            </span>
          </div>
          {catalog.loading && !records.length ? (
            <StatusCard kind="loading" title="Đang tải hồ sơ di sản…" />
          ) : filtered.length ? (
            <section className="heritage-grid">
              {filtered.map((item) => (
                <HeritageCard
                  item={item}
                  publicSite={publicSite}
                  key={item.id}
                />
              ))}
            </section>
          ) : !catalog.error ? (
            <EmptyState
              title="Không có kết quả phù hợp"
              icon={<Search size={27} />}
            >
              Thử bỏ bớt bộ lọc hoặc dùng từ khóa khác.
            </EmptyState>
          ) : null}
        </>
      )}
    </div>
  );
}

export function HeritageDetailPage() {
  const app = useApp();
  const preview = usePreview();
  const { heritageId, slug } = useParams();
  const publicSite = Boolean(slug);
  const catalogPath = publicSite ? "/di-san/di-tich" : "/heritages";
  const navigate = useNavigate();
  const catalog = useHeritageRecord(
    slug || heritageId,
    publicSite ? "slug" : "id",
  );
  if (app.mode === "api" && !catalog.supported) {
    return (
      <div className="page-shell narrow-page">
        <StatusCard
          kind={
            app.capabilitiesError
              ? "error"
              : app.capabilities
                ? "warning"
                : "loading"
          }
          title={
            app.capabilitiesError
              ? "Không kiểm tra được kết nối catalog"
              : app.capabilities
                ? "Backend chưa cung cấp catalog di sản"
                : "Đang kiểm tra catalog di sản…"
          }
        >
          {app.capabilitiesError} <Link to={catalogPath}>Về thư viện</Link>.
        </StatusCard>
      </div>
    );
  }
  if (app.mode === "api" && catalog.loading)
    return (
      <div className="page-shell narrow-page">
        <StatusCard kind="loading" title="Đang tải hồ sơ di sản…" />
      </div>
    );
  if (app.mode === "api" && catalog.error)
    return (
      <div className="page-shell narrow-page">
        <StatusCard kind="error" title="Không tải được hồ sơ di sản">
          {catalog.error}{" "}
          <Button tone="secondary" onClick={catalog.refresh}>
            Thử lại
          </Button>{" "}
          <Link to={catalogPath}>Về thư viện</Link>
        </StatusCard>
      </div>
    );
  const item: HeritageDisplay | undefined =
    app.mode === "api"
      ? catalog.record && toHeritageDisplay(catalog.record)
      : preview.heritages.find((heritage) =>
          publicSite ? heritage.slug === slug : heritage.id === heritageId,
        );
  if (!item)
    return (
      <div className="page-shell">
        <EmptyState title="Không tìm thấy hồ sơ" icon={<Landmark size={28} />}>
          Hồ sơ có thể đã bị xóa hoặc chưa được công bố.{" "}
          <Link to={catalogPath}>Về thư viện</Link>.
        </EmptyState>
      </div>
    );
  const sources =
    app.mode === "api"
      ? (catalog.record?.information_sources || []).map((source) => ({
          ...source,
          id: source.source_id,
        }))
      : preview.contentSources.filter((source) =>
          item.sourceIds.includes(source.id),
        );
  return (
    <div className="detail-page page-shell">
      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <Link to={catalogPath}>Di sản</Link>
        <span>/</span>
        <span>{item.name}</span>
      </nav>
      <header className="detail-hero">
        <div className="detail-image">
          <HeritageImage item={item} detail />
          <span className="image-caption">
            {app.mode === "preview"
              ? "Ảnh minh họa trong UI Preview"
              : "Ảnh từ backend"}
            {item.media[0] && !item.media[0].verified
              ? " · chưa xác minh tư liệu"
              : ""}
          </span>
        </div>
        <div className="detail-intro">
          <div className="detail-badges">
            {app.mode === "api" && <Badge tone="green">Dữ liệu backend</Badge>}
            {item.illustrative && <Badge tone="gold">Dữ liệu minh họa</Badge>}
            <Badge>{categoryLabels[item.category] || item.category}</Badge>
          </div>
          <h1>{item.name}</h1>
          <p className="detail-lead">{item.introduction}</p>
          <dl className="detail-facts">
            <div>
              <dt>Địa phương</dt>
              <dd>{item.province}</dd>
            </div>
            {item.address && (
              <div>
                <dt>Địa chỉ</dt>
                <dd>{item.address}</dd>
              </div>
            )}
            {item.period && (
              <div>
                <dt>Giai đoạn</dt>
                <dd>{item.period}</dd>
              </div>
            )}
          </dl>
          <div className="detail-actions">
            <Button
              onClick={() =>
                navigate(
                  `${publicSite ? "/hoi-dap" : "/chat"}?heritage=${encodeURIComponent(item.id)}`,
                )
              }
            >
              <MessageSquareText size={16} /> Hỏi về di sản
            </Button>
            {item.coordinates && (
              <Button
                tone="secondary"
                onClick={() =>
                  navigate(`/map?selected=${encodeURIComponent(item.id)}`)
                }
              >
                <MapPin size={16} /> Mở trên bản đồ
              </Button>
            )}
            <FavoriteButton id={item.id} text publicSite={publicSite} />
          </div>
        </div>
      </header>
      {item.media[0] && (
        <p className="image-attribution">
          <span>{item.media[0].caption}</span>
          {app.mode === "preview" && (
            <a
              href="/heritages/credits.html"
              target="_blank"
              rel="noopener noreferrer"
            >
              Nguồn ảnh & giấy phép
            </a>
          )}
        </p>
      )}
      <div className="detail-columns">
        <article className="prose-panel">
          <section>
            <span className="eyebrow">CÂU CHUYỆN</span>
            <h2>Thông tin lịch sử</h2>
            {item.history ? (
              <p>{item.history}</p>
            ) : (
              <p className="muted">Chưa có nội dung lịch sử trong bản ghi.</p>
            )}
          </section>
          <section>
            <span className="eyebrow">GIÁ TRỊ</span>
            <h2>Văn hóa và cộng đồng</h2>
            {item.culturalValue ? (
              <p>{item.culturalValue}</p>
            ) : (
              <p className="muted">Chưa có nội dung văn hóa trong bản ghi.</p>
            )}
          </section>
        </article>
        <aside className="detail-side">
          <section className="panel">
            <h2>Vị trí</h2>
            {item.coordinates ? (
              <>
                <p>
                  <MapPin size={15} /> {item.coordinates.latitude.toFixed(5)},{" "}
                  {item.coordinates.longitude.toFixed(5)}
                </p>
                <Badge tone={item.coordinates.verified ? "green" : "gold"}>
                  {coordinateLabel(item)}
                </Badge>
                <small>{item.coordinates.verificationNote}</small>
              </>
            ) : (
              <p className="muted">Bản ghi không có tọa độ.</p>
            )}
          </section>
          <section className="panel">
            <h2>Nguồn thông tin</h2>
            {sources.length ? (
              <ul className="source-list">
                {sources.map((source) => (
                  <li key={source.id}>
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {source.title}
                    </a>
                    <small>
                      {source.publisher} ·{" "}
                      {source.verified
                        ? "đã xác minh metadata"
                        : "chưa xác minh"}
                    </small>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Chưa liên kết nguồn metadata.</p>
            )}
            <p className="small warning-copy">
              <ShieldAlert size={14} /> Metadata nguồn không đồng nghĩa đã được
              ingest vào RAG.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
