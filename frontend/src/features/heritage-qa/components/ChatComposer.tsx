import { useState } from "react";
import { LoaderCircle, Send } from "lucide-react";
import { Button } from "../../../components/Button";
import { Field } from "../../../ui/Ui";
import type { ChatComposerProps } from "../types/heritageQA.types";
import { PhotoCard } from "./PhotoCard";
import { QuestionCard } from "./QuestionCard";
import { QuestionSuggestions } from "./QuestionSuggestions";

/** Shared input presentation; upload, run ownership and model calls stay in pages. */
export function ChatComposer({
  question,
  onQuestionChange,
  onSubmit,
  questionLabel = "Câu hỏi",
  placeholder = "Bạn muốn tìm hiểu điều gì từ ảnh?",
  maxLength = 4000,
  imageUrl,
  imageAlt = "Ảnh đã chọn để hỏi",
  imageName,
  imageHint = "JPEG, PNG hoặc WebP · kéo thả hoặc chọn từ thiết bị",
  imageBusy = false,
  onFileChange,
  onRemoveImage,
  maxUploadBytes = 10 * 1_048_576,
  sourceControl,
  context,
  audience,
  notice,
  error,
  auxiliaryAction,
  busy = false,
  disabled = false,
  submitLabel = "Gửi câu hỏi",
  busyLabel = "Đang gửi…",
  suggestions = [],
}: ChatComposerProps) {
  const [attachmentError, setAttachmentError] = useState("");
  const cannotSubmit = busy || disabled || !question.trim();

  return (
    <>
      <form
        className="composer-card ai-composer"
        onSubmit={onSubmit}
        onKeyDown={(event) => {
          if (
            event.key === "Enter" &&
            (event.ctrlKey || event.metaKey) &&
            !event.nativeEvent.isComposing &&
            !cannotSubmit
          ) {
            event.preventDefault();
            event.currentTarget.requestSubmit();
          }
        }}
      >
        {context && <div className="ai-composer-context">{context}</div>}
        <div className="ai-composer-main">
          <PhotoCard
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
          <QuestionCard
            question={question}
            label={questionLabel}
            placeholder={placeholder}
            maxLength={maxLength}
            busy={busy}
            onQuestionChange={onQuestionChange}
          />
        </div>
        {(sourceControl || audience) && (
          <div className="ai-composer-options">
            {sourceControl && (
              <div className="ai-source-control">{sourceControl}</div>
            )}
            {audience && (
              <Field label="Đối tượng câu trả lời">
                <select
                  value={audience.value}
                  disabled={busy}
                  onChange={(event) =>
                    audience.onChange(
                      event.target.value as "tourist" | "student",
                    )
                  }
                >
                  <option value="tourist">Khách tham quan</option>
                  <option value="student">Học sinh/sinh viên</option>
                </select>
              </Field>
            )}
          </div>
        )}
        {(attachmentError || error) && (
          <p className="form-alert ai-composer-error" role="alert">
            {attachmentError || error}
          </p>
        )}
        <div className="composer-footer ai-composer-footer">
          <div className="ai-composer-notice">{notice}</div>
          <div className="ai-composer-actions">
            {auxiliaryAction}
            <Button type="submit" disabled={cannotSubmit}>
              {busy ? (
                <LoaderCircle size={17} className="spin" />
              ) : (
                <Send size={17} />
              )}
              {busy ? busyLabel : submitLabel}
            </Button>
          </div>
        </div>
        <span className="ai-send-shortcut">Ctrl / ⌘ + Enter để gửi</span>
      </form>
      <QuestionSuggestions
        suggestions={suggestions}
        busy={busy}
        onSelect={(suggestion) =>
          onQuestionChange(suggestion.slice(0, maxLength))
        }
      />
    </>
  );
}
