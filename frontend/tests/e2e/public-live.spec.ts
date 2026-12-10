import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { isExecutionSettled } from "../../src/api/contracts";
import type { MetricsView, ResultView, RunView } from "../../src/api/schema";
import { capturePage } from "./screenshot";

async function cropSample(page: Page, roof: boolean) {
  const jpeg = await page.evaluate(async (roof) => {
    const original = new Image();
    original.src = "/heritages/chua-mot-cot.jpg";
    await original.decode();
    const canvas = document.createElement("canvas");
    const [x, y, width, height] = roof
      ? [350, 100, 600, 320]
      : [520, 480, 240, 180];
    canvas.width = roof ? width : 192;
    canvas.height = roof ? height : 144;
    canvas
      .getContext("2d")!
      .drawImage(
        original,
        x,
        y,
        width,
        height,
        0,
        0,
        canvas.width,
        canvas.height,
      );
    return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
  }, roof);
  return {
    name: roof ? "chi-tiet-mai.jpg" : "chi-tiet.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(jpeg, "base64"),
  };
}

test("a public guest submits a cropped photo to live AI and supplies the original if requested", async ({
  page,
}, info) => {
  test.setTimeout(735_000);
  const capabilities = await (
    await page.request.get("/api/v1/capabilities")
  ).json();
  expect(capabilities.model_mode).toBe("live");
  expect(capabilities.session_bootstrap_required).toBe(false);
  const issued = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/sessions" && r.status() === 201,
  );
  await page.goto("/hoi-dap");
  const headers = {
    Authorization: `Bearer ${(await (await issued).json()).access_token}`,
  };
  const stages: object[] = [];
  const settled = async (id: string) => {
    const url = `/api/v1/runs/${id}`;
    let run: RunView;
    await expect
      .poll(
        async () => {
          const response = await page.request.get(url, { headers });
          expect(response.ok()).toBe(true);
          run = await response.json();
          return isExecutionSettled(run.execution_status);
        },
        { timeout: 215_000, intervals: [1000, 2500] },
      )
      .toBe(true);
    const resultResponse = await page.request.get(`${url}/result`, { headers });
    expect(resultResponse.ok()).toBe(true);
    const result: ResultView = await resultResponse.json();
    const metrics: MetricsView = await (
      await page.request.get(`${url}/metrics`, { headers })
    ).json();
    expect(result.model_mode).toBe("live");
    expect(
      metrics.calls.some(
        (call) =>
          call.actual_provider &&
          call.actual_provider !== "demo" &&
          call.status === "success",
      ),
    ).toBe(true);
    stages.push({
      id,
      parent: run!.parent_run_id,
      execution: run!.execution_status,
      answer_status: result.answer_status,
      clarification: result.clarification?.reason,
      attempts: metrics.calls.map((c) => ({
        role: c.agent_role,
        provider: c.actual_provider,
        model: c.model_used,
        status: c.status,
        code: c.error_code,
      })),
    });
    return { run: run!, result };
  };
  try {
    await expect(page).toHaveURL(/\/hoi-dap$/);
    await page
      .locator('input[type="file"]')
      .setInputFiles(await cropSample(page, false));
    await page
      .getByRole("textbox", { name: "Nội dung câu hỏi" })
      .fill(
        "Đây là di tích nào? Hãy mô tả hình dạng mái trong ảnh nếu đủ căn cứ.",
      );
    const submit = page.getByRole("button", {
      name: "Gửi câu hỏi",
      exact: true,
    });
    await expect(submit).toBeEnabled();
    await capturePage(page, "live-public-question.png");
    const root = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        new URL(r.url()).pathname === "/api/v1/runs",
    );
    await submit.click();
    const created = await root;
    expect(created.status()).toBe(202);
    const rootId = (await created.json()).run_id;
    let outcome = await settled(rootId);
    const maxRounds = Math.min(2, capabilities.accuracy.max_clarifications);
    for (
      let round = 0;
      round < maxRounds && outcome.run.execution_status === "awaiting_input";
      round++
    ) {
      const parentId = outcome.run.run_id;
      expect(outcome.result.answer_status).toBe("needs_clarification");
      const panel = page.getByTestId("clarification-panel");
      await expect(panel).toBeVisible();
      await capturePage(page, `live-public-clarification-${round + 1}.png`);
      const nextPhoto =
        round === 0
          ? fileURLToPath(
              new URL("../../../samples/chua_mot_cot.jpg", import.meta.url),
            )
          : await cropSample(page, true);
      await panel.getByLabel("Ảnh bổ sung (tùy chọn)").setInputFiles(nextPhoto);
      if (outcome.result.clarification?.options.includes("Chùa Một Cột")) {
        await panel
          .getByLabel("Địa điểm bạn muốn đối chiếu")
          .selectOption("Chùa Một Cột");
      }
      await panel
        .getByLabel("Thông tin bổ sung")
        .fill(
          round === 0
            ? "Đây là toàn cảnh của cùng ảnh mẫu Chùa Một Cột ở Hà Nội. Tôi muốn nhận biết phần mái của công trình."
            : "Đây là ảnh cận phần mái ngói của cùng công trình. Xin mô tả các chi tiết nhìn thấy; nếu chưa đủ căn cứ về danh tính, hãy nêu rõ.",
        );
      const child = page.waitForResponse(
        (r) =>
          r.request().method() === "POST" &&
          new URL(r.url()).pathname ===
            `/api/v1/runs/${parentId}/clarification`,
      );
      await panel
        .getByRole("button", { name: "Gửi thông tin bổ sung" })
        .click();
      const accepted = await child;
      expect(accepted.status()).toBe(202);
      const next = (await accepted.json()) as RunView;
      expect(next.parent_run_id).toBe(parentId);
      expect(next.run_kind).toBe("clarification");
      await expect(page).toHaveURL(new RegExp(next.run_id));
      outcome = await settled(next.run_id);
    }
    expect(outcome.run.execution_status).toBe("succeeded");
    expect(outcome.result.final_response?.trim()).toBeTruthy();
    await expect(
      page.getByRole("heading", { name: "Câu trả lời", exact: true }),
    ).toBeVisible();
    await capturePage(page, "live-public-answer.png");
    await page
      .getByRole("button", { name: "Lưu câu hỏi", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Bỏ lưu câu hỏi", exact: true }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Chi tiết lượt hỏi" }).click();
    await expect(page.locator(".evidence-panel")).toBeVisible();
    await expect(page.locator(".site-header")).toHaveCSS(
      "background-color",
      "rgb(135, 38, 37)",
    );
    await expect(page.locator(".app-sidebar")).toHaveCount(0);
    await capturePage(page, "live-run-details.png");
    await page
      .locator(".site-nav")
      .getByRole("link", { name: "Mục đã lưu" })
      .click();
    const saved = page.locator(
      `.saved-list a[href="/chat/runs/${outcome.run.run_id}"]`,
    );
    await expect(saved).toBeVisible();
    await capturePage(page, "live-saved-answer.png");
    await page.getByRole("button", { name: "Bỏ lưu câu hỏi" }).click();
    await expect(saved).toHaveCount(0);
  } finally {
    await info.attach("public-live-summary", {
      body: JSON.stringify(stages),
      contentType: "application/json",
    });
    const revoked = await page.request.delete("/api/v1/sessions/me", {
      headers,
    });
    expect(revoked.status()).toBe(204);
  }
});
