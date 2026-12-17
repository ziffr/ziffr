// A visitor's share of what the demo holds (spec 0051, final review D2), without a database: the math of the shares, the one table
// that maps a creating server action to its capped kind, that no opened creating action is missing from it, and what is counted.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("./db", () => ({ db: () => ({ rpc }) }));

import { demoClassOf, demoOperations } from "./demo-changes";
import { chargeCreation, chargeNewRows, demoVersionShares, mayRecordAutoVersion } from "./demo-creation";
import { DEMO_CREATE_PURPOSE, DEMO_CREATES, DEMO_CREATION_EXEMPT, DEMO_METRIC_LIMITS, DEMO_ROW_CAPS, demoCreationShare } from "./demo-limits";
import { runAsVisit } from "./demo-visit-scope";
import { DemoSizeRefused } from "./demo-visitor-limits";
import { demoShareWords } from "./demo-words";
import { DEMO_WORKSPACE_ID } from "./team";

const demo = { workspaceId: DEMO_WORKSPACE_ID };
const SECRET = "s".repeat(40);
const who = { visitId: "0123456789abcdef0123456789abcdef", headers: new Headers({ "x-forwarded-for": "203.0.113.5" }) };
const headers = { "x-ziffr-demo-visit": "1", "x-ziffr-demo-visit-key": "a".repeat(32) };
const visit = <T>(work: () => Promise<T>, w: typeof who | null = who) => runAsVisit(headers, work, w);
const counts: number[] = [];
const bumps = () => rpc.mock.calls.filter((c) => c[0] === "demo_visit_bump").map((c) => c[1] as { p_kind: string; p_key: string; p_by: number });

beforeEach(() => {
  vi.stubEnv("ZIFFR_PROXY_HOPS", "1");
  counts.length = 0;
  rpc.mockReset().mockImplementation(async () => ({ data: counts.shift() ?? 1, error: null }));
});

describe("the share of a kind", () => {
  it("is a quarter of the cap for an address and half for a network, at least 1", () => {
    expect(demoCreationShare(25)).toEqual({ address: 6, network: 12 });
    expect(demoCreationShare(15)).toEqual({ address: 3, network: 7 });
    expect(demoCreationShare(10)).toEqual({ address: 2, network: 5 });
    expect(demoCreationShare(5)).toEqual({ address: 1, network: 2 });
    expect(demoCreationShare(1)).toEqual({ address: 1, network: 1 });
    expect(demoCreationShare(0)).toEqual({ address: 1, network: 1 });
  });

  it("is under the whole cap for every kind that has more than one place, so one address never fills one", () => {
    for (const cap of Object.values(DEMO_ROW_CAPS)) {
      const s = demoCreationShare(cap);
      expect(s.address).toBeLessThanOrEqual(Math.max(1, Math.ceil(cap / 4)));
      expect(s.network).toBeLessThanOrEqual(Math.max(1, Math.ceil(cap / 2)));
    }
  });
});

describe("the table of creating actions", () => {
  it("maps only actions the demo limits, to the kind that action is limited by", () => {
    for (const [operation, kind] of Object.entries(DEMO_CREATES)) {
      expect(demoClassOf(operation), operation).toMatchObject({ class: "limited", limit: kind });
      expect(kind in DEMO_ROW_CAPS).toBe(true);
    }
  });

  it("has every limited action: one that makes rows of a kind with a cap is counted, unless its kind has a share of its own", () => {
    for (const operation of demoOperations()) {
      const c = demoClassOf(operation);
      if (c?.class !== "limited" || DEMO_CREATION_EXEMPT.includes(c.limit)) continue;
      expect(DEMO_CREATES[operation], `${operation} (${c.limit}) has no creation share`).toBe(c.limit);
    }
  });

  it("gives every capped kind a share, or says why not", () => {
    const mapped = new Set<string>(Object.values(DEMO_CREATES));
    for (const kind of Object.keys(DEMO_ROW_CAPS)) expect(mapped.has(kind) || DEMO_CREATION_EXEMPT.includes(kind), kind).toBe(true);
  });

  it("covers every opened action whose name says it makes something", () => {
    // An opened (not limited) action that makes rows would escape the table by being `open`: a verb of making must be mapped or named here.
    const MAKES = /:(create|make|add|duplicate|new|request|saveAs|saveTo|propose|record|reply|decide|answer)/;
    const NOT_A_NEW_ROW = [
      "canvas-actions:applyTemplate", // fills a widget that exists (a dashboard's widgets are capped per dashboard)
      "connector-actions:recordSimulatedTicketClose", // closes a Task that is open: once per Task, and the Task already exists
      "actions:decideCorrection", // decides a Correction that exists; the value it writes is the values' cap's (a trigger)
      "workflow-actions:decideHeldGroup", // decides held values that exist (one by one through approveValue/sendValueBack); a value it publishes is the values' cap's
    ];
    for (const operation of demoOperations()) {
      if (demoClassOf(operation)?.class !== "open" || !MAKES.test(operation)) continue;
      expect(operation in DEMO_CREATES || NOT_A_NEW_ROW.includes(operation), `${operation} makes rows but has no share`).toBe(true);
    }
  });
});

describe("chargeCreation", () => {
  it("counts the address and the network under a key of the kind, before the write", async () => {
    await visit(() => chargeCreation(demo, who, "canvas-actions:createDashboardNamed", SECRET));
    const [a, n] = bumps();
    expect([a.p_kind, n.p_kind, bumps().length]).toEqual(["address", "network", 2]);
    expect(a.p_key).not.toBe(n.p_key);
    // Another kind is counted under another key: filling one kind uses none of another's share.
    await visit(() => chargeCreation(demo, who, "theme-actions:duplicateTheme", SECRET));
    expect(bumps()[2].p_key).not.toBe(a.p_key);
  });

  it("refuses in plain words past the address's share, and past the network's", async () => {
    counts.push(demoCreationShare(DEMO_ROW_CAPS.dashboards).address + 1);
    await expect(visit(() => chargeCreation(demo, who, "canvas-actions:createDashboardNamed", SECRET))).rejects.toThrow(demoShareWords("dashboards"));
    counts.push(1, demoCreationShare(DEMO_ROW_CAPS.decks).network + 1);
    await expect(visit(() => chargeCreation(demo, who, "convert-actions:makeDeck", SECRET))).rejects.toThrow(DemoSizeRefused);
  });

  it("counts a copy of a Rating like any Metric: under the Metrics key, and refuses the copy past the address's share", async () => {
    const copy = "metrics/new/rating/actions:copyRatingWithScaleAction";
    await visit(() => chargeCreation(demo, who, "actions:createMetric", SECRET));
    await visit(() => chargeCreation(demo, who, copy, SECRET));
    // One counter for making a Metric, a Rating and a copy: a visitor cannot get more by switching between them.
    expect(bumps()[2].p_key).toBe(bumps()[0].p_key);
    const share = demoCreationShare(DEMO_ROW_CAPS.metrics);
    counts.push(share.address + 1);
    await expect(visit(() => chargeCreation(demo, who, copy, SECRET))).rejects.toBeInstanceOf(DemoSizeRefused);
    counts.push(1, share.network + 1);
    await expect(visit(() => chargeCreation(demo, who, copy, SECRET))).rejects.toThrow(DemoSizeRefused);
  });

  it("costs nothing for an action that makes nothing capped or outside a visit, and refuses closed without an address", async () => {
    await visit(() => chargeCreation(demo, who, "canvas-actions:updateWidget", SECRET));
    await chargeCreation(demo, who, "canvas-actions:createDashboardNamed", SECRET);
    expect(bumps()).toEqual([]);
    await expect(visit(() => chargeCreation(demo, { ...who, headers: new Headers() }, "canvas-actions:createDashboardNamed", SECRET))).rejects.toThrow(DemoSizeRefused);
  });

  it("says in the words of a kind what is used, and the general ones for an unknown kind", () => {
    expect(demoShareWords("versions")).toMatch(/Versions/);
    expect(demoShareWords("unknown")).toMatch(/Try again/);
  });
});

describe("the actions that were open and make a message or a share", () => {
  it("are limited and counted by the kind they make", () => {
    expect(DEMO_CREATES["workflow-actions:proposeValueCorrection"]).toBe("thread_messages");
    expect(DEMO_CREATES["connector-actions:recordSimulatedReply"]).toBe("thread_messages");
    expect(DEMO_CREATES["access-actions:decideAccess"]).toBe("shares");
  });

  it("charge before the write, one count of the kind for the address and the network", async () => {
    await visit(() => chargeCreation(demo, who, "workflow-actions:proposeValueCorrection", SECRET));
    expect(bumps().map((b) => b.p_by)).toEqual([1, 1]);
    counts.push(demoCreationShare(DEMO_ROW_CAPS.thread_messages).address + 1);
    await expect(visit(() => chargeCreation(demo, who, "connector-actions:recordSimulatedReply", SECRET))).rejects.toThrow(demoShareWords("thread_messages"));
    counts.length = 0;
    counts.push(demoCreationShare(DEMO_ROW_CAPS.shares).address + 1);
    await expect(visit(() => chargeCreation(demo, who, "access-actions:decideAccess", SECRET))).rejects.toThrow(demoShareWords("shares"));
  });
});

describe("a Version the visitor names", () => {
  it("has a share of its own, so automatic Versions cannot use it up", async () => {
    expect(DEMO_CREATE_PURPOSE["version-actions:saveNamedVersion"]).toBe("named-versions");
    await visit(() => chargeCreation(demo, who, "version-actions:saveNamedVersion", SECRET));
    const named = bumps().map((b) => b.p_key);
    rpc.mockClear();
    vi.stubEnv("ZIFFR_DEMO_ADDRESS_KEY", SECRET);
    await visit(() => mayRecordAutoVersion(demo));
    const auto = bumps().map((b) => b.p_key);
    // The address's and the network's counts of named and automatic Versions are under different keys.
    expect(auto.slice(0, 2).some((k) => named.includes(k))).toBe(false);
  });
});

describe("the shares of the Versions together", () => {
  it("keep a network at half the cap for both kinds, and leave the demo's named ones the third the automatic ones do not use", () => {
    const s = demoVersionShares(DEMO_ROW_CAPS.versions);
    expect(s.network * 2).toBeLessThanOrEqual(demoCreationShare(DEMO_ROW_CAPS.versions).network);
    expect(s.autoDemo + s.namedDemo).toBe(DEMO_ROW_CAPS.versions);
    expect(s.namedDemo).toBe(50);
  });

  it("refuses a named Version past the network's quarter and past the demo's third, with a count of the whole demo", async () => {
    const s = demoVersionShares(DEMO_ROW_CAPS.versions);
    await visit(() => chargeCreation(demo, who, "version-actions:saveNamedVersion", SECRET));
    expect(bumps().length).toBe(3);
    counts.length = 0;
    counts.push(1, s.network + 1);
    await expect(visit(() => chargeCreation(demo, who, "version-actions:saveNamedVersion", SECRET))).rejects.toThrow(DemoSizeRefused);
    counts.length = 0;
    counts.push(1, 1, s.namedDemo + 1);
    await expect(visit(() => chargeCreation(demo, who, "version-actions:saveNamedVersion", SECRET))).rejects.toThrow(DemoSizeRefused);
  });
});

describe("rows the core counts itself (new Tags, new rows of a Target Series)", () => {
  it("counts the number of NEW rows in one step, before the write; none costs nothing", async () => {
    await visit(() => chargeNewRows(demo, "tags", 3, SECRET));
    expect(bumps().map((b) => b.p_by)).toEqual([3, 3]);
    rpc.mockClear();
    await visit(() => chargeNewRows(demo, "tags", 0, SECRET));
    await chargeNewRows(demo, "series_rows", 5, SECRET);
    expect(bumps()).toEqual([]);
  });

  it("never counts more than a call may hold (60 rows), so a huge number is one count, not a long loop", async () => {
    await visit(() => chargeNewRows(demo, "series_rows", 100_000, SECRET));
    expect(bumps().map((b) => b.p_by)).toEqual([DEMO_METRIC_LIMITS.seriesRowsPerCall, DEMO_METRIC_LIMITS.seriesRowsPerCall]);
    expect(bumps().length).toBe(2);
  });

  it("refuses past the share, in the words of the kind", async () => {
    counts.push(demoCreationShare(DEMO_ROW_CAPS.tags).address + 1);
    await expect(visit(() => chargeNewRows(demo, "tags", 6, SECRET))).rejects.toThrow(DemoSizeRefused);
    counts.push(demoCreationShare(DEMO_ROW_CAPS.series_rows).address + 1);
    await expect(visit(() => chargeNewRows(demo, "series_rows", 60, SECRET))).rejects.toThrow(demoShareWords("series_rows"));
  });

  it("is asked by the core where Tags and rows of a Target Series are made, once the words and rows are limited (a scan)", () => {
    const tags = readFileSync(new URL("tags.ts", import.meta.url), "utf8");
    expect(tags).toMatch(/chargeNewRows\(actor, "tags"/);
    const metrics = readFileSync(new URL("metrics.ts", import.meta.url), "utf8");
    expect(metrics).toMatch(/chargeNewRows\(actor, "series_rows"/);
    // The web actions do not count them again.
    for (const file of ["tag-actions.ts", "series-actions.ts"]) expect(readFileSync(new URL(`../../../apps/web/src/app/${file}`, import.meta.url), "utf8")).not.toContain("chargeMoreCreations");
  });
});

describe("an automatic Version", () => {
  beforeEach(() => { vi.stubEnv("ZIFFR_DEMO_ADDRESS_KEY", SECRET); });

  it("is counted against the address, the network and the demo's two thirds, and is never an error", async () => {
    await expect(visit(() => mayRecordAutoVersion(demo))).resolves.toBe(true);
    expect(bumps().length).toBe(3);
    counts.push(demoCreationShare(DEMO_ROW_CAPS.versions).address + 1);
    await expect(visit(() => mayRecordAutoVersion(demo))).resolves.toBe(false);
  });

  it("is left out when the demo's share of automatic Versions is used", async () => {
    counts.push(1, 1, Math.floor((DEMO_ROW_CAPS.versions * 2) / 3) + 1);
    await expect(visit(() => mayRecordAutoVersion(demo))).resolves.toBe(false);
  });

  it("is left out, not failed, when counting itself fails; and goes on where the scope has no requester", async () => {
    rpc.mockReset().mockRejectedValue(new Error("db down"));
    await expect(visit(() => mayRecordAutoVersion(demo))).resolves.toBe(false);
    rpc.mockReset();
    await expect(visit(() => mayRecordAutoVersion(demo), null)).resolves.toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("the doors", () => {
  it("both charge the share inside the visit's scope, before the work (the shares act only in a visit), and pass who on", () => {
    for (const file of ["demo-visit-action.ts", "../../../apps/web/src/lib/demo-write.ts"]) {
      const src = readFileSync(new URL(file, import.meta.url), "utf8");
      expect(src, file).toMatch(/visitingDemo\([^\n]*async \(\) => \{ await chargeCreation\(/);
    }
  });

  it("let an automatic Version be left out by the share, never fail the edit (versions.ts asks before each insert)", () => {
    const src = readFileSync(new URL("versions.ts", import.meta.url), "utf8");
    expect(src.match(/mayRecordAutoVersion\(/g)?.length).toBe(2);
  });
});
