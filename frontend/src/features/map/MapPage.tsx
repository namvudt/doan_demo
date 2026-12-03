import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ChevronDown,
  Layers3,
  List,
  Map,
  MapPin,
  Maximize2,
  MessageSquareText,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
} from "lucide-react";
import { useApp } from "../../app/AppContext";
import { Breadcrumb } from "../../components/Breadcrumb";
import { Button } from "../../components/Button";
import { CatalogFilters } from "../../components/CatalogFilters";
import { EmptyState } from "../../components/EmptyState";
import { usePreview } from "../../preview/PreviewProvider";
import { MapCanvas } from "../../ui/MapCanvas";
import { ResilientImage } from "../../ui/ResilientImage";
import { StatusCard } from "../../ui/Ui";
import {
  coordinateLabel,
  toHeritageDisplay,
  useHeritageCatalog,
  type HeritageDisplay,
} from "../../ui/useHeritageCatalog";
import {
  categoryLabels,
  heritageDetailPath,
} from "../heritage/heritageCatalog";
import { normalizeSearch } from "../heritage/heritageRegions";
import "./map-page.css";

export function MapPage() {
  const app = useApp();
  const preview = usePreview();
  const catalog = useHeritageCatalog();
  const isApi = app.mode === "api";
  const mapSupported =
    catalog.supported && app.capabilities?.features?.heritage_coordinates;
  const records = useMemo<HeritageDisplay[]>(
    () => (isApi ? catalog.records.map(toHeritageDisplay) : preview.heritages),
    [isApi, catalog.records, preview.heritages],
  );

  const [params, setParams] = useSearchParams();
  const [listOnly, setListOnly] = useState(false);
  const [listCollapsed, setListCollapsed] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const viewButtonRef = useRef<HTMLButtonElement>(null);
  const expandButtonRef = useRef<HTMLButtonElement>(null);

  const query = params.get("q") || "";
  const provinceParam = params.get("province");
  const category = params.get("category") || "";
  const selectedId = params.get("selected") || undefined;
  const provinces = useMemo(
    () =>
      [...new Set(records.map((item) => item.province).filter(Boolean))].sort(
        (a, b) => a.localeCompare(b, "vi"),
      ),
    [records],
  );
  const suggestedProvince =
    isApi && !selectedId && provinces.includes("Hà Nội") ? "Hà Nội" : "";
  const province =
    provinceParam === "all" ? "" : (provinceParam ?? suggestedProvince);
  const items = useMemo(() => {
    const normalized = normalizeSearch(query);
    return records.filter(
      (item) =>
        item.publicationStatus === "published" &&
        (!province || item.province === province) &&
        (!category || item.category === category) &&
        (!normalized ||
          normalizeSearch(
            `${item.name} ${item.province} ${item.address} ${item.tags.join(" ")}`,
          ).includes(normalized)),
    );
  }, [records, query, province, category]);
  const mapItems = useMemo(
    () =>
      items.flatMap((item) =>
        item.coordinates
          ? [
              {
                id: item.id,
                name: item.name,
                subtitle: item.province,
                category: item.category,
                latitude: item.coordinates.latitude,
                longitude: item.coordinates.longitude,
                coordinateVerified: item.coordinates.verified,
              },
            ]
          : [],
      ),
    [items],
  );
  const selected = items.find((item) => item.id === selectedId) || items[0];

  useEffect(() => {
    const results = resultsRef.current;
    const card = results?.querySelector('.map-result[aria-pressed="true"]');
    if (!selectedId || !results || !card?.getClientRects().length) return;
    const visible = results.getBoundingClientRect();
    const bounds = card.getBoundingClientRect();
    if (bounds.bottom > visible.bottom)
      results.scrollTop += bounds.bottom - visible.bottom + 6;
    else if (bounds.top < visible.top)
      results.scrollTop -= visible.top - bounds.top + 6;
  }, [selectedId, listOnly, listCollapsed, items]);

  // An expanded view retains the Leaflet instance and keeps focus in the dialog.
  useEffect(() => {
    if (!expanded) return;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    expandButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setExpanded(false);
      }
      const workspace = workspaceRef.current;
      if (event.key !== "Tab" || !workspace) return;
      const controls = Array.from(
        workspace.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]',
        ),
      ).filter(
        (element) =>
          element.getClientRects().length > 0 &&
          getComputedStyle(element).visibility !== "hidden" &&
          !element.closest('[inert], [hidden], [aria-hidden="true"]'),
      );
      const first = controls[0];
      const last = controls.at(-1);
      if (!workspace.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
        previousFocus.focus({ preventScroll: true });
    };
  }, [expanded]);

  const select = (id: string, fromMarker = false) => {
    const next = new URLSearchParams(window.location.search);
    next.set("selected", id);
    if (province && !next.has("province")) next.set("province", province);
    setParams(next, { replace: true });
    setDetailsOpen(fromMarker);
    if (!fromMarker && window.matchMedia("(max-width: 760px)").matches) {
      setListOnly(false);
      viewButtonRef.current?.focus({ preventScroll: true });
    }
  };

  const updateFilter = (name: string, value: string) => {
    // History can advance before React paints the previous filter change.
    const next = new URLSearchParams(window.location.search);
    if (name === "province" && !value && isApi) next.set("province", "all");
    else if (value) next.set(name, value);
    else next.delete(name);
    if (
      name !== "province" &&
      isApi &&
      next.has("selected") &&
      !next.has("province")
    )
      next.set("province", province || "all");
    next.delete("selected");
    setParams(next, { replace: true });
    setDetailsOpen(false);
  };
  const clearFilters = () => {
    setParams(isApi ? { province: "all" } : {}, { replace: true });
    setDetailsOpen(false);
  };

  return (
    <div className="page-shell site-map-page">
      <Breadcrumb to="/" label="Trang chủ" current="Bản đồ" />
      <header className="site-page-heading">
        <h1>Bản đồ di sản</h1>
        <p>Tìm địa điểm theo tên, địa phương hoặc loại hình di tích.</p>
      </header>

      {isApi && !mapSupported ? (
        app.capabilitiesError ? (
          <StatusCard
            kind="error"
            title="Không kiểm tra được kết nối bản đồ"
            action={
              <Button
                tone="secondary"
                onClick={() => void app.refreshCapabilities()}
              >
                Thử lại
              </Button>
            }
          >
            {app.capabilitiesError}
          </StatusCard>
        ) : app.capabilities ? (
          <StatusCard
            kind="warning"
            title="API chưa cung cấp catalog có tọa độ"
          />
        ) : (
          <StatusCard kind="loading" title="Đang kiểm tra kết nối bản đồ…" />
        )
      ) : (
        <>
          {catalog.error && (
            <StatusCard
              kind="error"
              title="Không tải được danh mục địa điểm"
              action={
                <Button
                  tone="secondary"
                  disabled={catalog.loading}
                  onClick={catalog.refresh}
                >
                  Thử lại
                </Button>
              }
            >
              {catalog.error}
            </StatusCard>
          )}
          {catalog.loading && !records.length ? (
            <StatusCard kind="loading" title="Đang tải địa điểm từ backend…" />
          ) : (
            (!catalog.error || records.length > 0) && (
              <div
                ref={workspaceRef}
                className={`map-page-v2 ${listCollapsed ? "is-list-collapsed" : ""} ${listOnly ? "is-list-only" : ""} ${expanded ? "is-expanded" : ""}`}
                role={expanded ? "dialog" : undefined}
                aria-modal={expanded || undefined}
                aria-label={expanded ? "Bản đồ di sản mở rộng" : undefined}
              >
                <div className="map-workspace-toolbar">
                  <span className="map-data-source">
                    {isApi
                      ? "Dữ liệu backend"
                      : "UI Preview · Dữ liệu minh họa"}
                  </span>
                  <div className="map-workspace-tools">
                    <Button
                      type="button"
                      tone="secondary"
                      className="map-collapse-button"
                      aria-label={
                        listCollapsed ? "Mở danh sách" : "Thu gọn danh sách"
                      }
                      aria-controls="map-results-panel"
                      aria-expanded={!listCollapsed}
                      disabled={listOnly}
                      onClick={() => setListCollapsed((value) => !value)}
                    >
                      {listCollapsed ? (
                        <PanelLeftOpen size={17} />
                      ) : (
                        <PanelLeftClose size={17} />
                      )}
                      <span>
                        {listCollapsed ? "Mở danh sách" : "Thu gọn danh sách"}
                      </span>
                    </Button>
                    <button
                      ref={viewButtonRef}
                      type="button"
                      className="button secondary"
                      aria-label={listOnly ? "Hiện bản đồ" : "Chỉ danh sách"}
                      aria-pressed={listOnly}
                      onClick={() => {
                        setListOnly((value) => !value);
                        setListCollapsed(false);
                      }}
                    >
                      {listOnly ? <Map size={17} /> : <List size={17} />}
                      <span>{listOnly ? "Hiện bản đồ" : "Chỉ danh sách"}</span>
                    </button>
                    <button
                      ref={expandButtonRef}
                      type="button"
                      className="button secondary map-expand-button"
                      aria-label={
                        expanded ? "Thu gọn bản đồ" : "Mở rộng bản đồ"
                      }
                      aria-pressed={expanded}
                      onClick={() => setExpanded((value) => !value)}
                    >
                      {expanded ? (
                        <Minimize2 size={17} />
                      ) : (
                        <Maximize2 size={17} />
                      )}
                      <span>{expanded ? "Thu nhỏ" : "Mở rộng"}</span>
                    </button>
                  </div>
                </div>

                <div className="map-filter-panel">
                  <CatalogFilters
                    query={query}
                    placeholder="Tên di tích hoặc địa danh"
                    searchLabel="Tìm trên bản đồ"
                    onChange={updateFilter}
                    filters={[
                      {
                        name: "province",
                        label: "Lọc địa phương",
                        all: "Mọi địa phương",
                        options: provinces.map((item) => [item, item]),
                        value: province,
                      },
                      {
                        name: "category",
                        label: "Lọc loại hình",
                        all: "Mọi loại hình",
                        options: Object.entries(categoryLabels),
                        value: category,
                      },
                    ]}
                  />
                  {(query || province || category) && (
                    <button
                      type="button"
                      className="map-clear-filters"
                      onClick={clearFilters}
                    >
                      Xóa bộ lọc
                    </button>
                  )}
                </div>

                {catalog.hasMore && (
                  <StatusCard
                    kind="info"
                    title={`Đã tải ${records.length}/${catalog.total} hồ sơ`}
                    action={
                      <Button
                        tone="secondary"
                        disabled={catalog.loading}
                        onClick={catalog.loadMore}
                      >
                        Tải thêm hồ sơ
                      </Button>
                    }
                  >
                    Bộ lọc áp dụng trên các hồ sơ đã tải.
                  </StatusCard>
                )}

                <div className="map-workspace-body">
                  <aside
                    id="map-results-panel"
                    className="map-list-panel"
                    aria-label="Danh sách địa điểm"
                    hidden={listCollapsed}
                  >
                    <div className="map-list-summary" aria-live="polite">
                      <strong>{items.length} địa điểm</strong>
                      <span>{mapItems.length} có tọa độ</span>
                    </div>
                    <div ref={resultsRef} className="map-results">
                      {items.length ? (
                        items.map((item) => (
                          <article className="map-result-card" key={item.id}>
                            <button
                              type="button"
                              aria-pressed={item.id === selected?.id}
                              className="map-result"
                              onClick={() => select(item.id)}
                            >
                              <ResilientImage
                                src={item.media[0]?.url}
                                alt=""
                                className="map-result-image"
                                retryable={false}
                              />
                              <span className="map-result-copy">
                                <strong>{item.name}</strong>
                                <small>
                                  {[
                                    categoryLabels[item.category],
                                    item.province,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </small>
                                {!item.coordinates && (
                                  <small>Chưa có tọa độ</small>
                                )}
                              </span>
                            </button>
                            {listOnly && (
                              <Link
                                to={heritageDetailPath(item)}
                                className="button ghost map-result-link"
                              >
                                Xem hồ sơ
                              </Link>
                            )}
                          </article>
                        ))
                      ) : (
                        <EmptyState
                          title="Không có kết quả"
                          icon={<Search size={23} />}
                        >
                          Thử từ khóa khác hoặc xóa bộ lọc.
                        </EmptyState>
                      )}
                    </div>
                  </aside>

                  <section
                    className="map-stage"
                    aria-label="Vị trí di sản"
                    hidden={listOnly}
                  >
                    <div className="map-surface">
                      <MapCanvas
                        items={mapItems}
                        selectedId={selected?.id}
                        focusSelected={Boolean(selectedId)}
                        visible={!listOnly && mapItems.length > 0}
                        onSelect={(id) => select(id, true)}
                        onLocationError={(message) =>
                          app.notify(message, "error")
                        }
                      />
                      {!mapItems.length && (
                        <div className="map-no-coordinates">
                          <EmptyState
                            title="Không có dữ liệu vị trí"
                            icon={<Layers3 size={27} />}
                          >
                            {items.length
                              ? "Các địa điểm trong danh sách chưa có tọa độ."
                              : "Thử thay đổi bộ lọc để tìm địa điểm có tọa độ."}
                          </EmptyState>
                        </div>
                      )}
                    </div>
                    {selected && (
                      <article
                        className="map-preview-card"
                        aria-label="Địa điểm đang chọn"
                      >
                        <div className="map-selection-copy">
                          <ResilientImage
                            src={selected.media[0]?.url}
                            alt={selected.media[0]?.alt || selected.name}
                            className="map-selection-image"
                            label={selected.name}
                            retryable={false}
                          />
                          <div className="map-selection-text">
                            <p>
                              <MapPin size={14} aria-hidden="true" />{" "}
                              {selected.province || "Chưa có địa phương"}
                              {!selected.coordinates && " · Chưa có tọa độ"}
                            </p>
                            <h2>{selected.name}</h2>
                          </div>
                          <Button
                            type="button"
                            tone="ghost"
                            className="map-detail-toggle"
                            aria-label={
                              detailsOpen
                                ? "Thu gọn thông tin địa điểm"
                                : "Mở rộng thông tin địa điểm"
                            }
                            aria-controls="map-selection-details"
                            aria-expanded={detailsOpen}
                            onClick={() => setDetailsOpen((value) => !value)}
                          >
                            <ChevronDown size={19} aria-hidden="true" />
                          </Button>
                        </div>
                        <div className="map-preview-actions">
                          <Link
                            to={heritageDetailPath(selected)}
                            className="button primary"
                          >
                            Xem hồ sơ
                          </Link>
                          <Link
                            to={`/hoi-dap?${new URLSearchParams({ heritage: selected.id })}`}
                            className="button secondary"
                          >
                            <MessageSquareText size={16} /> Hỏi về di sản
                          </Link>
                        </div>
                        <div
                          id="map-selection-details"
                          className="map-selection-details"
                          hidden={!detailsOpen}
                        >
                          <p>{selected.introduction}</p>
                          <span>{coordinateLabel(selected)}</span>
                        </div>
                      </article>
                    )}
                  </section>
                </div>
              </div>
            )
          )}
        </>
      )}
    </div>
  );
}
