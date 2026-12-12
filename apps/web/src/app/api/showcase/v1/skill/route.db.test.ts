// The two tiers of the skill route (GLOSSARY: Showcase Key; issue #2812) with real requests against the local database: a Partner's
// standard key gets the richer text from the operator's file, a pipeline key and a missing, oversized or non-text file get the basic
// text with the reason, each fetch by a key is in the Installation audit, and the per-key limit applies. The text below is a made-up fixture.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@ziffr/core/db";
import { makeShowcaseKey } from "@ziffr/core/showcase-keys";
import { RICH_SKILL_MAX_BYTES, SKILL_FILE_SETTING } from "@ziffr/core/showcase-skill-tiers";
import { showcasePartners } from "@ziffr/core/test/showcase-fixtures";
import { GET } from "./route";

const FIXTURE = "---\nname: showcase-file\n---\nfakekey fixture for the richer tier, for the Partner's own use.\n";
const get = (secret: string) => GET(new Request("http://ziffr.test/api/showcase/v1/skill", { headers: { authorization: `Bearer ${secret}`, "x-forwarded-for": "198.51.100.9" } }), undefined);
const dir = mkdtempSync(join(tmpdir(), "skilltier-"));
const file = (name: string, content: string | Buffer) => { const p = join(dir, name); writeFileSync(p, content); return p; };
const setting = async (name: string, value: string | null) => { if (value === null) await db().from("installation_settings").delete().eq("name", name); else await db().from("installation_settings").upsert({ name, value }); };
let fx: Awaited<ReturnType<typeof showcasePartners>>;
const saved: Record<string, string | null> = {};
const hops = process.env.ZIFFR_PROXY_HOPS;

beforeAll(async () => {
  process.env.ZIFFR_PROXY_HOPS = "1";
  for (const n of [SKILL_FILE_SETTING, "ZIFFR_SHOWCASE_READS_PER_MINUTE"]) saved[n] = ((await db().from("installation_settings").select("value").eq("name", n).maybeSingle()).data?.value as string | undefined) ?? null;
  fx = await showcasePartners();
});
afterAll(async () => {
  for (const [n, v] of Object.entries(saved)) await setting(n, v);
  await fx.cleanup();
  if (hops === undefined) delete process.env.ZIFFR_PROXY_HOPS; else process.env.ZIFFR_PROXY_HOPS = hops;
});

describe("the skill tiers", () => {
  it("gives a Partner's standard key the richer text, a pipeline key the basic text, and audits both", async () => {
    await setting(SKILL_FILE_SETTING, file("rich.md", FIXTURE));
    const standard = await makeShowcaseKey(fx.A.admin, { name: "std" });
    const ci = await makeShowcaseKey(fx.A.admin, { name: "ci" });
    await db().from("showcase_keys").update({ kind: "ephemeral" }).eq("id", ci.id);
    const rich = await (await get(standard.secret)).json();
    expect(rich.tier).toBe("partner");
    expect(rich.text).toBe(FIXTURE);
    expect(rich.version).toMatch(/^[0-9a-f]{10}$/);
    const basic = await (await get(ci.secret)).json();
    expect(basic.tier).toBe("basic");
    expect(basic.text).not.toContain("fakekey");
    expect(basic.why).toContain("pipeline");
    const { data } = await db().from("installation_audit_events").select("kind, subject").eq("kind", "showcase.skill_read").or(`subject.like.%/${standard.prefix} %,subject.like.%/${ci.prefix} %`);
    const subjects = (data ?? []).map((e) => e.subject as string);
    expect(subjects).toContainEqual(expect.stringMatching(new RegExp(`/${standard.prefix} partner ${rich.version}$`)));
    expect(subjects).toContainEqual(expect.stringMatching(new RegExp(`/${ci.prefix} basic ${basic.version}$`)));
    expect(JSON.stringify(data)).not.toContain("fakekey");
  });

  it("falls back to the basic text, and says why, for a missing, oversized, empty or non-text file and for no setting", async () => {
    const key = await makeShowcaseKey(fx.A.admin, { name: "fallback" });
    const cases: [string | null, string][] = [
      [join(dir, "nothing.md"), "could not be read"],
      [file("big.md", "x".repeat(RICH_SKILL_MAX_BYTES + 1)), "larger"],
      [file("empty.md", ""), "empty"],
      [file("bin.md", Buffer.from([0x66, 0x00, 0x01, 0xff])), "not text"],
      [null, "no richer text"],
    ];
    for (const [value, why] of cases) {
      await setting(SKILL_FILE_SETTING, value);
      const body = await (await get(key.secret)).json();
      expect(body.tier).toBe("basic");
      expect(body.why).toContain(why);
      expect(body.text).toContain("name: showcase-file");
    }
  });

  it("keeps the per-key limit", async () => {
    await setting(SKILL_FILE_SETTING, null);
    await setting("ZIFFR_SHOWCASE_READS_PER_MINUTE", "2");
    const key = await makeShowcaseKey(fx.A.admin, { name: "limit" });
    expect((await get(key.secret)).status).toBe(200);
    expect((await get(key.secret)).status).toBe(200);
    expect((await get(key.secret)).status).toBe(429);
  });
});
