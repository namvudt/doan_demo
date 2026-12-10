import type { PreviewRun } from "../features/heritage-qa/types/heritageQA.types";

const PREVIEW_RUNS_KEY = "heritage.ui-preview.runs.v1";
let fallbackRuns: PreviewRun[] | undefined;
export function readPreviewRuns(): PreviewRun[] {
  if (fallbackRuns) return fallbackRuns;
  try {
    const stored = JSON.parse(
      sessionStorage.getItem(PREVIEW_RUNS_KEY) || "[]",
    ) as PreviewRun[];
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}
export function savePreviewRun(run: PreviewRun) {
  const runs = [run, ...readPreviewRuns().filter(({ id }) => id !== run.id)].slice(
    0,
    20,
  );
  try {
    sessionStorage.setItem(PREVIEW_RUNS_KEY, JSON.stringify(runs));
    fallbackRuns = undefined;
  } catch {
    // Keep the current session usable when storage is unavailable.
    fallbackRuns = runs;
  }
}
