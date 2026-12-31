// Menus, popovers, dropdowns and dialogs must open ON the screen (GLOSSARY: Dashboard, Metric, Snapshot; docs/guides/phone-screens.md):
// inside the window, not cut off by a frame that scrolls, with no sideways page scroll and, on a phone, items a thumb can hit.
// `walkMenus` opens every trigger a page has, measures what opened, takes a named screenshot and presses Escape. It finds
// triggers by what the browser exposes (aria-haspopup, the shared components' data-slot, labels like "More"), so a new menu is walked without a line of code here.
import type { Page, TestInfo } from "@playwright/test";

/** One thing that is wrong with an opened panel, with the measured amount. */
export type Defect = { screen: string; menu: string; size: string; theme: string; what: string };

/** The tap target a menu item must have on a phone, in CSS pixels (docs/guides/phone-screens.md). */
const TAP = 44;
/** A phone is a window up to this wide; the 44 px rule holds there. */
const PHONE_MAX_WIDTH = 640;
/** What may differ from the window's edge without it being a defect (sub-pixel rounding). */
const TOLERANCE = 1;

/** Runs in the page: the visible triggers, in document order, each with a name and how it opens. */
function findTriggers(): { label: string; kind: "click" | "context" }[] {
  const sel = [
    '[aria-haspopup]:not([aria-haspopup="false"])',
    '[data-slot$="-trigger"]:not([data-slot="tooltip-trigger"]):not([data-slot="tabs-trigger"])',
    'button[aria-label*="more" i], button[aria-label*="menu" i], button[aria-label*="options" i], [role="button"][aria-label*="more" i]',
    "button",
  ].join(",");
  const shown = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !e.closest("nextjs-portal, [inert], [aria-hidden='true']"); };
  const out: { el: Element; label: string; kind: "click" | "context" }[] = [];
  for (const e of document.querySelectorAll(sel)) {
    const text = ((e as HTMLElement).innerText || "").trim();
    const isMore = /^[⋯…⋮.]{1,3}$/.test(text);
    const slot = e.getAttribute("data-slot") ?? "";
    const popup = e.hasAttribute("aria-haspopup") && e.getAttribute("aria-haspopup") !== "false";
    const named = /more|menu|options/i.test(e.getAttribute("aria-label") ?? "");
    if (!(popup || slot.endsWith("-trigger") || named || isMore) || !shown(e) || (e as HTMLButtonElement).disabled || e.getAttribute("aria-disabled") === "true") continue;
    const label = (e.getAttribute("aria-label") || text.split("\n")[0] || slot || e.tagName).replace(/\s+/g, " ").trim().slice(0, 50);
    out.push({ el: e, label, kind: slot === "context-menu-trigger" ? "context" : "click" });
  }
  // Tag the elements so the test can click the one it means, even when two have the same name.
  document.querySelectorAll("[data-menu-walk]").forEach((e) => e.removeAttribute("data-menu-walk"));
  out.forEach((o, i) => o.el.setAttribute("data-menu-walk", String(i)));
  return out.map(({ label, kind }) => ({ label, kind }));
}

/** Runs in the page: the panels that are open now (outermost only), as a list of tags set on them. */
function openPanels(): number {
  const sel = '[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"], [data-slot="popover-content"], [data-slot="dropdown-menu-content"], [data-slot="context-menu-content"], [data-slot="dialog-content"], [data-slot="sheet-content"], [data-slot="select-content"]';
  const all = [...document.querySelectorAll(sel)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !e.closest("nextjs-portal"); });
  const top = all.filter((e) => !all.some((o) => o !== e && o.contains(e)));
  document.querySelectorAll("[data-panel-walk]").forEach((e) => e.removeAttribute("data-panel-walk"));
  top.forEach((e, i) => e.setAttribute("data-panel-walk", String(i)));
  return top.length;
}

/** Runs in the page, given the panel's tag: the measured problems of one opened panel. */
function measurePanel({ tag, phoneMax, tap, tol }: { tag: string; phoneMax: number; tap: number; tol: number }): string[] {
  const panel = document.querySelector(`[data-panel-walk="${tag}"]`) as HTMLElement | null;
  if (!panel) return ["the panel is gone before it was measured"];
  const problems: string[] = [];
  const vw = window.innerWidth, vh = window.innerHeight;
  const r = panel.getBoundingClientRect();
  const px = (n: number) => `${Math.round(n)} px`;
  if (r.left < -tol) problems.push(`left edge ${px(r.left)} is ${px(-r.left)} left of the window`);
  if (r.top < -tol) problems.push(`top edge ${px(r.top)} is ${px(-r.top)} above the window`);
  if (r.right > vw + tol) problems.push(`right edge ${px(r.right)} is ${px(r.right - vw)} right of the ${vw} px window`);
  if (r.bottom > vh + tol) problems.push(`bottom edge ${px(r.bottom)} is ${px(r.bottom - vh)} below the ${vh} px window`);
  // Clipped by a scrolling frame: the element on top at an inner corner must be the panel or inside it.
  const inset = 8;
  const corners: [string, number, number][] = [["top left", r.left + inset, r.top + inset], ["top right", r.right - inset, r.top + inset], ["bottom left", r.left + inset, r.bottom - inset], ["bottom right", r.right - inset, r.bottom - inset]];
  for (const [name, x, y] of corners) {
    if (x < 0 || y < 0 || x >= vw || y >= vh) continue; // off the window: already named above
    const top = document.elementsFromPoint(x, y)[0];
    if (top && !panel.contains(top)) problems.push(`its ${name} corner is covered or clipped by <${top.tagName.toLowerCase()}${top.getAttribute("data-slot") ? ` data-slot=${top.getAttribute("data-slot")}` : ""}>`);
  }
  const sw = document.scrollingElement?.scrollWidth ?? 0;
  if (sw > vw) problems.push(`the page scrolls sideways: ${sw} px wide on a ${vw} px window`);
  // Items: each shown, inside the window across, and on a phone at least 44 px tall.
  // The frame an item scrolls in: the panel itself or a list inside it. An item scrolled out of sight there can be reached.
  const scrollerOf = (e: Element): Element | null => {
    for (let a: Element | null = e; a && panel.contains(a); a = a.parentElement) {
      if (a.scrollHeight > a.clientHeight + 1 && (a === panel || /auto|scroll/.test(getComputedStyle(a).overflowY))) return a;
    }
    return null;
  };
  const items = [...panel.querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"], [data-slot="dropdown-menu-item"], [data-slot="context-menu-item"]')];
  for (const it of items) {
    const ir = it.getBoundingClientRect();
    const name = ((it as HTMLElement).innerText || it.getAttribute("aria-label") || "item").replace(/\s+/g, " ").trim().slice(0, 40);
    if (ir.width < 1 || ir.height < 1 || !it.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) { problems.push(`item "${name}" is not visible`); continue; }
    if (ir.left < -tol || ir.right > vw + tol) problems.push(`item "${name}" runs ${px(Math.max(-ir.left, ir.right - vw))} outside the window`);
    // In a list that scrolls, it is the list that must be on the screen.
    const box = scrollerOf(it)?.getBoundingClientRect() ?? ir;
    if (box.top < -tol || box.bottom > vh + tol) problems.push(`item "${name}" runs ${px(Math.max(-box.top, box.bottom - vh))} outside the window`);
    if (vw <= phoneMax && ir.height < tap - 0.5) problems.push(`item "${name}" is ${px(ir.height)} tall, under ${tap} px`);
  }
  return problems;
}

type Step = { screen: string; size: string; theme: string; info: TestInfo; run: string; skip?: (menu: string) => boolean };

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

/** Measures the panels open now, takes the screenshot, and returns their defects. */
async function inspect(page: Page, step: Step, menu: string): Promise<{ defects: Defect[]; opened: boolean }> {
  const count = await page.evaluate(openPanels);
  if (!count) return { defects: [], opened: false };
  const defects: Defect[] = [];
  const size = { phoneMax: PHONE_MAX_WIDTH, tap: TAP, tol: TOLERANCE };
  for (let i = 0; i < count; i++) {
    for (const what of await page.evaluate(measurePanel, { tag: String(i), ...size })) defects.push({ screen: step.screen, menu, size: step.size, theme: step.theme, what });
  }
  // Named for who looks at it: screen-menu-size-theme.png, in the run's output folder (gitignored).
  await page.screenshot({ path: step.info.outputPath(`${step.screen}-${slug(menu)}-${step.size}-${step.theme}.png`) }).catch(() => undefined);
  return { defects, opened: true };
}

/** Presses Escape and waits until nothing is open; returns whether it closed. */
async function closeWithEscape(page: Page): Promise<boolean> {
  await page.keyboard.press("Escape");
  for (let i = 0; i < 20; i++) {
    if ((await page.evaluate(openPanels)) === 0) return true;
    await page.waitForTimeout(100);
  }
  return false;
}

/** Opens every menu, popover, dropdown and dialog trigger on the page in turn; returns what was walked and what is wrong. */
export async function walkMenus(page: Page, step: Step): Promise<{ walked: string[]; defects: Defect[] }> {
  const walked: string[] = [];
  const defects: Defect[] = [];
  const url = page.url();
  const first = await page.evaluate(findTriggers);
  const seen = new Map<string, number>();
  for (let i = 0; i < first.length; i++) {
    // Panels from the one before must be gone; the page may have moved on, so come back to where we were.
    if (page.url() !== url) { await page.goto(url); await page.waitForLoadState("networkidle"); }
    const now = await page.evaluate(findTriggers);
    const n = seen.get(first[i].label) ?? 0;
    seen.set(first[i].label, n + 1);
    const idx = now.map((t, k) => ({ t, k })).filter(({ t }) => t.label === first[i].label)[n]?.k;
    if (idx === undefined) continue; // the trigger went away (a changed layout): nothing to open
    const base = first[i].label.replaceAll(step.run, "").replace(/\s+/g, " ").trim(); // the run id is random: a screenshot keeps the same name every run
    const label = n ? `${base} ${n + 1}` : base;
    if (step.skip?.(label)) continue;
    const trigger = page.locator(`[data-menu-walk="${idx}"]`);
    await trigger.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => undefined);
    await trigger.click({ button: now[idx].kind === "context" ? "right" : "left", timeout: 4000 }).catch(() => undefined);
    // A panel comes in a moment (an animation or a first fetch); wait for one, but not for ever (a link just leaves).
    let opened = false;
    for (let t = 0; t < 12 && !opened; t++) { await page.waitForTimeout(150); if (page.url() !== url) break; opened = (await page.evaluate(openPanels)) > 0; }
    if (!opened) continue; // it did not open a panel (it navigated or toggled something inline)
    walked.push(label);
    await page.waitForTimeout(250); // let a slide-in settle: measure it where it stays
    const r = await inspect(page, step, label);
    defects.push(...r.defects);
    if (!(await closeWithEscape(page))) { defects.push({ screen: step.screen, menu: label, size: step.size, theme: step.theme, what: "Escape did not close it" }); await page.goto(url); await page.waitForLoadState("networkidle"); }
  }
  return { walked, defects };
}

/** Runs in the page: tags the ask box (the smallest box around "New Action about" that also holds the Assign Action button) and returns whether there is one. */
function tagAskBox(): boolean {
  const el = [...document.querySelectorAll("*")].find((x) => x.children.length === 0 && /New Action about/.test(x.textContent ?? ""));
  if (!el) return false;
  let box: Element | null = el;
  while (box && ![...box.querySelectorAll("button")].some((b) => /Assign Action/.test(b.textContent ?? ""))) box = box.parentElement;
  if (!box) return false;
  document.querySelectorAll("[data-panel-walk]").forEach((e) => e.removeAttribute("data-panel-walk"));
  box.setAttribute("data-panel-walk", "0");
  return true;
}

/** Where to find the points: on the page itself, or in a dialog a step opens first (a widget "Maximise"d). */
export type PointsIn = { name: string; open?: (page: Page) => Promise<void> };

/** Clicks the first, middle and last point or bar of the page's (or the dialog's) chart, and measures the ask-and-assign box that opens. */
export async function walkChartPoints(page: Page, step: Step, where: PointsIn = { name: "chart point" }): Promise<{ walked: string[]; defects: Defect[] }> {
  const walked: string[] = [];
  const defects: Defect[] = [];
  const url = page.url();
  // Back to the start before the next point; after the last one the page is left plain (no dialog open over it).
  const reset = async (again: boolean) => { await page.goto(url); await page.waitForLoadState("networkidle"); if (again) await where.open?.(page); };
  if (where.open) await where.open(page);
  const marks = `${where.open ? '[role="dialog"] ' : ""}[data-period] circle, ${where.open ? '[role="dialog"] ' : ""}[data-period] rect`;
  const total = await page.locator(marks).count();
  const picks = [...new Set([0, Math.floor(total / 2), total - 1].filter((i) => i >= 0 && total > 0))];
  for (const i of picks) {
    const mark = page.locator(marks).nth(i);
    await mark.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => undefined);
    const box = await mark.boundingBox();
    if (!box) continue;
    const label = `${where.name} ${i === picks[0] ? "first" : i === picks[picks.length - 1] ? "last" : "middle"}`;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); // a real hit test, like a finger
    let found = false;
    for (let t = 0; t < 12 && !found; t++) { await page.waitForTimeout(150); found = await page.evaluate(tagAskBox); }
    if (!found) { await reset(i !== picks[picks.length - 1]); continue; } // this point opens nothing
    walked.push(label);
    await page.waitForTimeout(700); // an ask box scrolls itself into view smoothly; look where it ends
    for (const w of await page.evaluate(measurePanel, { tag: "0", phoneMax: PHONE_MAX_WIDTH, tap: TAP, tol: TOLERANCE })) defects.push({ screen: step.screen, menu: label, size: step.size, theme: step.theme, what: w });
    await page.screenshot({ path: step.info.outputPath(`${step.screen}-${slug(label)}-${step.size}-${step.theme}.png`) }).catch(() => undefined);
    await reset(i !== picks[picks.length - 1]);
  }
  return { walked, defects };
}
