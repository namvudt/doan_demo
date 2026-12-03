export const heritageCatalogPath = "/di-san/di-tich";

export const categoryLabels: Record<string, string> = {
  monument: "Di tích lịch sử",
  temple: "Tín ngưỡng · tôn giáo",
  museum: "Bảo tàng",
  archaeology: "Khảo cổ",
};

export function heritageDetailPath({ id, slug }: { id: string; slug: string }) {
  return slug.trim()
    ? `${heritageCatalogPath}/${encodeURIComponent(slug)}`
    : `/heritages/${encodeURIComponent(id)}`;
}
