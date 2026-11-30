import type { ResultView } from "../../api/schema";

const recognitionLabels = {
  probable: "Có thể là",
  recognized: "Đã nhận diện",
  ambiguous: "Còn nhiều khả năng",
  unrecognized: "Chưa nhận diện được",
};

export function RecognitionResult({
  recognition,
}: {
  recognition: NonNullable<ResultView["recognition"]>;
}) {
  return (
    <div className="recognition-result" data-testid="recognition-result">
      <strong>
        {recognitionLabels[recognition.status]}
        {recognition.name ? `: ${recognition.name}` : ""}
      </strong>
      <p>{recognition.explanation}</p>
      <small>
        {recognition.evidence_ids.length} bằng chứng ảnh hỗ trợ. Nhận diện không
        xác nhận mọi thông tin lịch sử.
      </small>
    </div>
  );
}
