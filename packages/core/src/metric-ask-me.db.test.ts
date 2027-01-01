// "Ask me now, when I save" on New metric (GLOSSARY: Submitter, Prompt) against the real database: unticked, the person
// creating is not asked at creation, and every other Submitter still is.
import { afterEach, describe, expect, it } from "vitest";
import { createMetric } from "./metrics";
import { newMetricAskWays } from "./new-metric-settings";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function run(askMe: boolean | undefined) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const ada = await w.person("owner"); const ben = await w.person("member");
  const asked: string[] = [];
  const effects = { recordCreated: async () => undefined, promptSubmitter: async (_: number, person: string) => { asked.push(person); return false as const; } };
  await createMetric(w.actor(ada), { name: "Deals", submitters: [ada, ben], askMe }, effects);
  return { w, ada, ben, asked };
}

describe("Ask me now at creation", () => {
  it("asks everyone when left ticked or not said", async () => {
    const { ada, ben, asked } = await run(undefined);
    expect(asked).toEqual([ada, ben]);
  });

  it("leaves the creator out when unticked", async () => {
    const { w, ada, ben, asked } = await run(false);
    expect(asked).toEqual([ben]);
    await expect(newMetricAskWays(w.actor(ada))).resolves.toEqual(expect.any(Array));
  });
});
