// The `people` fixture (GLOSSARY: Workspace, Membership role): every test gets the run's admin, member and guest, each in a
// browser context of their own, signed in. A test places a person in an engine with the `browsers` option, so one
// scenario can have the admin in Chromium and the member in WebKit and see what one does arrive for the other.
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium, test as base, webkit, type Browser, type BrowserContext, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { stack } from "./support/stack";
import { signedInState } from "./support/session";
import { WHO, adminClient, addMetric, createWorld, removeWorld, shareMetric, unshareMetric, type MetricRef, type Who, type World } from "./support/world";

export type Engine = "chromium" | "webkit";
const ENGINES = { chromium, webkit };

export type People = Record<Who, Page> & {
  /** The run's Workspace, the three people's names and ids, and the Metric of visits the guest is not shared with. */
  world: World;
  /** Each person's context: for cookies, offline switching and the like. */
  contexts: Record<Who, BrowserContext>;
  /** Makes a Metric of its own in the run's Workspace (a unique name, so tests do not meet) owned by the admin. */
  metric(name: string, over?: { submitters?: Who[]; values?: number[] }): Promise<MetricRef>;
  /** Saves one PNG of every person's screen as `<outputDir>/screens/<project>/<test title>/<person>/<nn>-<step>.png` (an automatic "end" one is saved when the test finishes, pass or fail). */
  shot(step: string): Promise<void>;
  share(metric: MetricRef, who: Who): Promise<void>;
  unshare(metric: MetricRef, who: Who): Promise<void>;
};

/** The options a project may set (see playwright.e2e.config.ts). */
export type E2eOptions = { browsers: Partial<Record<Who, Engine>> };

export const test = base.extend<E2eOptions & { people: People }>({
  /** Which engine a person uses; the rest use the project's. Set with `test.use({ browsers: { member: "webkit" } })`. */
  browsers: [{}, { option: true }],
  people: async ({ browsers, browserName, baseURL, viewport }, give, testInfo) => {
    // A fresh Workspace with its people for this test alone: tests never meet, so they run in parallel and in any order.
    const s = stack();
    const world = await createWorld(s);
    const own = new Map<Engine, Browser>();
    const launch = async (e: Engine) => { if (!own.has(e)) own.set(e, await ENGINES[e].launch()); return own.get(e)!; };
    const contexts = {} as Record<Who, BrowserContext>;
    const pages = {} as Record<Who, Page>;
    for (const who of WHO) {
      const engine = (browsers[who] ?? browserName) as Engine;
      const context = await (await launch(engine)).newContext({ baseURL, viewport, locale: "en-US", timezoneId: "UTC", reducedMotion: "reduce", storageState: await signedInState(s, world.people[who]) });
      if (testInfo.retry > 0) await context.tracing.start({ screenshots: true, snapshots: true });
      contexts[who] = context;
      pages[who] = await context.newPage();
    }
    const slug = (t: string) => t.replace(/[^A-Za-z0-9@]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
    const screens = path.join(testInfo.project.outputDir, "screens", testInfo.project.name, slug(testInfo.titlePath.slice(1).join(" ")));
    let n = 0;
    const shot = async (step: string) => {
      n += 1;
      for (const who of WHO) {
        const file = path.join(screens, who, `${String(n).padStart(2, "0")}-${slug(step)}.png`);
        await mkdir(path.dirname(file), { recursive: true });
        await pages[who].screenshot({ path: file }).catch(() => undefined);
      }
    };
    const db: SupabaseClient = adminClient(s);
    const personId = (w: Who) => world.people[w].id;
    const people: People = {
      ...pages, world, contexts, shot,
      metric: (name, over = {}) => addMetric(db, world.workspaceId, world.people.admin.id, name, (over.submitters ?? []).map(personId), over.values ?? []),
      share: (m, w) => shareMetric(db, world.workspaceId, m.id, personId(w)),
      unshare: (m, w) => unshareMetric(db, world.workspaceId, m.id, personId(w)),
    };
    await give(people);
    // Pass or fail, every person's screen is saved at the end; from the first retry on, every person's trace too.
    await shot("end");
    for (const who of WHO) {
      if (testInfo.status !== testInfo.expectedStatus) await testInfo.attach(`${who}.png`, { body: await pages[who].screenshot().catch(() => Buffer.alloc(0)), contentType: "image/png" });
      if (testInfo.retry > 0) await contexts[who].tracing.stop({ path: testInfo.outputPath(`trace-${who}.zip`) }).catch(() => undefined);
      await contexts[who].close().catch(() => undefined);
    }
    for (const b of own.values()) await b.close().catch(() => undefined);
    if (!process.env.ZIFFR_E2E_KEEP) await removeWorld(db, world);
  },
});

export const expect = test.expect;
