const { chromium } = require("playwright");
const { unzipSync, zipSync, strFromU8, strToU8 } = require("fflate");
const { createServer } = require("node:http");
const { scryptSync } = require("node:crypto");
const {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

// Synthetic workbook and injected in-memory SQLite only. The actual Vercel
// handler runs, but createRuntime can never select a live PostgreSQL database.
const root = path.resolve(__dirname, "..");
const artifacts = path.join(root, "artifacts/cost-report-vercel-review");
const password = "synthetic-cost-report-password";
const ownerName = "synthetic_cost_owner";
const staffName = "synthetic_cost_staff";
const serials = Array.from(
  { length: 20 },
  (_, index) => `SYNTHETIC-COST-${String(index + 1).padStart(2, "0")}`,
);
const prices = serials.map((_, index) => 10000 + index * 25);
const expectedTotal = prices.reduce((sum, amount) => sum + amount, 0);
const externalRequests = [],
  browserErrors = [],
  rewritten = [];
let browser, listener, store, base, page, dictionaries, formatInr;
mkdirSync(artifacts, { recursive: true });

async function workbook() {
  const { default: writeExcelFile } = await import("write-excel-file/node");
  const data = [
    [
      "Tyre ID",
      "Manufacturer",
      "Condition (New/Used/Remold)",
      "Tyre Type (Radial/Horse)",
      "Previous km",
      "Invoice No",
      "Amount (INR)",
    ],
    ...serials.map((serial, index) => [
      serial,
      index % 2 ? "Apollo" : "MRF",
      "New",
      "Nylon",
      0,
      31001 + index,
      `=100+${index}/4`,
    ]),
  ];
  const original = await writeExcelFile(
    data.map((row, index) =>
      row.map((value, column) => ({
        value,
        type:
          index && column === 6
            ? "Formula"
            : typeof value === "number"
              ? Number
              : String,
        ...(index && column === 6 ? { format: "#,##0.00" } : {}),
      })),
    ),
    { sheet: "Tyres" },
  ).toBuffer();
  const files = unzipSync(original);
  let xml = strFromU8(files["xl/worksheets/sheet1.xml"]);
  prices.forEach((amount, index) => {
    const cell = `G${index + 2}`;
    let replaced = false;
    xml = xml.replace(
      new RegExp(`(<c\\b[^>]*\\br="${cell}"[^>]*>)([\\s\\S]*?)(</c>)`),
      (_, start, body, end) => {
        replaced = true;
        assert.match(body, /<f[>\s]/);
        return (
          start.replace(/\st="[^"]*"/, "") +
          body.replace(/<v>[^<]*<\/v>/g, "") +
          `<v>${amount / 100}</v>` +
          end
        );
      },
    );
    assert.ok(replaced, `synthetic formula ${cell} has a cached price`);
  });
  files["xl/worksheets/sheet1.xml"] = strToU8(xml);
  return Buffer.from(zipSync(files));
}

async function fixture() {
  const [
    { createApp },
    { createSqliteStore },
    { createVercelHandler },
    { default: express },
  ] = await Promise.all([
    import("../server/app.js"),
    import("../server/storage/sqlite.js"),
    import("../server/vercel-handler.js"),
    import("express"),
  ]);
  store = createSqliteStore(":memory:");
  const salt = "synthetic-cost-report-salt";
  const hash = scryptSync(password, salt, 64).toString("hex");
  await store.run(
    "UPDATE users SET username=?,salt=?,hash=? WHERE role='owner'",
    ownerName,
    salt,
    hash,
  );
  await store.run(
    "INSERT INTO users (username,salt,hash,role,active) VALUES (?,?,?,?,?)",
    staffName,
    salt,
    hash,
    "staff",
    1,
  );
  const runtime = createApp({
    store,
    serverless: true,
    notifications: { env: {} },
  });
  const handler = createVercelHandler({
    env: {},
    runtimeFactory: () => runtime,
  });
  const frontend = express();
  frontend.use(express.static(path.join(root, "dist"), { index: false }));
  frontend.get("/{*path}", (request, response) =>
    response.sendFile(path.join(root, "dist/index.html")),
  );
  listener = createServer((request, response) => {
    const url = new URL(request.url, "http://synthetic-vercel.internal");
    if (!url.pathname.startsWith("/api/")) return frontend(request, response);
    const apiPath = url.pathname.slice("/api/".length);
    url.pathname = "/api/index";
    // Reproduce the legacy Vercel compiler's forwarded named capture as well
    // as the explicit rewrite parameter, while retaining real report filters.
    url.searchParams.set("__fleetPath", apiPath);
    url.searchParams.set("path", apiPath);
    rewritten.push({ route: apiPath, query: url.search });
    request.url = url.pathname + url.search;
    // Vercel's Node helper may expose an already-parsed own query property.
    // Rewriting only request.url must not leave routing metadata in that copy.
    Object.defineProperty(request, "query", {
      value: Object.fromEntries(url.searchParams),
      configurable: true,
      enumerable: true,
      writable: true,
    });
    return handler(request, response);
  });
  await new Promise((resolve) => listener.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${listener.address().port}`;
}

async function signIn(username) {
  const context = await browser.newContext({
    viewport: { width: 375, height: 900 },
    serviceWorkers: "block",
  });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (["http:", "https:"].includes(url.protocol) && url.origin !== base) {
      externalRequests.push(url.origin);
      return route.abort();
    }
    return route.continue();
  });
  const next = await context.newPage();
  next.on("pageerror", (error) => browserErrors.push(error.message));
  await next.goto(base);
  await next.locator('input[name="username"]').fill(username);
  await next.locator('input[name="password"]').fill(password);
  await next
    .getByRole("button", { name: dictionaries.en.submitLogin, exact: true })
    .click();
  await next
    .getByRole("heading", { name: dictionaries.en.fleetOverview, exact: true })
    .waitFor();
  return { context, page: next };
}

async function costResponse(action) {
  const pending = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/reports/costs",
  );
  await action();
  const response = await pending;
  const data = await response.json();
  assert.equal(
    response.status(),
    200,
    `Vercel cost report rejected its forwarded query: ${JSON.stringify(data)}`,
  );
  await page.waitForFunction(() => !document.querySelector(".cost-loading"));
  return data;
}

async function main() {
  dictionaries = await import("../src/i18n.js");
  ({ formatInr } = await import("../shared/costs.js"));
  const { presetRange } = await import("../shared/reports.js");
  await fixture();
  browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.BROWSER_PATH ||
      (existsSync(chromium.executablePath())
        ? chromium.executablePath()
        : "/usr/bin/chromium"),
    args: ["--no-sandbox"],
  });
  const owner = await signIn(ownerName);
  page = owner.page;
  await page
    .getByRole("button", { name: dictionaries.en.addTyre, exact: true })
    .click();
  await page
    .locator("dialog .add-tyre-import")
    .getByRole("button", { name: dictionaries.en.importTyres, exact: true })
    .click();
  await page.locator("dialog input[type=file]").setInputFiles({
    name: "synthetic-20-new-tyres.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await workbook(),
  });
  const confirm = page.locator("dialog .dialog-footer").getByRole("button", {
    name: dictionaries.en.importTyreConfirm.replace("{count}", "20"),
    exact: true,
  });
  await confirm.waitFor();
  assert.match(
    await page.locator("dialog .import-summary").textContent(),
    /20 Ready/,
  );
  await confirm.click();
  await page.locator("dialog").waitFor({ state: "detached" });
  const state = await (
    await owner.context.request.get(base + "/api/state")
  ).json();
  assert.equal(state.tyres.length, 20);
  assert.equal(state.costs.length, 20);
  assert.equal(
    state.costs.reduce((sum, row) => sum + row.amountPaise, 0),
    expectedTotal,
  );

  await page
    .locator(".mobile-nav-items")
    .getByRole("button", { name: dictionaries.en.reports, exact: true })
    .click();
  assert.equal(
    await page
      .locator(".fleet-tally-metrics > div:first-child strong")
      .textContent(),
    "20",
  );
  const data = await costResponse(() =>
    page
      .locator(".report-view-switch")
      .getByRole("button", { name: dictionaries.en.costReport, exact: true })
      .click(),
  );
  assert.equal(data.totals.purchaseCount, 20);
  assert.equal(data.totals.purchasePaise, expectedTotal);
  assert.equal(data.totals.totalPaise, expectedTotal);
  assert.equal(data.unpricedCount, 0);
  assert.equal(data.series.length, 1);
  assert.equal(data.series[0].purchasePaise, expectedTotal);
  assert.equal(await page.locator(".cost-ledger tbody tr").count(), 20);
  assert.equal(
    await page.locator(".cost-total").first().locator("strong").textContent(),
    formatInr(expectedTotal),
  );
  const range = presetRange("thisMonth");
  assert.equal(
    await page.locator(".cost-report-filters input").nth(0).inputValue(),
    range.from.split("-").reverse().join("/"),
  );
  assert.equal(
    await page.locator(".cost-report-filters input").nth(1).inputValue(),
    range.to.split("-").reverse().join("/"),
  );
  assert.deepEqual(
    (await page.locator(".cost-invoice").allTextContents()).sort(),
    Array.from({ length: 20 }, (_, index) => String(31001 + index)).sort(),
  );
  const bar = await page
    .locator(".cost-chart-purchase")
    .first()
    .evaluate((element) => ({
      height: element.getBoundingClientRect().height,
    }));
  assert.ok(bar.height > 0, "recorded purchases produce a visible chart bar");
  await page.locator(".cost-totals").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: path.join(artifacts, "twenty-purchases-total.png"),
  });
  await page
    .locator(".cost-chart-card")
    .evaluate((element) => element.scrollIntoView({ block: "start" }));
  await page.screenshot({
    path: path.join(artifacts, "twenty-purchases-chart.png"),
  });

  const selects = page.locator(".cost-report-filters select");
  const branded = await costResponse(() =>
    selects.nth(1).selectOption("Apollo"),
  );
  assert.equal(branded.rows.length, 10);
  assert.equal(
    branded.totals.totalPaise,
    prices
      .filter((_, index) => index % 2)
      .reduce((sum, amount) => sum + amount, 0),
  );
  const remolds = await costResponse(() =>
    selects.nth(2).selectOption("remold"),
  );
  assert.equal(remolds.rows.length, 0);
  assert.equal(remolds.totals.totalPaise, 0);
  await costResponse(() => selects.nth(2).selectOption("purchase"));
  await costResponse(() => selects.nth(1).selectOption(""));
  const daily = await costResponse(() => selects.nth(3).selectOption("day"));
  assert.equal(daily.totals.purchaseCount, 20);
  assert.equal(daily.series[0].period, state.costs[0].date);
  assert.equal(await page.locator(".cost-ledger tbody tr").count(), 20);

  const downloadEvent = page.waitForEvent("download");
  await page.locator(".cost-report .page-heading button").click();
  const download = await downloadEvent;
  const csv = readFileSync(await download.path(), "utf8");
  assert.equal(csv.trim().split(/\r?\n/).length, 21);
  for (const serial of serials) assert.ok(csv.includes(serial));
  await owner.context.close();

  const staff = await signIn(staffName);
  page = staff.page;
  await page
    .locator(".mobile-nav-items")
    .getByRole("button", { name: dictionaries.en.reports, exact: true })
    .click();
  assert.equal(await page.locator(".report-view-switch").count(), 0);
  assert.equal(await page.locator(".cost-report").count(), 0);
  const denied = await staff.context.request.get(
    base + "/api/reports/costs?" + new URLSearchParams(range),
  );
  assert.equal(denied.status(), 403);
  assert.deepEqual(await denied.json(), { error: "ownerOnly" });
  const staffState = await (
    await staff.context.request.get(base + "/api/state")
  ).json();
  assert.equal(staffState.costs, undefined);
  assert.ok(
    rewritten.some(
      (entry) =>
        entry.route === "reports/costs" &&
        entry.query.includes("path=reports%2Fcosts"),
    ),
  );
  assert.deepEqual(externalRequests, []);
  assert.deepEqual(browserErrors, []);
  writeFileSync(
    path.join(artifacts, "coverage.json"),
    JSON.stringify(
      {
        syntheticTyres: 20,
        syntheticInvoices: 20,
        exactTotalPaise: expectedTotal,
        vercelHandler: true,
        legacyCompilerPathCapture: true,
        vercelParsedQuery: true,
        filters: ["current month", "brand", "kind", "day"],
        staffDenied: true,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: 20 synthetic imported purchases appear in the actual Vercel-routed cost report, chart, invoice rows and CSV; filters work and staff remains denied.",
  );
}
main()
  .catch(async (error) => {
    console.error(error);
    process.exitCode = 1;
    if (page && !page.isClosed())
      await page
        .screenshot({ path: path.join(artifacts, "failure.png") })
        .catch(() => {});
  })
  .finally(async () => {
    if (browser) await browser.close();
    if (listener) {
      listener.closeAllConnections();
      await new Promise((resolve) => listener.close(resolve));
    }
    if (store) await store.close();
  });
