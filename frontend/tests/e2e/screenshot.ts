import { join } from "node:path";
import { test, type Page } from "@playwright/test";

export async function capturePage(page: Page, name: string, gallery?: string) {
  const evidence = process.env.E2E_CAPTURE_SCREENSHOTS === "1";
  if (!evidence && !gallery) return;
  const path = evidence
    ? test.info().outputPath(name)
    : join("artifacts/screenshots", gallery!, name);
  await page.screenshot({ path, fullPage: true });
}
