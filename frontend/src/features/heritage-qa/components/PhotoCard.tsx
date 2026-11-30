import { useId, useRef, useState, type DragEvent } from "react";
import {
  ArrowUpRight,
  FileImage,
  ImagePlus,
  LoaderCircle,
  Upload,
  X,
} from "lucide-react";
import { ResilientImage } from "../../../ui/ResilientImage";

const imageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

export function PhotoCard({
  imageUrl,
  imageAlt,
  imageName,
  imageHint,
  imageBusy,
  onFileChange,
  onRemoveImage,
  maxUploadBytes,
  busy,
  setAttachmentError,
  publicSite = false,
}: {
  imageUrl?: string;
  imageAlt: string;
  imageName?: string;
  imageHint: string;
  imageBusy: boolean;
  onFileChange: (file: File | null) => void;
  onRemoveImage?: () => void;
  maxUploadBytes: number;
  busy: boolean;
  setAttachmentError: (error: string) => void;
  publicSite?: boolean;
}) {
  const inputId = useId();
  const imageHintId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const pickerButton = useRef<HTMLButtonElement>(null);
  const dragDepth = useRef(0);
  const selection = useRef(0);
  const [dragging, setDragging] = useState(false);
  const hasAttachment = Boolean(imageUrl || imageName);

  const selectFile = async (file: File | undefined) => {
    if (!file || busy) return;
    const current = ++selection.current;
    if (!imageTypes.has(file.type)) {
      setAttachmentError("Hãy chọn ảnh JPEG, PNG hoặc WebP.");
      return;
    }
    if (publicSite) {
      const url = URL.createObjectURL(file);
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
      } catch {
        if (current === selection.current)
          setAttachmentError("Không đọc được ảnh này. Vui lòng chọn tệp khác.");
        return;
      } finally {
        URL.revokeObjectURL(url);
      }
      if (current !== selection.current) return;
    }
    if (!file.size) {
      setAttachmentError("Ảnh đang trống. Hãy chọn một tệp ảnh khác.");
      return;
    }
    if (file.size > maxUploadBytes) {
      setAttachmentError(
        `Ảnh vượt quá giới hạn ${Math.round((maxUploadBytes / 1_048_576) * 10) / 10} MB.`,
      );
      return;
    }
    setAttachmentError("");
    onFileChange(file);
  };

  const isFileDrag = (event: DragEvent) =>
    Array.from(event.dataTransfer.types).includes("Files");

  return (
    <div
      className={
        publicSite
          ? `site-qa-photo-area ${dragging ? "is-dragging" : ""}`
          : `ai-attachment-card ${imageUrl ? "has-image" : ""} ${dragging ? "is-dragging" : ""}`
      }
      data-testid="chat-image-dropzone"
      role="group"
      aria-label="Ảnh cho câu hỏi"
      aria-busy={imageBusy}
      onDragEnter={(event) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        if (busy) return;
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(event) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = busy ? "none" : "copy";
      }}
      onDragLeave={(event) => {
        if (!dragDepth.current) return;
        event.preventDefault();
        dragDepth.current -= 1;
        if (!dragDepth.current) setDragging(false);
      }}
      onDrop={(event) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        void selectFile(event.dataTransfer.files[0]);
      }}
    >
      <input
        ref={fileInput}
        id={inputId}
        className="sr-only ai-image-input"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Chọn ảnh để hỏi"
        aria-describedby={imageHintId}
        tabIndex={-1}
        disabled={busy}
        onChange={(event) => {
          void selectFile(event.currentTarget.files?.[0]);
          // Re-selecting the same file must fire a fresh change event.
          event.currentTarget.value = "";
        }}
      />
      {publicSite ? (
        <>
          {imageUrl ? (
            <ResilientImage
              className="site-qa-photo"
              src={imageUrl}
              alt={imageAlt}
              loading="eager"
              retryable={false}
            />
          ) : (
            <div className="site-qa-photo-placeholder">
              {imageBusy ? (
                <LoaderCircle className="spin" size={30} />
              ) : (
                <ImagePlus size={32} />
              )}
              {imageBusy ? "Đang chuẩn bị ảnh…" : "Chưa chọn ảnh di tích"}
            </div>
          )}
          {imageName && (
            <div className="site-qa-file">
              <span>
                <FileImage size={20} />
              </span>
              <strong>{imageName}</strong>
              {onRemoveImage && (
                <button
                  type="button"
                  aria-label="Bỏ ảnh đã chọn"
                  disabled={busy}
                  onClick={() => {
                    selection.current += 1;
                    setAttachmentError("");
                    onRemoveImage();
                  }}
                >
                  <X size={19} />
                </button>
              )}
            </div>
          )}
          <div className="site-qa-dropzone">
            <Upload size={24} />
            <div>
              <strong>Kéo và thả ảnh vào đây</strong>
              <small id={imageHintId}>{imageHint}</small>
            </div>
            <button
              className="button secondary"
              type="button"
              aria-controls={inputId}
              disabled={busy}
              onClick={() => fileInput.current?.click()}
            >
              {imageUrl ? "Đổi ảnh" : "Chọn ảnh"}
            </button>
          </div>
        </>
      ) : (
        <button
          ref={pickerButton}
          className="ai-attachment-select"
          type="button"
          aria-label={hasAttachment ? "Đổi ảnh" : "Thêm ảnh"}
          aria-describedby={imageHintId}
          aria-controls={inputId}
          disabled={busy}
          onClick={() => fileInput.current?.click()}
        >
          {imageUrl ? (
            <ResilientImage
              src={imageUrl}
              alt={imageAlt}
              loading="eager"
              retryable={false}
              className="ai-attachment-preview"
            />
          ) : (
            <span className="ai-attachment-icon" aria-hidden="true">
              {imageBusy ? (
                <LoaderCircle size={25} className="spin" />
              ) : (
                <ImagePlus size={25} />
              )}
            </span>
          )}
          <span className="ai-attachment-copy">
            <strong>
              {imageBusy
                ? "Đang chuẩn bị ảnh…"
                : imageName ||
                  (imageUrl ? "Ảnh đã chọn" : "Thêm một ảnh di sản")}
            </strong>
            <span id={imageHintId}>{imageHint}</span>
            <small>
              {hasAttachment
                ? "Chọn để đổi ảnh"
                : "Chọn từ thiết bị hoặc kéo thả vào đây"}
            </small>
          </span>
          <span className="ai-attachment-action" aria-hidden="true">
            {hasAttachment ? (
              <ImagePlus size={18} />
            ) : (
              <ArrowUpRight size={18} />
            )}
          </span>
        </button>
      )}
      {!publicSite && hasAttachment && onRemoveImage && (
        <button
          type="button"
          className="ai-attachment-remove"
          aria-label="Bỏ ảnh đã chọn"
          disabled={busy}
          onClick={() => {
            setAttachmentError("");
            onRemoveImage();
            pickerButton.current?.focus();
          }}
        >
          <X size={17} />
        </button>
      )}
    </div>
  );
}
