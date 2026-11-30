import { ArrowRight, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Button } from "../../../components/Button";
import type { ChatComposerProps } from "../types/heritageQA.types";
import { questionTopics } from "../publicQuestions";
import { PhotoCard } from "./PhotoCard";

export function HeritageQuestionForm({
  question,
  onQuestionChange,
  onSubmit,
  placeholder = "Ví dụ: Công trình trong ảnh được xây dựng khi nào?",
  maxLength = 3000,
  imageUrl,
  imageAlt = "Ảnh di tích đã chọn",
  imageName,
  imageHint = "JPEG, PNG, WebP · tối đa 10 MB",
  imageBusy = false,
  onFileChange,
  onRemoveImage,
  maxUploadBytes = 10 * 1_048_576,
  sourceControl,
  context,
  notice,
  error,
  busy = false,
  disabled = false,
  suggestions = [],
}: ChatComposerProps) {
  const [attachmentError, setAttachmentError] = useState("");
  return (
    <form className="site-qa-form" onSubmit={onSubmit}>
      <section className="site-qa-card">
        <div className="site-qa-card-heading">
          <h2>Ảnh di tích</h2>
          {imageName && !attachmentError && <span>Đã chọn ảnh</span>}
        </div>
        <PhotoCard
          publicSite
          imageUrl={imageUrl}
          imageAlt={imageAlt}
          imageName={imageName}
          imageHint={imageHint}
          imageBusy={imageBusy}
          onFileChange={onFileChange}
          onRemoveImage={onRemoveImage}
          maxUploadBytes={maxUploadBytes}
          busy={busy}
          setAttachmentError={setAttachmentError}
        />
        {attachmentError && (
          <p className="site-qa-error" role="alert">
            {attachmentError}
          </p>
        )}
        {sourceControl && <div className="site-qa-source">{sourceControl}</div>}
        {context}
      </section>
      <section className="site-qa-card site-qa-question">
        <div className="site-qa-card-heading">
          <h2>Câu hỏi của bạn</h2>
        </div>
        <div className="site-qa-suggestions">
          <strong>Gợi ý chủ đề</strong>
          <div>
            {suggestions.map((suggestion) => (
              <button
                type="button"
                key={suggestion}
                disabled={busy}
                aria-pressed={question === suggestion}
                onClick={() => onQuestionChange(suggestion.slice(0, maxLength))}
              >
                {questionTopics.find(([, text]) => text === suggestion)?.[0] ||
                  suggestion}
              </button>
            ))}
          </div>
        </div>
        <label className="site-qa-field">
          <strong>Nội dung câu hỏi</strong>
          <textarea
            required
            value={question}
            disabled={busy}
            maxLength={maxLength}
            placeholder={placeholder}
            onChange={(event) => onQuestionChange(event.target.value)}
          />
        </label>
        {error && (
          <p className="site-qa-error" role="alert">
            {error}
          </p>
        )}
        <div className="site-qa-submit">
          {notice && <p>{notice}</p>}
          <Button
            type="submit"
            disabled={
              busy || disabled || Boolean(attachmentError) || !question.trim()
            }
          >
            {busy ? (
              <>
                <LoaderCircle size={18} className="spin" /> Đang gửi…
              </>
            ) : (
              <>
                Gửi câu hỏi <ArrowRight size={18} />
              </>
            )}
          </Button>
        </div>
      </section>
    </form>
  );
}
