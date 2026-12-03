import { expect, test, type Page } from "@playwright/test";

test.skip(
  process.env.RUN_CATALOG_API !== "1",
  "Run explicitly against the deployed local catalog API.",
);

type HeritageRecord = {
  heritage_id: string;
  slug: string;
  name: string;
  province: string;
  category: string;
  content_status: string;
  illustrative: boolean;
  location: {
    latitude: number;
    longitude: number;
    verification_status: string;
  } | null;
  media: Array<{ media_id: string; url: string; alt: string }>;
};

type CatalogPage = { items: HeritageRecord[]; total: number };

async function deployedCatalog(page: Page) {
  const capabilities = await page.request.get("/api/v1/capabilities");
  expect(capabilities.ok()).toBe(true);
  const caps = await capabilities.json();
  expect(caps.features?.heritage_catalog).toBe(true);
  const response = await page.request.get("/api/v1/heritages?limit=100");
  expect(response.ok()).toBe(true);
  const catalog = (await response.json()) as CatalogPage;
  expect(catalog.total).toBeGreaterThanOrEqual(7);
  expect(
    catalog.items.every((item) => item.content_status === "published"),
  ).toBe(true);
  return catalog;
}

test.beforeEach(async ({ page }) => {
  // Only local API/media traffic is needed. No map-provider or model request.
  await page.route(/^https?:\/\//, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) {
      await route.abort("blockedbyclient");
    } else if (url.pathname === "/api/v1/runs" && request.method() === "POST") {
      await route.abort("blockedbyclient");
    } else {
      await route.continue();
    }
  });
});

test("persisted API catalog, detail media and map share the same heritage identity", async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  const catalogReads: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/v1/heritages")) catalogReads.push(path);
  });
  const catalog = await deployedCatalog(page);
  const selected = catalog.items.find((item) => item.name.includes("Văn Miếu"));
  expect(selected).toBeTruthy();
  expect(selected!.location?.verification_status).toBe("illustrative");

  await page.goto("/heritages");
  await expect(page.locator(".heritage-card")).toHaveCount(
    catalog.items.length,
  );
  await expect(page.locator(".preview-banner")).toHaveCount(0);
  await expect(
    page.getByText("Dữ liệu backend", { exact: true }).first(),
  ).toBeVisible();
  const catalogImages = page.locator(".heritage-card img");
  const mediaCount = catalog.items.filter((item) => item.media.length).length;
  await expect(catalogImages).toHaveCount(mediaCount);
  for (let index = 0; index < mediaCount; index += 1) {
    const image = catalogImages.nth(index);
    await image.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        image.evaluate((node) => (node as HTMLImageElement).naturalWidth),
      )
      .toBeGreaterThan(0);
    await image.evaluate((node) => (node as HTMLImageElement).decode());
    await expect(image).toBeVisible();
    await expect
      .poll(() =>
        image.evaluate((node) =>
          Number.parseFloat(getComputedStyle(node).opacity),
        ),
      )
      .toBeGreaterThanOrEqual(0.9);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: testInfo.outputPath("catalog-desktop.png"),
    fullPage: true,
  });
  await page.getByLabel("Tìm di sản", { exact: true }).fill(selected!.name);
  await expect(page.locator(".heritage-card")).toHaveCount(1);
  await page
    .getByRole("heading", { name: selected!.name, exact: true })
    .click();
  await expect
    .poll(() => new URL(page.url()).pathname)
    .toBe(`/di-san/di-tich/${selected!.slug}`);
  await expect(
    page.getByRole("heading", { name: selected!.name, level: 1 }),
  ).toBeVisible();
  const image = page.locator(".detail-image img").first();
  await expect(image).toBeVisible();
  await expect
    .poll(() =>
      image.evaluate((node) => {
        const element = node as HTMLImageElement;
        return element.complete && element.naturalWidth > 0;
      }),
    )
    .toBe(true);
  expect(
    await image.evaluate(
      (node) => new URL((node as HTMLImageElement).currentSrc).pathname,
    ),
  ).toContain(`/api/v1/heritages/${selected!.heritage_id}/media/`);
  await expect(page.locator("main")).toContainText(/minh họa/i);

  await page
    .getByRole("button", { name: "Mở trên bản đồ", exact: true })
    .click();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("selected"))
    .toBe(selected!.heritage_id);
  await expect(
    page
      .locator(".map-preview-card")
      .getByRole("heading", { name: selected!.name }),
  ).toBeVisible();
  await expect(
    page
      .locator(".map-results")
      .getByRole("button", { name: new RegExp(selected!.name) }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("offline-map")).toBeVisible();
  await expect(page.locator(".preview-banner")).toHaveCount(0);
  await page.screenshot({
    path: testInfo.outputPath("map-selected-desktop.png"),
    fullPage: true,
  });
  expect(catalogReads.length).toBeGreaterThanOrEqual(3);
  expect(errors).toEqual([]);
});

test("@mobile public catalog opens the same record by slug and ID and keeps Hà Nội filters on the map", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const catalog = await deployedCatalog(page);
  const selected = catalog.items.find(
    (item) => item.slug === "van-mieu-quoc-tu-giam",
  )!;
  const publicDetail = `/di-san/di-tich/${selected.slug}`;
  const legacyDetail = `/heritages/${selected.heritage_id}`;
  await page.goto("/");
  const openMenu = async (name: string) => {
    await page.getByRole("button", { name: "Mở điều hướng" }).click();
    await page
      .getByRole("navigation", { name: "Điều hướng chính", exact: true })
      .getByRole("link", { name, exact: true })
      .click();
  };
  await openMenu("Di sản");
  await expect(page).toHaveURL(/\/di-san\/di-tich$/);
  const detailRead = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/v1${legacyDetail}` &&
      response.ok(),
  );
  await page.getByRole("heading", { name: selected.name, exact: true }).click();
  await detailRead;
  expect(new URL(page.url()).pathname).toBe(publicDetail);
  const detailHeading = page.getByRole("heading", {
    name: selected.name,
    level: 1,
  });
  await expect(detailHeading).toBeVisible();
  await page.goto(legacyDetail);
  await expect(detailHeading).toBeVisible();
  await expect(page.locator(".site-header")).toBeVisible();

  await openMenu("Bản đồ");
  await expect(page).toHaveURL(/\/map$/);
  await expect(page.getByTestId("offline-map")).toBeVisible();
  const hanoi = catalog.items.filter((item) => item.province === "Hà Nội");
  for (const category of new Set(
    hanoi.filter((item) => item.location).map((item) => item.category),
  )) {
    await expect(
      page.locator(`.atlas-point.cat-${category}`).first(),
    ).toBeVisible();
  }
  await page.getByRole("button", { name: "Chỉ danh sách" }).click();
  await expect(page.getByLabel("Lọc địa phương")).toHaveValue("Hà Nội");
  await expect(page.locator(".map-result")).toHaveCount(hanoi.length);
  await page.locator(".map-result").filter({ hasText: selected.name }).click();
  await expect(page.locator(".map-preview-card h2")).toHaveText(selected.name);
  await page.getByRole("button", { name: "Chỉ danh sách" }).click();
  await expect(page.getByLabel("Lọc địa phương")).toHaveValue("Hà Nội");
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await expect(page.getByLabel("Lọc địa phương")).toHaveValue("");
  await expect(page.locator(".map-result")).toHaveCount(catalog.items.length);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
});

test("API catalog filtering and reload use persisted records without Preview storage", async ({
  page,
}) => {
  const catalog = await deployedCatalog(page);
  await page.goto("/heritages");
  await expect(page.locator(".heritage-card")).toHaveCount(
    catalog.items.length,
  );
  await page
    .getByRole("combobox", { name: "Địa phương", exact: true })
    .selectOption("Hà Nội");
  const expected = catalog.items.filter((item) => item.province === "Hà Nội");
  await expect(page.locator(".heritage-card")).toHaveCount(expected.length);
  const namesBefore = await page.locator(".heritage-card h2").allTextContents();
  await page.reload();
  await expect(page.locator(".heritage-card")).toHaveCount(expected.length);
  expect(await page.locator(".heritage-card h2").allTextContents()).toEqual(
    namesBefore,
  );
  await expect(page.locator(".preview-banner")).toHaveCount(0);

  await page
    .getByLabel("Tìm di sản", { exact: true })
    .fill("không có di tích thử nghiệm xyz");
  await expect(page.locator(".heritage-card")).toHaveCount(0);
  await expect(
    page.getByText("Không có kết quả phù hợp", { exact: true }),
  ).toBeVisible();
  const response = await page.request.get("/api/v1/heritages?limit=100");
  expect(((await response.json()) as CatalogPage).total).toBe(catalog.total);
});

test("API pages report missing capabilities and connection errors", async ({
  page,
}) => {
  test.setTimeout(45_000);
  const capabilitiesPath = "**/api/v1/capabilities";
  await page.route(capabilitiesPath, async (route) => {
    const response = await route.fetch();
    const capabilities = await response.json();
    await route.fulfill({
      response,
      json: {
        ...capabilities,
        features: {
          ...capabilities.features,
          accounts: false,
          heritage_favorites: false,
          heritage_coordinates: false,
        },
      },
    });
  });
  await page.goto("/dang-ky");
  await expect(page.getByText("Đăng ký chưa được API hỗ trợ")).toBeVisible();
  await page.goto("/bo-suu-tap");
  await expect(page.getByText("API chưa hỗ trợ lưu di sản")).toBeVisible();
  await page.goto("/map");
  await expect(
    page.getByText("API chưa cung cấp catalog có tọa độ"),
  ).toBeVisible();
  await expect(page.getByTestId("offline-map")).toHaveCount(0);

  await page.unroute(capabilitiesPath);
  await page.route(capabilitiesPath, (route) => route.abort("failed"));
  await page.goto("/di-san/di-tich");
  await expect(
    page.getByText("Không kiểm tra được kết nối catalog"),
  ).toBeVisible();
  await expect(page.locator(".heritage-card")).toHaveCount(0);

  await page.goto("/map");
  await expect(
    page.getByText("Không kiểm tra được kết nối bản đồ"),
  ).toBeVisible();
  await expect(page.locator(".site-header")).toBeVisible();
  await page.unroute(capabilitiesPath);
  await page.route("**/api/v1/heritages?*", (route) => route.abort("failed"), {
    times: 1,
  });
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(
    page.getByText("Không tải được danh mục địa điểm"),
  ).toBeVisible();
  await expect(page.getByTestId("offline-map")).toHaveCount(0);
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(page.getByTestId("offline-map")).toBeVisible();
});

test("a place without a slug opens the same red detail page by its catalog ID", async ({
  page,
}) => {
  const { items } = await deployedCatalog(page);
  const selected = items.find((item) => item.slug === "van-mieu-quoc-tu-giam")!;
  const detail = `/heritages/${selected.heritage_id}`;
  await page.route("**/api/v1/heritages?*", async (route) => {
    const response = await route.fetch();
    const catalog = await response.json();
    const record = catalog.items.find(
      (item: { heritage_id: string }) =>
        item.heritage_id === selected.heritage_id,
    );
    delete record.slug;
    await route.fulfill({ response, json: catalog });
  });

  await page.goto(
    `/map?${new URLSearchParams({ selected: selected.heritage_id })}`,
  );
  const detailLink = page
    .locator(".map-preview-card")
    .getByRole("link", { name: "Xem hồ sơ" });
  await expect(detailLink).toHaveAttribute("href", detail);
  await detailLink.click();
  await expect(
    page.getByRole("heading", { name: selected.name, level: 1 }),
  ).toBeVisible();
  await expect(page.locator(".site-header")).toBeVisible();
});

test("a catalog photo enters the guest composer without submitting an AI run", async ({
  page,
}) => {
  const catalog = await deployedCatalog(page);
  const selected = catalog.items.find((item) => item.name.includes("Văn Miếu"));
  expect(selected).toBeTruthy();
  const capabilities = await (
    await page.request.get("/api/v1/capabilities")
  ).json();
  expect(capabilities.features?.heritage_asset_import).toBe(true);
  expect(capabilities.session_bootstrap_required).toBe(false);
  let token = "";
  let sessionsUrl = "";
  const runsCreated: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/v1/runs"
    ) {
      runsCreated.push("POST /api/v1/runs");
    }
  });

  try {
    await page.goto(`/heritages/${selected!.heritage_id}`);
    await page
      .getByRole("button", { name: "Hỏi về di sản", exact: true })
      .click();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("heritage"))
      .toBe(selected!.heritage_id);
    await page
      .locator("main")
      .getByRole("link", { name: "Tiếp tục với tư cách khách", exact: true })
      .click();
    const sessionResponse = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/v1/sessions" &&
        response.request().method() === "POST" &&
        response.status() === 201,
    );
    const imageImported = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
          `/api/v1/heritages/${selected!.heritage_id}/media/${selected!.media[0]!.media_id}/assets` &&
        response.request().method() === "POST" &&
        response.status() === 201,
    );
    await page
      .getByRole("button", { name: "Tạo phiên khách", exact: true })
      .click();
    const response = await sessionResponse;
    token = ((await response.json()) as { access_token: string }).access_token;
    sessionsUrl = response.url();
    await imageImported;
    await expect(
      page.getByText("Đã chọn ảnh từ hồ sơ di sản", { exact: true }),
    ).toBeVisible();
    const attachment = page.locator(".site-qa-photo img");
    await expect(attachment).toBeVisible();
    await expect
      .poll(() =>
        attachment.evaluate((node) => (node as HTMLImageElement).naturalWidth),
      )
      .toBeGreaterThan(0);
    await page
      .getByRole("button", { name: "Bỏ ảnh đã chọn", exact: true })
      .click();
    await expect(page.locator(".site-qa-photo img")).toHaveCount(0);
    expect(runsCreated).toEqual([]);
    const runs = await page.request.get("/api/v1/runs", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(((await runs.json()) as { total: number }).total).toBe(0);
  } finally {
    if (token && sessionsUrl) {
      await page.request.delete(`${sessionsUrl}/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
    }
  }
});
