import { mkdir } from "node:fs/promises";
import { test } from "./fixtures";
import { stack } from "./support/stack";
import { adminClient } from "./support/world";

const OUT = "/private/tmp/claude-501/s/836616682744/scratchpad/shots-3346";
const SIZES = [{ w: 390, h: 844 }, { w: 320, h: 640 }];

test("shots 3346", async ({ people }) => {
  test.setTimeout(600_000);
  await mkdir(OUT, { recursive: true });
  const db = adminClient(stack());
  const ws = people.world.workspaceId;
  const page = people.admin;
  const report: string[] = [];
  const snap = async (state: string) => {
    for (const s of SIZES) for (const theme of ["light", "dark"] as const) {
      await page.setViewportSize({ width: s.w, height: s.h });
      await page.emulateMedia({ colorScheme: theme });
      await page.goto("/settings/workspace", { waitUntil: "networkidle" });
      await page.evaluate((t) => { document.documentElement.classList.toggle("dark", t === "dark"); }, theme);
      await page.waitForTimeout(600);
      const m = await page.evaluate(() => {
        const sec = [...document.querySelectorAll("section")].find((x) => x.querySelector("h2")?.textContent === "Ask Ziffr");
        if (!sec) return { missing: true } as const;
        const over = document.documentElement.scrollWidth > window.innerWidth + 1;
        const taps = [...sec.querySelectorAll("button, a, input:not([type=checkbox]):not([type=radio]):not([aria-hidden])")].map((e) => { const r = e.getBoundingClientRect(); return `${(e.textContent || e.getAttribute("aria-label") || e.tagName).trim().slice(0, 30)}:${Math.round(r.width)}x${Math.round(r.height)}`; });
        const fonts = [...sec.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([aria-hidden])")].map((e) => getComputedStyle(e).fontSize);
        const wide = [...sec.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).length;
        return { missing: false, over, wide, taps, fonts, org: ((sec as HTMLElement).innerText.match(/[^.\n]*Organisation[^.\n]*\./g) ?? []).join(' | ').slice(0, 600) };
      });
      report.push(`${s.w}-${theme}-${state}: ${JSON.stringify(m)}`.slice(0, state === 'orgkey' && s.w === 390 && theme === 'light' ? 1500 : 330));
      const secLoc = page.locator("section", { has: page.getByRole("heading", { name: "Ask Ziffr", exact: true }) });
      await secLoc.screenshot({ path: `${OUT}/${s.w}-${theme}-${state}-section.png` });
      await page.screenshot({ path: `${OUT}/${s.w}-${theme}-${state}.png`, fullPage: true });
    }
  };
  // plan: paid flag; probe what the page says
  const orgId = (await db.from("workspaces").select("organisation_id").eq("id", ws).single()).data!.organisation_id as string;
  const g = await db.rpc("feature_access_set_account_catalogue", { p_person: people.world.people.admin.id, p_size: null, p_overrides: [{ key: "ask_with_own_key", value: true, reason: "screenshots", endsAt: null }], p_catalogue: null });
  report.push("grant: " + (g.error?.message ?? "ok"));
  await snap("nokey");
  if (orgId) {
    const { error } = await db.from("organisation_model_keys").insert({ organisation_id: orgId, provider: "anthropic", model_key: "dummy-sealed-value-not-a-real-key-0000", last_four: "ABCD" });
    report.push("org key insert: " + (error?.message ?? "ok"));
    await snap("orgkey");
  }
  const { error: e2 } = await db.from("workspace_model_keys").insert({ workspace_id: ws, provider: "anthropic", model_key: "dummy-sealed-value-not-a-real-key-0000", last_four: "WXYZ", copied_from_organisation_at: new Date().toISOString(), set_by: people.world.people.admin.id, privacy_ack_by: people.world.people.admin.id });
  report.push("ws key insert: " + (e2?.message ?? "ok"));
  await snap("keyset");
  if (orgId) await db.from("organisation_model_keys").delete().eq("organisation_id", orgId);
  console.log("REPORT\n" + report.join("\n"));
});
