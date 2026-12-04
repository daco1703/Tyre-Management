import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { parse as parseQuery } from "node:querystring";
import { randomBytes, scryptSync } from "node:crypto";
import { TYRE_HEADERS, previewTyreImport } from "../shared/tyre-import.js";
import { applyAction, emptyState } from "../shared/model.js";
import { costReportFor } from "../shared/cost-report.js";
import { stateForUser } from "../shared/state-view.js";
import { createSqliteStore } from "../server/storage/sqlite.js";
import { createApp } from "../server/app.js";
import { createVercelHandler, restoreApiPath } from "../server/vercel-handler.js";

const amountPaise = 1250075;
const totalPaise = amountPaise * 20;
const password = "public-cost-routing-test-password";
function twentyReceipts() {
  const preview = previewTyreImport([
    TYRE_HEADERS,
    ...Array.from({ length: 20 }, (_, index) => [
      `COST-ROUTING-${String(index + 1).padStart(3, "0")}`,
      "MRF",
      "New",
      "Nylon",
      0,
      11303,
      "12,500.75",
    ]),
  ]);
  assert.equal(preview.rows.length, 20);
  assert.ok(preview.rows.every((row) => row.errors.length === 0));
  return preview.rows.map((row) => row.value);
}
const expectedTotals = {
  purchasePaise: totalPaise,
  remoldPaise: 0,
  totalPaise,
  purchaseCount: 20,
  remoldCount: 0,
};
const expectReport = (report) => {
  assert.deepEqual(report.totals, expectedTotals);
  assert.equal(report.rows.length, 20);
  assert.equal(report.unpricedCount, 0);
};

test("original request URLs also clear routing metadata from Vercel's parsed query", () => {
  const filters = { from: "2026-12-01", to: "2026-12-04", brand: ["MRF", "Apollo"] };
  const request = {
    url: "/api/reports/costs?from=2026-12-01&to=2026-12-04&brand=MRF&brand=Apollo",
  };
  Object.defineProperty(request, "query", {
    configurable: true,
    get: () => ({ ...filters, __fleetPath: "reports/costs", path: "reports/costs" }),
  });
  assert.equal(restoreApiPath(request), true);
  assert.equal(new URL(request.url, "http://local.test").pathname, "/api/reports/costs");
  assert.deepEqual(request.query, filters);
  assert.deepEqual(new URL(request.url, "http://local.test").searchParams.getAll("brand"), ["MRF", "Apollo"]);
});

test("twenty invoice-bearing imports retain all costs through serialization and owner projection", () => {
  const state = applyAction(
    emptyState(),
    {
      kind: "importTyres",
      payload: { tyres: twentyReceipts() },
    },
    "synthetic.staff",
    new Date("2026-12-04T10:00:00+05:30"),
  );
  assert.equal(state.tyres.length, 20);
  assert.equal(state.costs.length, 20);
  assert.ok(
    state.costs.every(
      (cost) => cost.amountPaise === amountPaise && cost.invoiceNo === "11303",
    ),
  );
  const restored = JSON.parse(JSON.stringify(state));
  expectReport(
    costReportFor(stateForUser(restored, { role: "owner" }), {
      from: "2026-12-01",
      to: "2026-12-04",
      kind: "",
      brand: "",
      groupBy: "month",
    }),
  );
  assert.equal(
    Object.hasOwn(stateForUser(restored, { role: "staff" }), "costs"),
    false,
  );
  assert.equal(
    restored.costs.length,
    20,
    "redaction must not mutate the persisted ledger",
  );
});

async function fixture(t, preParsedQuery) {
  const store = createSqliteStore(":memory:");
  const salt = randomBytes(16).toString("hex");
  await store.run(
    "UPDATE users SET username=?,salt=?,hash=? WHERE role='owner'",
    "cost.owner",
    salt,
    scryptSync(password, salt, 64).toString("hex"),
  );
  const runtime = createApp({ store, serverless: true });
  const handler = createVercelHandler({
    env: { VERCEL: "1" },
    runtimeFactory: () => runtime,
  });
  const server = http.createServer((req, res) => {
    if (preParsedQuery) {
      // Vercel's Node helper can capture the rewritten URL before the app
      // restores it. A later req.url change does not clear this own property.
      const captured = parseQuery(req.url.split("?")[1] || "");
      Object.defineProperty(req, "query", {
        configurable: true,
        enumerable: true,
        get() {
          Object.defineProperty(req, "query", {
            configurable: true,
            enumerable: true,
            writable: true,
            value: captured,
          });
          return captured;
        },
        set(value) {
          Object.defineProperty(req, "query", {
            configurable: true,
            enumerable: true,
            writable: true,
            value,
          });
        },
      });
    }
    void handler(req, res);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await store.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const req = async (url, body, cookie) => {
    const response = await fetch(base + url, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(10000),
    });
    return {
      status: response.status,
      data: await response.json(),
      cookie: response.headers.get("set-cookie")?.split(";")[0],
    };
  };
  const owner = await req("/api/login", { username: "cost.owner", password });
  assert.equal(owner.status, 200);
  assert.equal(
    (
      await req(
        "/api/team/create",
        { username: "cost.staff", password },
        owner.cookie,
      )
    ).status,
    201,
  );
  const staff = await req("/api/login", { username: "cost.staff", password });
  assert.equal(staff.status, 200);
  const imported = await req(
    "/api/actions",
    {
      kind: "importTyres",
      revision: 0,
      payload: { tyres: twentyReceipts() },
    },
    staff.cookie,
  );
  assert.equal(imported.status, 200);
  assert.equal(imported.data.tyres.length, 20);
  assert.equal(Object.hasOwn(imported.data, "costs"), false);
  const saved = JSON.parse(
    (await store.get("SELECT value FROM settings WHERE key=?", "state")).value,
  );
  assert.equal(saved.costs.length, 20);
  assert.equal(
    saved.costs.reduce((sum, cost) => sum + cost.amountPaise, 0),
    totalPaise,
  );
  const day = saved.events[0].date;
  const filters = new URLSearchParams({
    from: `${day.slice(0, 7)}-01`,
    to: day,
    kind: "",
    brand: "",
    groupBy: "month",
  }).toString();
  return { req, owner, staff, filters };
}

for (const preParsedQuery of [false, true]) {
  test(`owner costing survives compiled routing metadata (${preParsedQuery ? "Vercel own query helper" : "Express query getter"})`, async (t) => {
    const { req, owner, staff, filters } = await fixture(t, preParsedQuery);
    const direct = await req(
      `/api/reports/costs?${filters}`,
      undefined,
      owner.cookie,
    );
    assert.equal(direct.status, 200);
    expectReport(direct.data);

    // Verified using @vercel/routing-utils 6.6.1: the retired :path* source
    // appends path=$1 alongside the explicitly requested __fleetPath=$1.
    const legacyCompiled = `/api/index?__fleetPath=reports/costs&path=reports/costs&${filters}`;
    const legacy = await req(legacyCompiled, undefined, owner.cookie);
    assert.equal(legacy.status, 200, JSON.stringify(legacy.data));
    expectReport(legacy.data);

    // Matching source/destination names use only the reserved metadata key.
    const reserved = `/api/index?__fleetPath=reports/costs&${filters}`;
    const modern = await req(reserved, undefined, owner.cookie);
    assert.equal(modern.status, 200, JSON.stringify(modern.data));
    expectReport(modern.data);

    assert.equal((await req(reserved, undefined, staff.cookie)).status, 403);
    assert.equal((await req(reserved)).status, 401);
  });

  test(`routing cleanup preserves filters and rejects unknown or duplicate user filters (${preParsedQuery ? "own query" : "getter"})`, async (t) => {
    const { req, owner, filters } = await fixture(t, preParsedQuery);
    const destination = `/api/index?__fleetPath=reports/costs&path=reports/costs&${filters}`;
    for (const url of [
      `${destination}&unknown=1`,
      `${destination}&brand=Apollo`, // Existing brand="" must remain a duplicate.
      `${destination}&from=2026-01-01`,
      `/api/index?__fleetPath=reports/costs&path=not-the-route&${filters}`,
      `/api/index?__fleetPath=reports/costs&path=reports/costs&path=other&${filters}`,
      `/api/reports/costs?path=reports/costs&${filters}`, // No explicit rewrite metadata.
    ]) {
      const denied = await req(url, undefined, owner.cookie);
      assert.equal(denied.status, 400, url);
      assert.equal(denied.data.error, "invalidCostFilter");
    }
    const validBrand = new URLSearchParams(filters);
    validBrand.set("brand", "MRF");
    const filtered = await req(
      `/api/index?__fleetPath=reports/costs&path=reports/costs&${validBrand}`,
      undefined,
      owner.cookie,
    );
    assert.equal(filtered.status, 200, JSON.stringify(filtered.data));
    expectReport(filtered.data);
    const emptyBrand = new URLSearchParams(filters);
    emptyBrand.set("brand", "Apollo");
    const none = await req(
      `/api/index?__fleetPath=reports/costs&${emptyBrand}`,
      undefined,
      owner.cookie,
    );
    assert.equal(none.status, 200, JSON.stringify(none.data));
    assert.equal(none.data.totals.totalPaise, 0);
    assert.equal(none.data.rows.length, 0);
  });
}
