import { useApp } from "../../../app/AppContext";
import { StatusCard } from "../../../ui/Ui";

export function LiveModelConsent() {
  const app = useApp();
  if (app.capabilities?.model_mode !== "live" || !app.allowLiveModelCalls)
    return null;
  return (
    <StatusCard kind="warning" title="AI thật · Có thể phát sinh chi phí">
      <p>
        Ảnh và câu hỏi sẽ được gửi tới model do server cấu hình. Mỗi lần tạo,
        retry hoặc review là một tác vụ riêng; frontend không tự chạy lại tác vụ
        trả phí.
      </p>
      <label className="live-model-consent">
        <input
          type="checkbox"
          checked={app.liveModelConsent}
          onChange={(event) => app.setLiveModelConsent(event.target.checked)}
        />
        <span>
          Tôi đồng ý gọi AI thật trong phiên này và chấp nhận chi phí phát sinh.
        </span>
      </label>
    </StatusCard>
  );
}
