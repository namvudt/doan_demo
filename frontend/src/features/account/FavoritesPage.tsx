import { Link } from "react-router-dom";
import { BookHeart, Heart, MessageSquareText } from "lucide-react";
import { useApp } from "../../app/AppContext";
import { usePreview } from "../../preview/PreviewProvider";
import { Button } from "../../components/Button";
import { Breadcrumb } from "../../components/Breadcrumb";
import { EmptyState } from "../../components/EmptyState";
import { StatusCard } from "../../ui/Ui";
import { toHeritageDisplay } from "../../ui/useHeritageCatalog";
import { HeritageCard } from "../heritage/HeritagePages";

import { SaveAnswerButton } from "../heritage-qa/components/SaveAnswerButton";
import { executionLabels } from "../heritage-qa/runLabels";

export function FavoritesPage() {
  const app = useApp();
  const preview = usePreview();
  const isPreview = app.mode === "preview";
  const identity = isPreview ? preview.currentUser : app.account;
  const favorites = isPreview
    ? preview.favoriteHeritages
    : app.heritageFavorites.map(({ heritage }) => toHeritageDisplay(heritage));
  const pending =
    !isPreview &&
    ((!app.capabilities && !app.capabilitiesError) ||
      app.heritageFavoritesLoading);
  const error =
    !isPreview && (app.capabilitiesError || app.heritageFavoritesError);

  return (
    <div className="page-shell public-catalog site-collection">
      <Breadcrumb to="/" label="Trang chủ" current="Mục đã lưu" />
      <header className="site-page-heading">
        <h1>Mục đã lưu</h1>
        <p>
          Di tích yêu thích và những câu hỏi bạn muốn xem lại.
          {isPreview && " · UI Preview"}
        </p>
      </header>
      <section className="collection-section" aria-labelledby="saved-places">
        <h2 id="saved-places">
          <Heart size={22} /> Di tích yêu thích
        </h2>
        {pending ? (
          <StatusCard kind="loading" title="Đang tải bộ sưu tập…" />
        ) : error ? (
          <StatusCard kind="error" title="Không tải được bộ sưu tập">
            {error}
            <Button
              tone="secondary"
              onClick={() =>
                void (app.capabilitiesError
                  ? app.refreshCapabilities()
                  : app.refreshHeritageFavorites())
              }
            >
              Thử lại
            </Button>
          </StatusCard>
        ) : !isPreview && !app.capabilities?.features?.heritage_favorites ? (
          <StatusCard kind="warning" title="Backend chưa hỗ trợ lưu di tích" />
        ) : favorites.length ? (
          <section className="heritage-grid" aria-label="Di tích đã lưu">
            {favorites.map((item) => (
              <HeritageCard key={item.id} item={item} collection />
            ))}
          </section>
        ) : (
          <EmptyState
            title={
              identity
                ? "Chưa có di tích yêu thích"
                : "Đăng nhập để xem bộ sưu tập"
            }
            icon={<Heart size={28} />}
            action={
              <div className="button-row">
                <Link className="button primary" to="/di-san/di-tich">
                  Khám phá di tích
                </Link>
                {!identity && (
                  <Link
                    className="button secondary"
                    to="/dang-nhap"
                    state={{ from: "/bo-suu-tap" }}
                  >
                    Đăng nhập
                  </Link>
                )}
              </div>
            }
          >
            {identity
              ? "Bạn có thể lưu di tích từ danh sách hoặc trang chi tiết."
              : "Các di tích yêu thích được lưu theo tài khoản."}
          </EmptyState>
        )}
      </section>
      {!isPreview && (
        <section className="collection-section" aria-labelledby="saved-answers">
          <h2 id="saved-answers">
            <MessageSquareText size={22} /> Câu hỏi đã lưu
          </h2>
          {app.savedRunsLoading ? (
            <StatusCard kind="loading" title="Đang tải câu hỏi đã lưu…" />
          ) : app.savedRunsError ? (
            <StatusCard kind="error" title="Không tải được câu hỏi đã lưu">
              {app.savedRunsError}{" "}
              <Button tone="secondary" onClick={app.refreshSavedRuns}>
                Thử lại
              </Button>
            </StatusCard>
          ) : app.savedRuns.length ? (
            <div className="saved-list">
              {app.savedRuns.map((run) => (
                <article key={run.run_id}>
                  <div className="saved-icon">
                    <MessageSquareText size={19} />
                  </div>
                  <div>
                    <Link to={`/chat/runs/${run.run_id}`}>
                      <strong>{run.question}</strong>
                    </Link>
                    <p>
                      {executionLabels[run.execution_status]} ·{" "}
                      {new Date(run.created_at).toLocaleString("vi-VN")}
                    </p>
                  </div>
                  <SaveAnswerButton runId={run.run_id} saved />
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<BookHeart size={27} />}
              title="Chưa có câu hỏi đã lưu"
              action={
                <Link className="button secondary" to="/hoi-dap">
                  Mở hỏi đáp
                </Link>
              }
            >
              Chọn “Lưu câu hỏi” trên một kết quả để đọc lại tại đây.
            </EmptyState>
          )}
        </section>
      )}
    </div>
  );
}
