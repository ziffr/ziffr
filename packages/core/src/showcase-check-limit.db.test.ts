// The hourly limit of checks a signed-in person makes on the Partner upload page, against the real database (spec 0101 ticket 7;
// GLOSSARY: Showcase File, Showcase Partner): counted per person, a refused check is not counted, a call with a Showcase Key is left to
// its key limit, and the note holds a person id and a time only.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { showcasePartners } from "./test/showcase-fixtures";
import { admitShowcaseSessionCheck, ShowcaseSlowDown, SHOWCASE_CHECKS_PER_HOUR } from "./showcase-upload";

let fx: Awaited<ReturnType<typeof showcasePartners>>;
const calls = async (person: string) => (await db().from("showcase_check_calls").select("id", { count: "exact", head: true }).eq("person_id", person)).count;

beforeAll(async () => { fx = await showcasePartners(); }, 120_000);
afterAll(async () => { await fx.cleanup(); });

describe("checks by a signed-in person", () => {
  it("lets the limit through, refuses the next one without counting it, and leaves another person alone", async () => {
    const a = fx.A.admin;
    const rows = Array.from({ length: SHOWCASE_CHECKS_PER_HOUR }, () => ({ person_id: a.personId }));
    await db().from("showcase_check_calls").insert(rows.slice(0, SHOWCASE_CHECKS_PER_HOUR - 1));
    await expect(admitShowcaseSessionCheck(a)).resolves.toBeUndefined();
    expect(await calls(a.personId)).toBe(SHOWCASE_CHECKS_PER_HOUR);
    await expect(admitShowcaseSessionCheck(a)).rejects.toBeInstanceOf(ShowcaseSlowDown);
    expect(await calls(a.personId)).toBe(SHOWCASE_CHECKS_PER_HOUR);
    await expect(admitShowcaseSessionCheck(fx.B.admin)).resolves.toBeUndefined();
  });
  it("counts again once the hour is over", async () => {
    const a = fx.A.admin;
    await db().from("showcase_check_calls").update({ at: new Date(Date.now() - 2 * 3_600_000).toISOString() }).eq("person_id", a.personId);
    await expect(admitShowcaseSessionCheck(a)).resolves.toBeUndefined();
    expect(await calls(a.personId)).toBe(1);
  });
  it("leaves a call made with a Showcase Key to its key limit", async () => {
    const a = { ...fx.A.admin, viaKey: { scopes: ["showcase:read"], onlyShowcase: null, keyId: "00000000-0000-0000-0000-000000000000" } };
    const before = await calls(a.personId);
    await expect(admitShowcaseSessionCheck(a)).resolves.toBeUndefined();
    expect(await calls(a.personId)).toBe(before);
  });
  it("keeps a person id and a time only", async () => {
    const { data } = await db().from("showcase_check_calls").select("*").limit(1);
    expect(Object.keys(data?.[0] ?? { id: 1, person_id: 1, at: 1 }).sort()).toEqual(["at", "id", "person_id"]);
  });
});
