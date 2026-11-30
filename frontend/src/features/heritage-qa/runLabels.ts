export const executionLabels: Record<string, string> = {
  queued: "Đang chờ",
  running: "Đang xử lý",
  cancel_requested: "Đang yêu cầu hủy",
  succeeded: "Đã chạy xong",
  failed: "Thất bại",
  cancelled: "Đã hủy",
  awaiting_input: "Chờ bạn bổ sung",
};
export const resultLabels: Record<string, string> = {
  reviewed: "Đã được đánh giá tự động",
  unverified: "Chưa hoàn tất đánh giá",
  insufficient_evidence: "Chưa đủ bằng chứng",
  out_of_scope: "Ngoài phạm vi hỗ trợ",
  failed: "Kết quả gặp lỗi",
  answered: "Đã trả lời theo bằng chứng",
  partial: "Đã trả lời một phần",
  needs_clarification: "Cần bổ sung thông tin",
};
