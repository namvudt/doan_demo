import { Plus } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useApp } from "../../../app/AppContext";
import { Breadcrumb } from "../../../components/Breadcrumb";
import { EmptyState } from "../../../components/EmptyState";
import { readPreviewRuns } from "../../../preview/heritageQARuns";
import {
  ApiHeritageAnswer,
  PreviewHeritageAnswer,
} from "../components/HeritageAnswer";
import { heritageAnswerUrl } from "../publicQuestions";
import type { PreviewRun } from "../types/heritageQA.types";
import { HeritageQAForm } from "./HeritageQAForm";
import "../styles/publicQA.css";

export function HeritageQAPage() {
  const app = useApp();
  const location = useLocation();
  const [params] = useSearchParams();
  const runId = params.get("luot");
  const conversationId = params.get("conversation") || "";
  const state = location.state as {
    run?: PreviewRun;
    previous?: string;
    imageName?: string;
  } | null;
  const previewRun =
    runId && app.mode === "preview"
      ? readPreviewRuns().find((item) => item.id === runId) ||
        (state?.run?.id === runId ? state.run : undefined)
      : undefined;
  const [attachment, setAttachment] = useState<{
    id: string;
    file: File | null;
  }>();
  return (
    <div className="page-shell site-qa">
      <Breadcrumb to="/" label="Trang chủ" current="Hỏi đáp" />
      <header className="site-page-heading site-qa-heading">
        <div>
          <h1>Hỏi đáp di sản</h1>
          <p>
            {runId
              ? "Câu trả lời cho câu hỏi của bạn về di tích trong ảnh."
              : "Tải ảnh di tích và đặt câu hỏi bạn muốn tìm hiểu."}
          </p>
        </div>
        {runId && (
          <div className="button-row">
            {app.mode === "api" &&
              app.capabilities?.features?.conversations &&
              conversationId && (
                <Link
                  className="button secondary"
                  to={`/hoi-dap?${new URLSearchParams({ conversation: conversationId })}`}
                >
                  Lịch sử hội thoại
                </Link>
              )}
            {state?.previous && (
              <Link
                className="button secondary"
                to={heritageAnswerUrl(state.previous, conversationId)}
              >
                Câu trước
              </Link>
            )}
            <Link
              className="button secondary"
              to="/hoi-dap"
              onClick={() => {
                setAttachment(undefined);
                window.scrollTo({ top: 0, behavior: "instant" });
              }}
            >
              <Plus size={19} /> Câu hỏi mới
            </Link>
          </div>
        )}
      </header>
      {!runId ? (
        <HeritageQAForm
          publicSite
          key={`${params.get("heritage") || ""}:${params.get("sample") || ""}`}
          onPreviewAttachment={(id, file) => setAttachment({ id, file })}
        />
      ) : app.mode === "api" ? (
        <ApiHeritageAnswer
          key={runId}
          runId={runId}
          conversationId={conversationId}
          imageName={state?.imageName}
        />
      ) : previewRun ? (
        <PreviewHeritageAnswer
          key={previewRun.id}
          run={previewRun}
          file={attachment?.id === runId ? attachment.file : null}
        />
      ) : (
        <EmptyState title="Không tìm thấy câu trả lời trong phiên này">
          <Link className="button primary" to="/hoi-dap">
            Tạo câu hỏi mới
          </Link>
        </EmptyState>
      )}
    </div>
  );
}
