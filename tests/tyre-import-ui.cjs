const { chromium } = require("playwright");
const { unzipSync, zipSync, strFromU8, strToU8 } = require("fflate");
const { spawn, spawnSync } = require("node:child_process");
const {
  existsSync,
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
} = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");

// All workbook contents are synthetic. Never replace these with an uploaded
// workbook, real tyre IDs, invoice numbers or fleet purchase amounts.
const root = path.resolve(__dirname, "..");
const temp = mkdtempSync(path.join(tmpdir(), "shepards-tyre-import-ui-"));
const base = `http://127.0.0.1:${process.env.TYRE_IMPORT_TEST_PORT || 3165}`;
const artifacts = path.join(root, "artifacts/tyre-import-review");
const owner = "tyre_import_owner";
const password = "synthetic-tyre-import-password";
const manualSerial = "SYNTHETIC-MANUAL-NYLON";
const importedSerials = ["SYNTHETIC-FORMULA-1", "SYNTHETIC-FORMULA-2"];
const environment = {
  ...process.env,
  DATABASE_URL: "",
  POSTGRES_URL: "",
  VERCEL: "0",
  PUBLIC_ORIGIN: "",
  TRUST_PROXY: "0",
  DATABASE_PATH: path.join(temp, "import.sqlite"),
  FCM_SERVICE_ACCOUNT: "",
  APNS_KEY: "",
  VAPID_PRIVATE_KEY: "",
};
mkdirSync(artifacts, { recursive: true });
const seeded = spawnSync(
  process.execPath,
  [
    "--input-type=module",
    "-e",
    `
  import {createApp} from './server/app.js';
  import {scryptSync} from 'node:crypto';
  const {db}=createApp({dbPath:process.env.DATABASE_PATH});
  const salt='synthetic-tyre-import-salt';
  db.prepare("UPDATE users SET username=?,salt=?,hash=? WHERE role='owner'")
    .run('tyre_import_owner',salt,scryptSync('synthetic-tyre-import-password',salt,64).toString('hex'));
  db.close();
`,
  ],
  { cwd: root, env: environment, encoding: "utf8" },
);
assert.equal(seeded.status, 0, seeded.stderr);
const server = spawn(process.execPath, ["server/index.js"], {
  cwd: root,
  env: { ...environment, NODE_ENV: "production", PORT: new URL(base).port },
  stdio: "pipe",
});
let logs = "",
  browser,
  context,
  page,
  dictionaries,
  formatInr,
  locale = "en";
const errors = [],
  externalRequests = [];
server.stdout.on("data", (data) => {
  logs += data;
});
server.stderr.on("data", (data) => {
  logs += data;
});
const t = (key) => dictionaries[locale][key] || dictionaries.en[key] || key;

async function syntheticWorkbook() {
  const { default: writeExcelFile } = await import("write-excel-file/node");
  const { default: readExcelFile } = await import("read-excel-file/node");
  const headers = [
    "Tyre ID",
    "Manufacturer",
    "Condition (New/Used/Remold)",
    "Tyre Type (Radial/Horse)",
    "Previous km",
    "Invoice No",
    "Amount (INR)",
  ];
  const data = [
    headers,
    [importedSerials[0], "MRF", "New", "Nylon", 0, 21001, "=100+23.45"],
    [importedSerials[1], "Apollo", "Used", "Horse", 150, 21002, "=600+78.90"],
    ["SYNTHETIC-MISSING-BRAND", "", "New", "Nylon", 0, 21003, "=0.50+0.25"],
    [
      "SYNTHETIC-FRACTION-INVOICE",
      "CEAT",
      "New",
      "Nylon",
      0,
      21004.5,
      "=50+2.10",
    ],
  ];
  const buffer = await writeExcelFile(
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

  // A spreadsheet editor normally stores <f>formula</f><v>cached result</v>.
  // The writer does not calculate formulas, so add only our known test results.
  const files = unzipSync(buffer);
  const sheet = "xl/worksheets/sheet1.xml";
  let xml = strFromU8(files[sheet]);
  for (const [cell, value] of [
    ["G2", 123.45],
    ["G3", 678.9],
    ["G4", 0.75],
    ["G5", 52.1],
  ]) {
    let found = false;
    xml = xml.replace(
      new RegExp(`(<c\\b[^>]*\\br="${cell}"[^>]*>)([\\s\\S]*?)(</c>)`),
      (_, start, body, end) => {
        found = true;
        assert.match(body, /<f[>\s]/, `${cell} is a real formula cell`);
        return (
          start.replace(/\st="[^"]*"/, "") +
          body.replace(/<v>[^<]*<\/v>/g, "") +
          `<v>${value}</v>` +
          end
        );
      },
    );
    assert.ok(found, `synthetic cached formula ${cell} exists`);
  }
  files[sheet] = strToU8(xml);
  const workbook = Buffer.from(zipSync(files));
  const sheets = await readExcelFile(workbook);
  assert.equal(sheets[0].sheet, "Tyres");
  assert.equal(
    typeof sheets[0].data[1][5],
    "number",
    "invoice remains an Excel Number cell",
  );
  assert.equal(sheets[0].data[1][5], 21001);
  assert.equal(
    typeof sheets[0].data[1][6],
    "number",
    "cached formula reads as a Number",
  );
  assert.equal(sheets[0].data[1][6], 123.45);
  return workbook;
}

async function language(next) {
  if (locale === next) return;
  await page.locator(".language-switch:visible").first().click();
  await page.waitForFunction(
    (lang) => document.documentElement.lang === lang,
    next,
  );
  locale = next;
}
async function inventory() {
  const mobile = await page.locator(".mobile-nav-items").isVisible();
  await page
    .locator(mobile ? ".mobile-nav-items" : ".sidebar .nav-items")
    .getByRole("button", { name: t("inventory"), exact: true })
    .click();
}
async function closeDialog() {
  await page.locator("dialog[open] .dialog-header button").click();
  await page.locator("dialog").waitFor({ state: "detached" });
}
async function addTyre() {
  await page
    .locator(".page-heading")
    .getByRole("button", { name: t("addTyre"), exact: true })
    .click();
  const option = page.locator(
    'dialog select[name="construction"] option[value="nylon"]',
  );
  assert.equal(
    await option.textContent(),
    locale === "hi" ? "नायलॉन" : "Nylon",
  );
  assert.equal(await page.locator('dialog input[name="invoiceNo"]').count(), 1);
  assert.equal(await page.locator('dialog input[name="amount"]').count(), 1);
}
async function openTyre(serial) {
  await page.locator(".inventory-toolbar input").first().fill(serial);
  await page.locator(".tyre-row").filter({ hasText: serial }).click();
  await page.locator("dialog .tyre-detail-summary").waitFor();
}
async function editConstruction(serial, construction) {
  await openTyre(serial);
  await page
    .locator("dialog")
    .getByRole("button", { name: t("editTyre"), exact: true })
    .click();
  assert.equal(
    await page
      .locator('dialog select[name="construction"] option[value="nylon"]')
      .textContent(),
    locale === "hi" ? "नायलॉन" : "Nylon",
  );
  await page
    .locator('dialog select[name="construction"]')
    .selectOption(construction);
  await page
    .locator("dialog")
    .getByRole("button", { name: t("save"), exact: true })
    .click();
  await page.locator("dialog").waitFor({ state: "detached" });
}
async function preview(workbook) {
  await addTyre();
  await page
    .locator("dialog .add-tyre-import")
    .getByRole("button", { name: t("importTyres"), exact: true })
    .click();
  await page.locator("dialog .import-file input[type=file]").setInputFiles({
    name: "synthetic-numeric-invoice-tyres.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: workbook,
  });
  const confirm = page
    .locator("dialog .dialog-footer")
    .getByRole("button", {
      name: t("importTyreConfirm").replace("{count}", "2"),
      exact: true,
    });
  await confirm.waitFor();
  assert.equal(await confirm.isEnabled(), true);
  assert.equal(await page.locator("dialog .import-table tbody tr").count(), 4);
  assert.equal(await page.locator("dialog tr.import-row-error").count(), 2);
  assert.match(
    await page.locator("dialog .import-summary strong").textContent(),
    /^2 /,
  );
  const rows = page.locator("dialog .import-table tbody tr");
  assert.equal(
    await rows.nth(0).locator("td").nth(4).textContent(),
    locale === "hi" ? "नायलॉन" : "Nylon",
  );
  for (const [index, invoiceNo, amount] of [
    [0, "21001", 12345],
    [1, "21002", 67890],
    [2, "21003", 75],
  ]) {
    assert.equal(
      await rows.nth(index).locator("td").nth(6).textContent(),
      invoiceNo,
    );
    assert.equal(
      await rows.nth(index).locator("td").nth(7).textContent(),
      formatInr(amount, locale),
    );
  }
  assert.ok(
    (await rows.nth(2).locator("td").last().textContent()).includes(
      t("importTyreBrandInvalid"),
    ),
  );
  assert.equal(
    await rows.nth(3).locator("td").nth(7).textContent(),
    formatInr(5210, locale),
    "valid amount remains visible when its invoice is invalid",
  );
  assert.ok(
    (await rows.nth(3).locator("td").last().textContent()).includes(
      t("invalidInvoice"),
    ),
  );
  const dimensions = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  assert.ok(
    dimensions.scroll <= dimensions.width + 1,
    "mobile preview scrolls inside its table, not the document",
  );
  await page.screenshot({
    path: path.join(artifacts, `numeric-invoices-${locale}.png`),
  });
  return confirm;
}

async function main() {
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      if ((await fetch(base + "/api/health")).ok) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (attempt === 79)
      throw Error("Import fixture server did not start: " + logs);
  }
  dictionaries = await import("../src/i18n.js");
  ({ formatInr } = await import("../shared/costs.js"));
  const workbook = await syntheticWorkbook();
  browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.BROWSER_PATH ||
      (existsSync(chromium.executablePath())
        ? chromium.executablePath()
        : "/usr/bin/chromium"),
    args: ["--no-sandbox"],
  });
  context = await browser.newContext({
    viewport: { width: 960, height: 900 },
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
  page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base);
  await page.locator('input[name="username"]').fill(owner);
  await page.locator('input[name="password"]').fill(password);
  await page
    .getByRole("button", { name: t("submitLogin"), exact: true })
    .click();
  await page
    .getByRole("heading", { name: t("fleetOverview"), exact: true })
    .waitFor();
  await addTyre();
  await page.locator('dialog input[name="serial"]').fill(manualSerial);
  await page
    .locator('dialog select[name="construction"]')
    .selectOption("nylon");
  await page
    .locator('dialog input[name="invoiceNo"]')
    .fill("SYNTHETIC-MANUAL-INV");
  await page.locator('dialog input[name="amount"]').fill("321.45");
  await page
    .locator("dialog")
    .getByRole("button", { name: t("save"), exact: true })
    .click();
  await page.locator("dialog").waitFor({ state: "detached" });
  await inventory();
  await openTyre(manualSerial);
  assert.equal(
    await page.locator("dialog .construction-tag").textContent(),
    "Nylon",
  );
  await closeDialog();
  await editConstruction(manualSerial, "horse");
  await page.setViewportSize({ width: 375, height: 900 });
  await preview(workbook);
  await closeDialog();
  await language("hi");
  await editConstruction(manualSerial, "nylon");
  await openTyre(manualSerial);
  assert.equal(
    await page.locator("dialog .construction-tag").textContent(),
    "नायलॉन",
  );
  await closeDialog();
  const confirm = await preview(workbook);
  await confirm.click();
  await page.locator("dialog").waitFor({ state: "detached" });
  const response = await context.request.get(base + "/api/state");
  assert.equal(response.status(), 200);
  const state = await response.json();
  assert.equal(state.tyres.length, 3);
  assert.equal(
    state.costs.length,
    3,
    "identity edits and skipped rows create no purchase costs",
  );
  for (const [index, amountPaise, construction] of [
    [0, 12345, "nylon"],
    [1, 67890, "horse"],
  ]) {
    const tyre = state.tyres.find(
      (record) => record.serial === importedSerials[index],
    );
    assert.ok(tyre);
    assert.equal(tyre.construction, construction);
    const cost = state.costs.find((record) => record.tyreId === tyre.id);
    assert.equal(cost.invoiceNo, String(21001 + index));
    assert.equal(cost.amountPaise, amountPaise);
    assert.equal(cost.actor, owner);
    assert.equal(
      state.events.find((event) => event.id === cost.eventId).actor,
      owner,
    );
  }
  await openTyre(importedSerials[0]);
  assert.equal(
    await page.locator("dialog .construction-tag").textContent(),
    "नायलॉन",
  );
  await closeDialog();
  await language("en");
  await openTyre(importedSerials[0]);
  assert.equal(
    await page.locator("dialog .construction-tag").textContent(),
    "Nylon",
  );
  assert.deepEqual(
    externalRequests,
    [],
    "only the isolated local fixture receives network requests",
  );
  assert.deepEqual(errors, []);
  writeFileSync(
    path.join(artifacts, "coverage.json"),
    JSON.stringify(
      {
        syntheticWorkbook: true,
        numericInvoiceCells: true,
        cachedFormulaAmountCells: true,
        readyRows: 2,
        skippedRows: 2,
        languages: ["en", "hi"],
        nylon: ["manual add", "owner edit", "Excel preview", "saved detail"],
        width: 375,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: synthetic numeric invoices/cached formula amounts preview and import; invalid rows stay out; Nylon add/edit/import/detail works in English and Hindi.",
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
    server.kill("SIGTERM");
    if (server.exitCode === null)
      await new Promise((resolve) => server.once("exit", resolve));
    rmSync(temp, { recursive: true, force: true });
  });
