import { useEffect, useState } from "react";
import { useApp } from "../../../app/AppContext";
import type { ResultView } from "../../../api/schema";
import { Badge } from "../../../ui/Ui";
import { RecognitionResult } from "../../recognition/RecognitionResult";
import "../styles/evidence.css";

const verdictLabels = {
  supported: "Có bằng chứng hỗ trợ",
  contradicted: "Có bằng chứng mâu thuẫn",
  insufficient: "Chưa đủ bằng chứng",
  not_assessable: "Chưa thể đánh giá",
};

function RegionImage({ runId, regionId }: { runId: string; regionId: string }) {
  const { api } = useApp();
  const [imageUrl, setImageUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let url = "";
    void api
      .regionImage(runId, regionId, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setImageUrl(url);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Không tải được vùng ảnh này.");
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [api, runId, regionId]);
  return imageUrl ? (
    <img
      className="evidence-region-image"
      src={imageUrl}
      alt="Vùng ảnh được dùng làm bằng chứng"
    />
  ) : (
    <p className="muted">{error || "Đang tải vùng ảnh…"}</p>
  );
}

export function EvidencePanel({ result }: { result: ResultView }) {
  const [registryOpen, setRegistryOpen] = useState(false);
  const recognition = result.recognition;
  const evidence = result.evidence || [];
  const claims = result.claims || [];
  const regions = result.regions || [];
  const qualityFlags = Array.isArray(result.image_quality?.flags)
    ? result.image_quality.flags.filter(
        (flag): flag is string => typeof flag === "string",
      )
    : [];
  if (
    (result.result_schema_version || 1) < 2 &&
    !recognition &&
    !evidence.length
  )
    return null;
  return (
    <section
      className="evidence-panel panel"
      aria-label="Nhận diện và bằng chứng"
    >
      <div className="section-head">
        <div>
          <span className="eyebrow">ĐỐI CHIẾU CÂU TRẢ LỜI</span>
          <h2>Nhận diện và bằng chứng</h2>
        </div>
        <Badge tone="gold">Đánh giá tự động</Badge>
      </div>
      {recognition && <RecognitionResult recognition={recognition} />}
      {result.location_hint && (
        <p className="muted">
          Gợi ý{" "}
          {result.location_hint.provenance === "sample_label"
            ? "từ nhãn ảnh mẫu"
            : "từ người dùng"}
          : {result.location_hint.name}. Đây không phải bằng chứng đã xác minh.
        </p>
      )}
      <p className="muted">
        Nguồn và nhận định được đối chiếu tự động; vẫn cần kiểm tra trước khi sử
        dụng như thông tin đã xác thực.
      </p>
      {Object.keys(result.image_quality || {}).length > 0 && (
        <details className="evidence-registry">
          <summary>Chất lượng ảnh</summary>
          <p>
            {qualityFlags.length
              ? qualityFlags
                  .map(
                    (flag) =>
                      ({
                        small_image: "Ảnh có độ phân giải thấp",
                        dark_image: "Ảnh tối",
                        low_contrast: "Độ tương phản thấp",
                      })[flag] || flag,
                  )
                  .join(" · ")
              : "Chưa ghi nhận cảnh báo chất lượng ảnh."}
          </p>
          <small>
            Các chỉ số chỉ là tín hiệu hỗ trợ, không bảo đảm đọc rõ mọi chi
            tiết.
          </small>
        </details>
      )}
      {claims.length > 0 && (
        <div className="evidence-claims" data-testid="evidence-claims">
          {claims.map((claim) => (
            <article key={claim.claim_id}>
              <Badge tone={claim.verdict === "supported" ? "green" : "gold"}>
                {verdictLabels[claim.verdict]}
              </Badge>
              <p>{claim.text}</p>
              {claim.explanation && <small>{claim.explanation}</small>}
              {claim.evidence_ids.length > 0 && (
                <div className="evidence-links">
                  {claim.evidence_ids
                    .filter((id) =>
                      evidence.some((item) => item.evidence_id === id),
                    )
                    .map((id) => (
                      <a
                        key={id}
                        href={`#evidence-${id}`}
                        onClick={(event) => {
                          event.preventDefault();
                          setRegistryOpen(true);
                          requestAnimationFrame(() =>
                            document
                              .getElementById(`evidence-${id}`)
                              ?.scrollIntoView({ block: "nearest" }),
                          );
                        }}
                      >
                        Đối chiếu bằng chứng
                      </a>
                    ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      <details
        className="evidence-registry"
        open={registryOpen}
        onToggle={(event) => setRegistryOpen(event.currentTarget.open)}
      >
        <summary>Bằng chứng đã thu thập ({evidence.length})</summary>
        {evidence.map((item) => (
          <article id={`evidence-${item.evidence_id}`} key={item.evidence_id}>
            <Badge>
              {item.kind === "source"
                ? "Tư liệu"
                : item.kind === "ocr"
                  ? "Chữ trong ảnh"
                  : "Quan sát ảnh"}
            </Badge>
            <p>{item.text}</p>
            {item.source_id && (
              <a href={`#source-${item.source_id}`}>Xem nguồn hỗ trợ</a>
            )}
            {item.region_id && (
              <RegionDisclosure
                runId={result.run_id}
                regionId={item.region_id}
              />
            )}
          </article>
        ))}
        {!evidence.length && (
          <p className="muted">
            Chưa có bằng chứng được backend đăng ký cho câu trả lời này.
          </p>
        )}
      </details>
      {regions.length > 0 && (
        <details className="evidence-registry">
          <summary>Vùng ảnh đã xử lý ({regions.length})</summary>
          {regions.map(
            (region, index) =>
              typeof region.region_id === "string" && (
                <article key={region.region_id}>
                  <p>
                    {typeof region.purpose === "string"
                      ? region.purpose
                      : `Vùng ảnh ${index + 1}`}
                  </p>
                  <RegionDisclosure
                    runId={result.run_id}
                    regionId={region.region_id}
                  />
                </article>
              ),
          )}
        </details>
      )}
      {!!result.tool_calls?.length && (
        <details className="evidence-registry">
          <summary>Công cụ đã sử dụng ({result.tool_calls.length})</summary>
          <ul>
            {result.tool_calls.map((call, index) => (
              <li key={String(call.call_id || index)}>
                {String(call.tool || "Công cụ")} ·{" "}
                {String(call.status || "không rõ")}
                {typeof call.duration === "number"
                  ? ` · ${call.duration.toFixed(2)} giây`
                  : ""}
                {call.cached ? " · dùng lại kết quả" : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function RegionDisclosure({
  runId,
  regionId,
}: {
  runId: string;
  regionId: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Xem vùng ảnh</summary>
      {open && <RegionImage runId={runId} regionId={regionId} />}
    </details>
  );
}
