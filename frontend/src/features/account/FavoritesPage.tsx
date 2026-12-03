import { Link, useLocation } from "react-router-dom";
import { BookHeart, Heart, MessageSquareText, RefreshCw } from "lucide-react";
import { useApp } from "../../app/AppContext";
import { Breadcrumb } from "../../components/Breadcrumb";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { usePreview } from "../../preview/PreviewProvider";
import { StatusCard } from "../../ui/Ui";
import { toHeritageDisplay } from "../../ui/useHeritageCatalog";
import { RunBookmarkButton } from "../heritage-qa/components/RunBookmarkButton";
import { heritageAnswerUrl } from "../heritage-qa/publicQuestions";
import { executionLabels, resultLabels } from "../heritage-qa/runLabels";
import { heritageCatalogPath } from "../heritage/heritageCatalog";
import { HeritageCard } from "../heritage/HeritagePages";
import "./account.css";

export function FavoritesPage() {
  const app = useApp();
  const preview = usePreview();
  const { pathname, search } = useLocation();
  const returnTo = { from: pathname + search };
  const isPreview = app.mode === "preview";
  const identity = isPreview ? preview.currentUser : app.account;
  const favorites = isPreview
    ? preview.favoriteHeritages
    : app.heritageFavorites.map(({ heritage }) => toHeritageDisplay(heritage));
  const favoritesSupported = app.capabilities?.features?.heritage_favorites;
  const favoritesError = app.capabilitiesError || app.heritageFavoritesError;
  const refreshFavorites = () =>
    void (app.capabilitiesError
      ? app.refreshCapabilities()
      : app.refreshHeritageFavorites());

  return (
    <div className="page-shell public-catalog site-collection site-saved">
      <Breadcrumb to="/" label="Trang chủ" current="Bộ sưu tập" />
      <header className="site-page-heading account-heading">
        <h1>Bộ sưu tập của bạn</h1>
        <p>
          {isPreview
            ? "Các mục đã lưu trong UI Preview."
            : "Mở lại những di sản và câu trả lời bạn đã lưu."}
        </p>
      </header>

      <div className="collection-sections">
        <section aria-labelledby="favorite-places">
          <div className="catalog-results-heading collection-heading">
            <h2 id="favorite-places">Di sản yêu thích</h2>
            {!isPreview &&
              identity &&
              favoritesSupported &&
              !favoritesError && (
                <Button
                  tone="secondary"
                  aria-label="Tải lại di sản yêu thích"
                  disabled={app.heritageFavoritesLoading}
                  onClick={refreshFavorites}
                >
                  <RefreshCw size={15} /> Tải lại
                </Button>
              )}
          </div>
          {!isPreview && favoritesError ? (
            <StatusCard
              kind="error"
              title="Không tải được di sản yêu thích"
              action={
                <Button tone="secondary" onClick={refreshFavorites}>
                  Thử lại
                </Button>
              }
            >
              {favoritesError}
            </StatusCard>
          ) : !isPreview &&
            (!app.capabilities || app.heritageFavoritesLoading) ? (
            <StatusCard kind="loading" title="Đang tải di sản yêu thích…" />
          ) : !isPreview && !favoritesSupported ? (
            <StatusCard kind="warning" title="API chưa hỗ trợ lưu di sản" />
          ) : identity && favorites.length ? (
            <div className="heritage-grid">
              {favorites.map((item) => (
                <HeritageCard key={item.id} item={item} collection />
              ))}
            </div>
          ) : (
            <EmptyState
              title={
                identity
                  ? "Chưa có di sản yêu thích"
                  : "Đăng nhập để xem di sản yêu thích"
              }
              icon={<Heart size={27} />}
              action={
                <div className="button-row">
                  <Link className="button primary" to={heritageCatalogPath}>
                    Khám phá di tích
                  </Link>
                  {!identity && (
                    <Link
                      className="button secondary"
                      to="/dang-nhap"
                      state={returnTo}
                    >
                      Đăng nhập
                    </Link>
                  )}
                </div>
              }
            >
              {identity
                ? "Lưu di sản từ danh sách hoặc trang chi tiết để mở lại ở đây."
                : "Di sản yêu thích được lưu theo tài khoản."}
            </EmptyState>
          )}
        </section>

        <section aria-labelledby="saved-answers">
          <div className="catalog-results-heading collection-heading">
            <h2 id="saved-answers">Kết quả hỏi đáp đã lưu</h2>
            {!isPreview && app.apiSession && !app.savedRunsError && (
              <Button
                tone="secondary"
                aria-label="Tải lại kết quả hỏi đáp"
                disabled={app.savedRunsLoading}
                onClick={() => void app.refreshSavedRuns()}
              >
                <RefreshCw size={15} /> Tải lại
              </Button>
            )}
          </div>
          {isPreview ? (
            <EmptyState
              title="Chưa có kết quả được lưu"
              icon={<BookHeart size={27} />}
            >
              Tính năng lưu kết quả hỏi đáp có trong chế độ API.
            </EmptyState>
          ) : !app.apiSession ? (
            <EmptyState
              title="Cần phiên đăng nhập để xem kết quả"
              icon={<BookHeart size={27} />}
              action={
                <Link
                  className="button primary"
                  to="/dang-nhap"
                  state={returnTo}
                >
                  Đăng nhập
                </Link>
              }
            >
              Mục này hiển thị kết quả đã lưu của tài khoản hoặc phiên khách
              hiện tại.
            </EmptyState>
          ) : app.savedRunsError ? (
            <StatusCard
              kind="error"
              title="Không tải được kết quả hỏi đáp"
              action={
                <Button
                  tone="secondary"
                  onClick={() => void app.refreshSavedRuns()}
                >
                  Thử lại
                </Button>
              }
            >
              {app.savedRunsError}
            </StatusCard>
          ) : app.savedRunsLoading && !app.savedRuns.length ? (
            <StatusCard kind="loading" title="Đang tải kết quả hỏi đáp…" />
          ) : app.savedRuns.length ? (
            <div
              className="collection-answer-grid"
              aria-busy={app.savedRunsLoading}
            >
              {app.savedRuns.map((run) => (
                <article className="collection-answer-card" key={run.run_id}>
                  <div className="collection-answer-top">
                    <span className="collection-answer-icon" aria-hidden="true">
                      <MessageSquareText size={21} />
                    </span>
                    <div>
                      <span>
                        {(run.result_status &&
                          resultLabels[run.result_status]) ||
                          executionLabels[run.execution_status]}
                      </span>
                      <time dateTime={run.created_at}>
                        {new Date(run.created_at).toLocaleString("vi-VN")}
                      </time>
                    </div>
                  </div>
                  <h3>
                    <Link to={heritageAnswerUrl(run.run_id)}>
                      {run.question}
                    </Link>
                  </h3>
                  <div className="button-row">
                    <Link
                      className="button ghost"
                      to={heritageAnswerUrl(run.run_id)}
                    >
                      Xem kết quả
                    </Link>
                    <RunBookmarkButton
                      runId={run.run_id}
                      saved={run.bookmarked}
                    />
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              title="Chưa có kết quả được lưu"
              icon={<BookHeart size={27} />}
              action={
                <Link className="button primary" to="/hoi-dap">
                  Đến trang Hỏi đáp
                </Link>
              }
            >
              Chọn “Lưu kết quả” trong một câu trả lời để mở lại ở đây.
            </EmptyState>
          )}
        </section>
      </div>
    </div>
  );
}
