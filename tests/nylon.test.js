import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { constructions } from "../shared/catalogue.js";
import {
  applyAction,
  emptyState,
  tyreKm,
  tyreMatchesEvent,
  validateManagementState,
} from "../shared/model.js";
import { en, hi } from "../src/i18n.js";
import { validateDatabaseBackup } from "../server/recovery.js";
import { createApp } from "../server/app.js";
import { createSqliteStore } from "../server/storage/sqlite.js";

const clock = new Date("2026-12-04T10:00:00+05:30");
const act = (state, kind, payload, actor = "test.staff") =>
  applyAction(state, { kind, payload }, actor, clock);
const tyre = (serial, extra = {}) => ({
  serial,
  brand: "MRF",
  type: "new",
  construction: "nylon",
  invoiceNo: `TEST-${serial}`,
  amount: "1000.25",
  ...extra,
});
const vehicle = () => ({
  registration: "NYLONTEST1",
  hasSpare: true,
  odometer: 1000,
});
const identity = (item) => ({
  serial: item.serial,
  brand: item.brand,
  construction: item.construction || null,
});

test("Nylon is an additive third choice with English and Hindi labels and guidance", () => {
  assert.deepEqual(constructions, ["radial", "horse", "nylon"]);
  assert.equal(en.construction_radial, "Radial");
  assert.equal(en.construction_horse, "Horse");
  assert.equal(en.construction_nylon, "Nylon");
  assert.equal(hi.construction_horse, "Horse");
  assert.equal(hi.construction_nylon, "नायलॉन");
  assert.match(en.invalidConstruction, /Radial.*Horse.*Nylon/);
  assert.match(hi.invalidConstruction, /रेडियल.*Horse.*नायलॉन/);
  for (const dictionary of [en, hi]) {
    assert.match(dictionary.importTyreDefaults, /Nylon/);
    assert.match(dictionary.invalidInvoice, /15/);
  }
});

test("new, used and remold Nylon receipts retain independent conditions, invoices and defaults", () => {
  let state = emptyState();
  for (const type of ["new", "used", "remold"])
    state = act(
      state,
      "addTyre",
      tyre(`NYLON-${type}`, { type, distance: type === "new" ? 0 : 12000 }),
    );
  assert.equal(state.tyres.length, 3);
  assert.ok(
    state.tyres.every(
      (item) => item.construction === "nylon" && item.status === "stock",
    ),
  );
  assert.deepEqual(
    state.tyres.map((item) => item.type),
    ["new", "used", "remold"],
  );
  assert.deepEqual(
    state.tyres.map((item) => item.remolds),
    [0, 0, 1],
  );
  assert.deepEqual(
    state.tyres.map((item) => item.distance),
    [0, 12000, 12000],
  );
  assert.equal(state.costs.length, 3);
  assert.ok(state.events.every((event) => event.construction === "nylon"));
  assert.deepEqual(validateManagementState(state), {});
  assert.throws(
    () =>
      act(state, "addTyre", tyre("INVALID", { construction: "unsupported" })),
    /invalidConstruction/,
  );
});

test("Nylon construction survives fitment, inspection, remolding, mileage, scrap and sale", () => {
  let state = act(emptyState(), "addVehicle", vehicle());
  state = act(state, "addTyre", tyre("NYLON-LIFECYCLE"));
  const tyreId = state.tyres[0].id,
    vehicleId = state.vehicles[0].id;
  state = act(state, "fit", { tyreId, vehicleId, slot: "FL", odometer: 1000 });
  state = act(state, "inspectVehicle", {
    vehicleId,
    inspectedOn: "2026-12-04",
    allTyresChecked: true,
    nsdMeasurements: [{ tyreId, slot: "FL", averagePercent: 72 }],
  });
  const inspection = state.events.at(-1);
  assert.equal(inspection.inspectedTyres[0].construction, "nylon");
  state = act(state, "remove", {
    tyreId,
    odometer: 1500,
    destination: "remolding",
    vendor: "Sharvayu",
  });
  state = act(state, "remold", {
    tyreId,
    vendor: "Sharvayu",
    invoiceNo: "TEST-RM-NYLON",
    amount: "400.50",
  });
  assert.equal(state.tyres[0].construction, "nylon");
  assert.equal(state.tyres[0].type, "remold");
  assert.equal(state.tyres[0].nsd.averagePercent, 100);
  assert.equal(state.tyres[0].remolds, 1);
  state = act(state, "fit", { tyreId, vehicleId, slot: "FR", odometer: 1500 });
  state = act(state, "remove", {
    tyreId,
    odometer: 1700,
    destination: "scrapped",
    scrapReason: "burst",
  });
  state = act(state, "sell", { tyreId, note: "Synthetic test sale" });
  assert.equal(state.tyres[0].construction, "nylon");
  assert.equal(state.tyres[0].status, "sold");
  assert.equal(tyreKm(state.tyres[0], state), 700);
  assert.equal(state.costs.length, 2);
  assert.equal(state.events.at(-1).construction, "nylon");
  assert.ok(tyreMatchesEvent(state.tyres[0], inspection));
  assert.deepEqual(validateManagementState(state), {});
});

test("audited construction corrections preserve legacy records and the fitted tyre identity", () => {
  let state = act(emptyState(), "addVehicle", vehicle());
  for (const construction of ["radial", "horse", null])
    state = act(
      state,
      "addTyre",
      tyre(`LEGACY-${construction}`, { construction }),
    );
  const preserved = structuredClone(state.tyres.slice(1));
  const tyreId = state.tyres[0].id,
    vehicleId = state.vehicles[0].id;
  state = act(state, "fit", { tyreId, vehicleId, slot: "FL", odometer: 1000 });
  const fitted = structuredClone(state.tyres[0]);
  const history = structuredClone(state.events),
    costs = structuredClone(state.costs);
  state = act(
    state,
    "updateTyre",
    { tyreId, construction: "nylon", expectedIdentity: identity(fitted) },
    "test.owner",
  );
  const updated = state.tyres[0];
  assert.equal(updated.construction, "nylon");
  for (const key of [
    "id",
    "serial",
    "status",
    "vehicleId",
    "slot",
    "fittedAt",
    "distance",
    "remolds",
    "type",
    "nsd",
  ])
    assert.deepEqual(updated[key], fitted[key], key);
  assert.deepEqual(state.tyres.slice(1), preserved);
  assert.deepEqual(state.events.slice(0, -1), history);
  assert.deepEqual(state.costs, costs);
  assert.equal(state.events.at(-1).before.construction, "radial");
  assert.equal(state.events.at(-1).after.construction, "nylon");
  assert.equal(state.events.at(-1).actor, "test.owner");
  state = act(
    state,
    "updateTyre",
    { tyreId: state.tyres[2].id, construction: "nylon" },
    "test.owner",
  );
  assert.equal(state.events.at(-1).before.construction, null);
  assert.equal(state.events.at(-1).after.construction, "nylon");
});

test("mixed legacy and Nylon backup state round-trips unchanged and remains usable after restore", () => {
  const legacy = {
    version: 1,
    revision: 4,
    vehicles: [],
    tyres: ["radial", "horse", null].map((construction, index) => ({
      id: `legacy-${index}`,
      serial: `OLD-${index}`,
      brand: "MRF",
      construction,
      type: "used",
      status: "stock",
      distance: 5000,
      remolds: 0,
      vehicleId: null,
      slot: null,
      fittedAt: null,
      legacyNote: `keep-${index}`,
    })),
    events: [
      {
        id: "old-receipt",
        kind: "addTyre",
        actor: "old.staff",
        tyre: "OLD-0",
        date: "2026-01-01",
      },
    ],
  };
  const original = structuredClone(legacy);
  let state = act(legacy, "addTyre", tyre("NYLON-RESTORE"));
  assert.deepEqual(legacy, original);
  assert.deepEqual(state.tyres.slice(0, 3), original.tyres);
  assert.deepEqual(state.events[0], original.events[0]);
  const encoded = JSON.stringify(state);
  const backup = {
    format: "shepards-database-backup",
    version: 1,
    createdAt: clock.toISOString(),
    users: [
      {
        id: 1,
        username: "test.owner",
        salt: "a".repeat(32),
        hash: "b".repeat(128),
        role: "owner",
        active: 1,
      },
    ],
    settings: [
      { key: "fleetName", value: "Synthetic test fleet" },
      { key: "state", value: encoded },
    ],
  };
  const validated = validateDatabaseBackup(JSON.parse(JSON.stringify(backup)));
  assert.equal(
    validated.settings.find((item) => item.key === "state").value,
    encoded,
  );
  state = JSON.parse(
    validated.settings.find((item) => item.key === "state").value,
  );
  const tyreId = state.tyres[3].id;
  state = act(state, "addVehicle", vehicle());
  const vehicleId = state.vehicles[0].id;
  state = act(state, "fit", { tyreId, vehicleId, slot: "FL", odometer: 1000 });
  state = act(state, "sellVehicle", { vehicleId, odometer: 1400 });
  assert.deepEqual(state.tyres.slice(0, 3), original.tyres);
  assert.equal(state.tyres[3].construction, "nylon");
  assert.equal(state.tyres[3].status, "sold");
  assert.equal(state.tyres[3].distance, 400);
  assert.equal(state.events.at(-1).soldTyres[0].construction, "nylon");
});

test("shared-server staff can add Nylon while only the owner can correct construction to Nylon", async (t) => {
  const password = "public-nylon-test-password";
  const store = createSqliteStore(":memory:");
  const { app } = createApp({ store });
  const salt = randomBytes(16).toString("hex");
  await store.run(
    "UPDATE users SET username=?,salt=?,hash=? WHERE role='owner'",
    "nylon.owner",
    salt,
    scryptSync(password, salt, 64).toString("hex"),
  );
  const server = await new Promise((resolve) => {
    const running = app.listen(0, "127.0.0.1", () => resolve(running));
  });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await store.close();
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const request = async (route, body, cookie) => {
    const response = await fetch(base + route, {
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
  const owner = await request("/login", { username: "nylon.owner", password });
  assert.equal(owner.status, 200);
  assert.equal(
    (
      await request(
        "/team/create",
        { username: "nylon.staff", password },
        owner.cookie,
      )
    ).status,
    201,
  );
  const staff = await request("/login", { username: "nylon.staff", password });
  assert.equal(staff.status, 200);
  let receipt = await request(
    "/actions",
    {
      kind: "addTyre",
      revision: 0,
      payload: tyre("API-LEGACY", { construction: "horse" }),
    },
    staff.cookie,
  );
  assert.equal(receipt.status, 200);
  const tyreId = receipt.data.tyres[0].id;
  const edit = {
    kind: "updateTyre",
    revision: receipt.data.revision,
    payload: {
      tyreId,
      construction: "nylon",
      expectedIdentity: identity(receipt.data.tyres[0]),
    },
  };
  const denied = await request("/actions", edit, staff.cookie);
  assert.equal(denied.status, 403);
  assert.equal(denied.data.error, "ownerOnly");
  const corrected = await request("/actions", edit, owner.cookie);
  assert.equal(corrected.status, 200);
  assert.equal(corrected.data.tyres[0].construction, "nylon");
  assert.equal(corrected.data.events.at(-1).actor, "nylon.owner");
  receipt = await request(
    "/actions",
    {
      kind: "addTyre",
      revision: corrected.data.revision,
      payload: tyre("API-NYLON"),
    },
    staff.cookie,
  );
  assert.equal(receipt.status, 200);
  assert.equal(receipt.data.tyres[1].construction, "nylon");
  assert.equal(receipt.data.events.at(-1).actor, "nylon.staff");
  assert.equal(Object.hasOwn(receipt.data, "costs"), false);
});
