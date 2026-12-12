// What the Showcase Runner tells a Partner when a build stops (GLOSSARY: Showcase, Partner): a known refusal in plain words that
// name the item and the way out, an unknown fault with the Workspace and the kind of thing it was making but no internals.
// The file's check now refuses these three, so the files here are the checked file changed by hand, as an older check let them by.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { checkShowcase } from "@ziffr/showcase";
import { db } from "./db";
import { applyShowcase, teardownShowcase, whereItStopped } from "./showcase-runner";

const ctx = { now: new Date("2026-12-09T10:00:00Z"), readFile: () => undefined };
const ID = `w${randomUUID().slice(0, 8)}`;
const admin = { personId: `t-${randomUUID()}` };
let saved: string | null = null;
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };

const person = (id: string, email: string, role = "member") => ({ id, name: id.toUpperCase(), email, role });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const file = (workspaces: any[]) => {
  const r = checkShowcase({ format: "ziffr.showcase/1", organisation: { name: "Words" }, workspaces });
  if (!r.expanded) throw new Error(JSON.stringify(r.mistakes));
  return r.expanded;
};
const stops = async (f: ReturnType<typeof file>): Promise<string> => {
  try { await applyShowcase(admin, ID, f, ctx); } catch (e) { return (e as Error).message; }
  throw new Error("the build did not stop");
};

beforeAll(async () => {
  saved = ((await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASES").maybeSingle()).data?.value as string | undefined) ?? null;
  await must(db().from("profiles").insert({ id: admin.personId, name: "Runner admin", role: "", color: "#000" }));
  await must(db().from("installation_admins").insert({ person_id: admin.personId }));
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: "true" }));
});
afterAll(async () => {
  await teardownShowcase(admin, ID).catch(() => undefined);
  await db().from("installation_admins").delete().eq("person_id", admin.personId);
  await db().from("profiles").delete().eq("id", admin.personId);
  if (saved === null) await db().from("installation_settings").delete().eq("name", "ZIFFR_SHOWCASES");
  else await db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: saved });
});

describe("the words of a stopped build", () => {
  it("an Alert by a person who cannot see the Metric names the Alert, the person and the way out", async () => {
    const ws = { slug: "alerts", name: "Alerts", people: [person("boss", "boss@w.invalid", "owner"), person("ann", "ann@w.invalid")], groups: [{ name: "Everyone", members: ["boss"] }], metrics: [{ id: "m", name: "M" }], shares: [{ metric: "m", group: "Everyone" }], alerts: [{ metric: "m", kind: "at_or_above", value: 1, by: "ann" }] };
    // The checked file is refused; the Runner is given it as an older check let it through.
    const f = file([{ ...ws, alerts: [] }]);
    f.workspaces[0].alerts = ws.alerts as never;
    const words = await stops(f);
    expect(words).toBe("alerts: Alert 1: “ann” cannot see the Metric “m”. Name as `by` its owner, a submitter or a person it is shared with, or share the Metric with “ann”.");
    expect((await must(db().from("workspaces").select("id").eq("showcase_id", ID))) as unknown[]).toEqual([]);
  });

  it("one person in three Workspaces names the person and the Workspace", async () => {
    const ws = (slug: string) => ({ slug, name: slug, people: [person("boss", `boss.${slug}@w.invalid`, "owner"), person("ceo", `ceo.${slug}@w.invalid`)], metrics: [{ id: "m", name: "M" }] });
    const f = file([ws("one"), ws("two"), ws("three")]);
    for (const w of f.workspaces) w.people!.find((p) => p.id === "ceo")!.email = "ceo@w.invalid";
    const words = await stops(f);
    expect(words).toContain("two: CEO could not be added");
    expect(words).toContain("already used by another made-up person");
    expect(words).not.toMatch(/profiles_email_key|duplicate key/);
  });

  it("a Derived Metric made from a Derived Metric says what the core says", async () => {
    const ws = { slug: "chain", name: "Chain", metrics: [{ id: "a", name: "A" }, { id: "b", name: "B", formula: "{a} * 2" }, { id: "c", name: "C", formula: "{a}" }] };
    const f = file([ws]);
    f.workspaces[0].metrics.find((m) => m.id === "c")!.formula = "{a} - {b}";
    const words = await stops(f);
    expect(words).toBe("“C” could not be made: B is a Derived Metric itself: compute from the Metrics it is made of.");
  });

  it("an unknown fault names the Workspace and the step but no internals", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const e = whereItStopped("alder", "making the Shares", new Error('relation "secret_table" row {"email":"x@y.z"} violated'));
    expect((e as Error).message).toBe("alder: the build stopped while making the Shares, on a problem Ziffr did not expect. Queue it again; if it happens again, tell Ziffr this sentence.");
    const logged = String(spy.mock.calls[0]?.[0]);
    expect(logged).toContain("alder");
    expect(logged).toContain("making the Shares");
    spy.mockRestore();
  });
});
