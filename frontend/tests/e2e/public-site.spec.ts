import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { gameQuestions, gameRegions } from "../../src/features/game/gameData";
import { capturePage } from "./screenshot";

async function captureViewport(page: Page, name: string) {
  if (process.env.E2E_CAPTURE_SCREENSHOTS !== "1") return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: test.info().outputPath(name),
    animations: "disabled",
  });
}

test.beforeEach(async ({ request }) => {
  const response = await request.get("/api/v1/capabilities");
  expect(response.ok()).toBe(true);
  expect((await response.json()).model_mode).toBe("demo");
});

test("the public home opens a published heritage record and survives a deep-link reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const sessionPosts: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/v1/sessions"
    )
      sessionPosts.push(request.url());
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Âm Sắc Việt", exact: true }),
  ).toBeVisible();
  const header = await page.locator(".site-header").boundingBox();
  expect(header?.height).toBe(82);
  const fontSizes = await page
    .locator(".site-nav a, .site-search input")
    .evaluateAll((elements) =>
      elements.map((element) => getComputedStyle(element).fontSize),
    );
  expect(new Set(fontSizes).size).toBe(1);
  expect(parseFloat(fontSizes[0])).toBeLessThan(17);
  const hero = await page.locator(".home-hero").boundingBox();
  expect(hero!.y + hero!.height).toBeCloseTo(768);
  const content = await page.locator(".home-hero .public-content").boundingBox();
  const headerContent = await page.locator(".site-header-inner").boundingBox();
  expect(headerContent!.x).toBeLessThan(content!.x);
  expect(headerContent!.x + headerContent!.width).toBeGreaterThan(
    content!.x + content!.width,
  );
  await expect(
    page
      .locator(".site-nav")
      .getByRole("link", { name: "Mục đã lưu" })
      .locator("svg"),
  ).toHaveCount(0);
  expect(sessionPosts).toHaveLength(0);
  await captureViewport(page, "01-header-desktop.png");
  const query = page.waitForResponse(
    (r) => new URL(r.url()).pathname.startsWith("/api/v1/heritages") && r.ok(),
  );
  await page
    .locator("main a[href='/di-san/di-tich/van-mieu-quoc-tu-giam']")
    .click();
  await query;
  const heading = page
    .getByRole("heading", { name: /Văn Miếu.*Quốc Tử Giám/ })
    .first();
  await expect(heading).toBeVisible();
  await page.reload();
  await expect(heading).toBeVisible();
  const detail = await page.locator(".detail-page").boundingBox();
  expect(detail?.x).toBeCloseTo(content!.x);
  await expect(page.getByText("Dữ liệu backend", { exact: true })).toHaveCount(
    0,
  );
  await capturePage(page, "public-heritage.png");
  await page.goto("/gioi-thieu");
  await expect(page.locator("h1")).toBeVisible();
  const about = await page.locator(".public-about").boundingBox();
  expect(about?.x).toBeCloseTo(content!.x);
});

test("catalog focus, keyboard submit, button search and filters work together", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/");
  const quickSearch = page.getByLabel("Tìm trên website");
  const homeContent = await page.locator(".home-hero .public-content").boundingBox();
  await quickSearch.fill("Văn Miếu");
  await quickSearch.press("Enter");
  await expect(page).toHaveURL(/\/di-san\/di-tich\?q=/);
  const catalog = page.getByRole("form", { name: "Tìm kiếm và bộ lọc" });
  const search = catalog.getByRole("searchbox");
  const button = catalog.getByRole("button", { name: "Tìm kiếm" });
  const catalogHero = page.locator(".catalog-search-heading");
  await expect(catalogHero.getByRole("img")).toBeVisible();
  await expect(page.locator("main .breadcrumbs")).toHaveCount(0);
  expect((await catalogHero.boundingBox())?.x).toBeCloseTo(homeContent!.x);
  expect((await catalog.boundingBox())?.x).toBeCloseTo(homeContent!.x);
  await search.fill("Văn Miếu");
  await expect(search).toBeFocused();
  await expect(search).toHaveCSS("box-shadow", "none");
  await expect(catalog.locator(".site-filter-search")).toHaveCSS(
    "border-top-color",
    "rgb(135, 38, 37)",
  );
  const heights = await catalog
    .locator(".site-filter-search, .site-filter-select")
    .evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().height),
    );
  expect(new Set(heights).size).toBe(1);
  await expect(page.locator(".heritage-card")).toHaveCount(1);
  await captureViewport(page, "02-search-focused.png");
  await search.press("Enter");
  await expect(page.locator(".heritage-card")).toContainText("Văn Miếu");
  await search.press("Tab");
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS("outline-style", "solid");
  await catalog.getByLabel("Khu vực").selectOption("bac");
  await catalog.getByLabel("Địa phương").selectOption("Hà Nội");
  await catalog.getByLabel("Loại di tích").selectOption("temple");
  await button.click();
  await expect(page.locator(".heritage-card")).toHaveCount(1);
  await search.fill("Hoàng thành");
  await button.click();
  await expect(page.getByText("Không có kết quả phù hợp")).toBeVisible();
  await catalog.getByLabel("Loại di tích").selectOption("archaeology");
  await expect(page.locator(".heritage-card")).toHaveCount(1);
});

test("registration validates inline and login restores the account after reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const email = `qa-${Date.now()}@example.test`;
  const password = "Audit-Password-Only-2026";
  await page.goto("/dang-nhap");
  await expect(page.locator(".auth-card h1")).toHaveCSS("font-family", /Bevan/);
  await expect(page.locator(".auth-card .field-label").first()).toHaveCSS(
    "position",
    "absolute",
  );
  await expect(page.getByLabel("Email", { exact: true })).toHaveCSS(
    "font-family",
    /Afacad/,
  );
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Mật khẩu", { exact: true })).toHaveValue("");
  await captureViewport(page, "03-login.png");
  await page.getByRole("link", { name: "Đăng ký ngay" }).click();
  const registerHeading = page.getByRole("heading", {
    name: "Đăng ký",
    exact: true,
  });
  await expect(registerHeading).toHaveCSS("font-family", /Bevan/);
  await captureViewport(page, "04-register.png");
  await page.getByLabel("Tên hiển thị").fill("Người dùng kiểm thử");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[name="password"]').fill("12345");
  await page.getByLabel("Xác nhận mật khẩu").fill("12345");
  let registrations = 0;
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/v1/accounts"
    )
      registrations++;
  });
  const register = page
    .locator("main")
    .getByRole("button", { name: "Đăng ký", exact: true });
  await register.click();
  await expect(
    page
      .locator('input[name="password"]')
      .locator("..")
      .locator(".field-error"),
  ).toHaveText("Mật khẩu cần ít nhất 12 ký tự.");
  expect(registrations).toBe(0);
  await captureViewport(page, "04b-register-error.png");
  await page.locator('input[name="password"]').fill(password);
  await page.getByLabel("Xác nhận mật khẩu").fill(password);
  const account = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/v1/accounts" &&
      response.status() === 201,
  );
  await register.click();
  expect((await (await account).json()).role).toBe("user");
  await expect(page).toHaveURL(/:\d+\/$/);
  const menu = page.getByRole("button", { name: "Mở điều hướng" });
  await menu.click();
  await page.getByRole("button", { name: "Đăng xuất", exact: true }).click();
  await expect(menu).not.toHaveAttribute("data-signed-in", "true");

  await page.goto("/dang-nhap");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("wrong-password");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Email hoặc mật khẩu không đúng.",
  );
  await expect(page).toHaveURL(/\/dang-nhap$/);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL(/:\d+\/$/);
  await expect(menu).toHaveAttribute("data-signed-in", "true");
  await page.reload();
  await expect(menu).toHaveAttribute("data-signed-in", "true");
  await menu.click();
  await page.getByRole("link", { name: "Hồ sơ của bạn" }).click();
  await expect(
    page.getByRole("heading", { name: "Hồ sơ cá nhân", exact: true }),
  ).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Session ID");
  await expect(
    page.getByRole("heading", { name: "Người dùng kiểm thử" }),
  ).toBeVisible();
  await page.getByLabel("Tên hiển thị").fill("Hồ sơ đã cập nhật");
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Hồ sơ đã cập nhật" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Di sản", exact: true }).first().click();
  const card = page
    .locator(".heritage-card")
    .filter({ hasText: "Văn Miếu" })
    .first();
  await card.getByRole("heading", { name: /Văn Miếu/ }).click();
  await expect(
    page.getByRole("heading", { name: /Văn Miếu/, level: 1 }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Lưu yêu thích", exact: true }).click();
  await expect(page.getByRole("button", { name: "Đã yêu thích", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Mục đã lưu", exact: true }).first().click();
  await expect(
    page.locator(".site-collection .heritage-card").filter({ hasText: "Văn Miếu" }),
  ).toBeVisible();
});

test("mobile navigation and compact forms fit a 390 px viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(".site-header .site-nav")).toBeHidden();
  const hero = await page.locator(".home-hero").boundingBox();
  expect(hero!.y + hero!.height).toBeCloseTo(844);
  await page.getByRole("button", { name: "Mở điều hướng" }).click();
  await expect(page.locator("#site-menu")).toBeVisible();
  await captureViewport(page, "06-mobile-menu.png");
  await page
    .locator("#site-menu")
    .getByRole("link", { name: "Di sản" })
    .click();
  const search = page.locator(".site-filter-search");
  const filter = page.locator(".site-filter-select").first();
  const [searchBounds, filterBounds] = await Promise.all([
    search.boundingBox(),
    filter.boundingBox(),
  ]);
  expect(filterBounds!.y).toBeGreaterThanOrEqual(
    searchBounds!.y + searchBounds!.height,
  );
  await expect(page.locator(".heritage-card-image img").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await captureViewport(page, "07-mobile-search.png");
  await page.goto("/hoi-dap");
  const cards = page.locator(".site-qa-form > .site-qa-card");
  const [photo, question] = await Promise.all([
    cards.first().boundingBox(),
    cards.last().boundingBox(),
  ]);
  expect(question!.y).toBeGreaterThanOrEqual(photo!.y + photo!.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await captureViewport(page, "08-mobile-qa.png");
});

test("instrument search opens its detail, experience box and purchase contact", async ({
  page,
}) => {
  await page.goto("/nhac-cu");
  const search = page.getByRole("searchbox");
  await search.fill("khongco123");
  await expect(page.getByText("Không có kết quả phù hợp")).toBeVisible();
  await search.fill("dan bau");
  await expect(page.locator(".instrument-card")).toHaveCount(1);
  await page.locator(".instrument-card a").first().click();
  await expect(
    page.getByRole("heading", { name: "Đàn Bầu", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Xem hộp trải nghiệm" }).click();
  await expect(
    page.getByRole("heading", { name: /Hộp trải nghiệm Đàn Bầu/ }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Liên hệ mua" })).toHaveAttribute(
    "href",
    /^mailto:/,
  );
  await page.reload();
  await expect(page.locator(".instrument-price")).toContainText(/100.000/);
});

test("the API site protects account and admin routes and explains email recovery availability", async ({
  page,
}) => {
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/admin/heritages");
  await expect(page).toHaveURL(/\/forbidden$/);
  await expect(
    page.getByText("Bạn không có quyền mở trang này", { exact: true }),
  ).toBeVisible();
  await capturePage(page, "admin-forbidden.png");
  await page.goto("/forgot-password");
  await expect(
    page.getByText("Khôi phục mật khẩu chưa khả dụng", { exact: true }),
  ).toBeVisible();
  await capturePage(page, "email-recovery.png");
  await page.goto("/reset-password");
  await expect(
    page.getByText("Không có API đặt lại mật khẩu", { exact: true }),
  ).toBeVisible();
  await page.goto("/khong-co-trang-nay");
  await expect(
    page.getByText("Không tìm thấy trang", { exact: true }),
  ).toBeVisible();
});

test("completing a regional challenge saves the result and unlocks the next region", async ({
  page,
}) => {
  await page.goto(`/tro-choi/${gameRegions[1].id}/thu-thach`);
  await expect(
    page.getByText("Vùng này chưa mở khóa", { exact: true }),
  ).toBeVisible();
  await page.goto("/tro-choi");
  await page.getByRole("link", { name: "Chơi ngay" }).click();
  await page.getByRole("link", { name: "Khám phá", exact: true }).click();
  for (const [index, question] of gameQuestions.entries()) {
    await expect(
      page.getByRole("heading", { name: question.prompt, exact: true }),
    ).toBeVisible();
    await page
      .getByRole("group", { name: "Chọn đáp án" })
      .getByRole("button")
      .nth(question.correct)
      .click();
    if (index === 0) await capturePage(page, "first-answer.png");
    await page
      .getByRole("button", {
        name:
          index === gameQuestions.length - 1 ? "Xem kết quả" : "Câu tiếp theo",
      })
      .click();
  }
  await page.reload();
  await expect(
    page.getByText(
      `${gameQuestions.length}/${gameQuestions.length} câu đúng.`,
      { exact: true },
    ),
  ).toBeVisible();
  await capturePage(page, "game-result.png");
  await page.getByRole("link", { name: "Tiếp tục khám phá" }).click();
  await expect(
    page.getByRole("link", { name: "Khám phá", exact: true }),
  ).toHaveAttribute("href", `/tro-choi/${gameRegions[1].id}/thu-thach`);
});

test("public guest uploads a photo, reads the answer and asks a follow-up in the same conversation", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1366, height: 768 });
  let runPosts = 0;
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/v1/runs"
    )
      runPosts++;
  });
  const issued = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/sessions" && r.status() === 201,
  );
  await page.goto("/hoi-dap");
  const token = (await (await issued).json()).access_token;
  try {
    await expect(page).toHaveURL(/\/hoi-dap$/);
    await expect(page.getByRole("link", { name: "Lịch sử", exact: true })).toBeVisible();
    const photo = fileURLToPath(
      new URL("../../../samples/ho_guom.jpg", import.meta.url),
    );
    await page.locator('input[type="file"]').setInputFiles(photo);
    await page.getByRole("button", { name: "Đặc điểm kiến trúc" }).click();
    const preview = page.locator(".site-qa-photo img");
    await expect(preview).toHaveCSS("object-fit", "contain");
    await expect(preview).toBeVisible();
    const composer = [
      preview,
      page.getByRole("textbox", { name: "Nội dung câu hỏi" }),
      page.getByRole("button", { name: "Gửi câu hỏi", exact: true }),
    ];
    const header = await page.locator(".site-header").boundingBox();
    for (const element of composer) {
      const bounds = await element.boundingBox();
      expect(bounds!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(768);
    }
    expect(runPosts).toBe(0);
    await captureViewport(page, "05-qa-desktop-1366x768.png");
    const created = () =>
      page.waitForResponse(
        (r) =>
          new URL(r.url()).pathname === "/api/v1/runs" &&
          r.request().method() === "POST" &&
          r.status() === 202,
      );
    const first = created();
    const resultResponse = page.waitForResponse(
      (r) =>
        r.ok() &&
        /^\/api\/v1\/runs\/[^/]+\/result$/.test(new URL(r.url()).pathname),
    );
    await page
      .getByRole("button", { name: "Gửi câu hỏi", exact: true })
      .click();
    const initial = await (await first).json();
    await expect(
      page.getByRole("heading", { name: "Câu trả lời", exact: true }),
    ).toBeVisible();
    await expect(page.getByAltText("Ảnh di tích đã gửi")).toBeVisible();
    const result = await (await resultResponse).json();
    if (
      result.result_schema_version >= 2 ||
      result.recognition ||
      result.evidence?.length
    ) {
      await expect(
        page.getByRole("region", { name: "Nhận diện và bằng chứng" }),
      ).toBeVisible();
    } else {
      await expect(
        page.getByRole("heading", { name: "Nguồn hỗ trợ", exact: true }),
      ).toBeVisible();
    }
    const conversation = new URL(page.url()).searchParams.get("conversation");
    expect(conversation).toBeTruthy();
    await capturePage(page, "public-answer.png");
    const followUpQuestion = "Những chi tiết nào của di tích còn nhìn thấy trong ảnh?";
    await page
      .getByRole("textbox", { name: "Nhập câu hỏi tiếp theo" })
      .fill(followUpQuestion);
    const next = created();
    await page.getByRole("button", { name: "Gửi", exact: true }).click();
    const followUp = await (await next).json();
    expect(followUp.run_id).not.toBe(initial.run_id);
    await expect(page).toHaveURL(new RegExp(followUp.run_id));
    expect(new URL(page.url()).searchParams.get("conversation")).toBe(
      conversation,
    );
    await expect(
      page.getByRole("heading", { name: "Câu trả lời", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Câu trước", exact: true }),
    ).toBeVisible();

    const alternativeTitle = "Lịch sử xây dựng Tháp Rùa";
    const alternative = await page.request.post("/api/v1/conversations", {
      headers: { Authorization: `Bearer ${token}` },
      data: { title: alternativeTitle, memory_enabled: false },
    });
    expect(alternative.status()).toBe(201);
    const messageOffsets: string[] = [];
    await page.route(/\/api\/v1\/conversations\/[^/]+\/messages(?:\?|$)/, (route) => {
      const url = new URL(route.request().url());
      messageOffsets.push(url.searchParams.get("offset") || "0");
      url.searchParams.set("limit", "2");
      return route.continue({ url: url.toString() });
    });

    const beforeHistory = runPosts;
    await page.getByRole("link", { name: "Lịch sử", exact: true }).click();
    await expect(page).toHaveURL(/\/hoi-dap\/lich-su$/);
    const titles = page.getByRole("list", { name: "Các cuộc trò chuyện" });
    await expect(titles.getByRole("link")).toHaveText([alternativeTitle, initial.question]);
    await captureViewport(page, "09-history-list.png");
    await titles.getByRole("link", { name: alternativeTitle, exact: true }).click();
    await expect(page.getByText("Cuộc trò chuyện này chưa có tin nhắn")).toBeVisible();
    await page.getByRole("link", { name: "Về lịch sử" }).click();
    await titles.getByRole("link", { name: initial.question, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/hoi-dap/lich-su/${conversation}$`));
    const transcript = page.getByRole("list", { name: "Tin nhắn trong cuộc trò chuyện" });
    const messages = transcript.locator(":scope > li");
    await expect(messages).toHaveCount(4);
    expect(messageOffsets).toContain("2");
    await expect(transcript.locator('[data-author="user"] p')).toHaveText([
      initial.question,
      followUpQuestion,
    ]);
    await expect(transcript.locator('[data-author="assistant"] .markdown')).toHaveCount(2);
    await capturePage(page, "10-history-detail.png");
    await page.reload();
    await expect(messages).toHaveCount(4);
    expect(runPosts).toBe(beforeHistory);
  } finally {
    await page.request.delete("/api/v1/sessions/me", {
      headers: { Authorization: `Bearer ${token}` },
    });
  }
});
