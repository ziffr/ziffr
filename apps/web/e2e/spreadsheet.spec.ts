// Numbers where they are (GLOSSARY: Metric, Workspace; spec 0147, test table D): a person shows Ziffr once where each
// number is in a workbook, and later versions are read by themselves. Every test is `test.fixme` until the screens are
// built: change `todo` below to `test` then. The controls are named in ./spreadsheet.testids, the expected figures come
// from the corpus's truth table, and "today" is fixed per file version.
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import * as XLSX from "xlsx";

import { passwordProtected, workbookOf, zipBomb, monthHeaders } from "../src/spreadsheet-source/hostile";
import { expect, test, type People } from "./fixtures";
import { ROUTE, ids } from "./spreadsheet.testids";
import { stack } from "./support/stack";
import { adminClient, type MetricRef } from "./support/world";

const todo = test.fixme;

const CORPUS = path.join(__dirname, "../../../packages/core/src/test/workbooks/corpus");
type Figure = { metric: string; period: string; value: number; change?: string };
type Version = { today: string; files: { name: string; path: string }[]; expect: { values: Figure[]; held: { metric: string; reason: string }[] } };
type Case = {
  id: string;
  metrics: Record<string, { name: string }>;
  places: { metric: string; pick: { tab: string; cell: string }; suggested?: boolean }[];
  versions: Version[];
};

function corpus(id: string): Case {
  const truth = JSON.parse(readFileSync(path.join(CORPUS, "truth.json"), "utf8")) as { cases: Case[] } | Case[];
  const found = (Array.isArray(truth) ? truth : truth.cases).find((c) => c.id === id);
  if (!found) throw new Error(`no case ${id} in the corpus`);
  return found;
}

type Upload = { name: string; mimeType: string; buffer: Buffer };
const upload = (name: string, bytes: Uint8Array): Upload => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(bytes) });
const version = (c: Case, i: number): Upload => {
  const [f] = c.versions[i].files;
  return upload(f.name, readFileSync(path.join(CORPUS, f.path)));
};

/** Opens the screen on a fixed day and hands it a file. */
async function drop(page: Page, file: Upload, today: string) {
  await page.clock.setFixedTime(new Date(`${today}T12:00:00Z`));
  await page.goto(ROUTE);
  await page.getByTestId(ids.file).setInputFiles(file);
}

/** Makes the case's Metrics, named as in the workbook unless `rename` says otherwise. */
async function metrics(people: People, c: Case, rename: Record<string, string> = {}) {
  const made: Record<string, MetricRef> = {};
  for (const [key, m] of Object.entries(c.metrics)) made[key] = await people.metric(rename[key] ?? m.name, { submitters: ["admin"] });
  return made;
}

const row = (page: Page, m: MetricRef) => page.locator(`[data-testid="${ids.metric}"][data-metric="${m.id}"]`);
const heldFor = (page: Page, m: MetricRef) => page.locator(`[data-testid="${ids.held}"][data-metric="${m.id}"]`);

async function clickCell(page: Page, at: { tab: string; cell: string }) {
  await page.locator(`[data-testid="${ids.tab}"][data-tab="${at.tab}"]`).click();
  await page.locator(`[data-testid="${ids.cell}"][data-cell="${at.cell}"]`).click();
}

/** Confirms or clicks every Place of the case and saves it. */
async function mapAll(page: Page, c: Case, m: Record<string, MetricRef>, byClick: string[] = []) {
  for (const place of c.places) {
    const line = row(page, m[place.metric]);
    if (byClick.includes(place.metric)) {
      await line.getByTestId(ids.pick).click();
      await clickCell(page, place.pick);
    } else {
      await expect(line).toHaveAttribute("data-state", "suggested");
      await line.getByTestId(ids.confirm).click();
    }
    await page.getByTestId(ids.save).click();
    await expect(line).toHaveAttribute("data-state", "confirmed");
  }
}

async function send(page: Page) {
  await page.getByTestId(ids.send).click();
  await expect(page.getByTestId(ids.sent)).toBeVisible();
}

/** What is recorded for a Metric, by period: read from the database, not from the screen under test. */
async function recorded(m: MetricRef): Promise<Record<string, number>> {
  const { data, error } = await adminClient(stack()).from("observations").select("period_start,value").eq("metric_id", m.id);
  if (error) throw new Error(error.message);
  return Object.fromEntries((data as { period_start: string; value: number }[]).map((o) => [o.period_start, Number(o.value)]));
}

const truthOf = (v: Version, key: string) => Object.fromEntries(v.expect.values.filter((x) => x.metric === key).map((x) => [x.period, x.value]));

/** The attributes of the values offered for sending. */
const offered = (page: Page) =>
  page.getByTestId(ids.value).evaluateAll((els) => els.map((e) => ({ metric: e.getAttribute("data-metric"), period: e.getAttribute("data-period"), value: Number(e.getAttribute("data-value")) })));

async function expectRecorded(m: Record<string, MetricRef>, v: Version) {
  for (const [key, ref] of Object.entries(m)) await expect.poll(() => recorded(ref)).toMatchObject(truthOf(v, key));
}

/** A first mapping of a corpus case, sent. */
async function mapAndSend(page: Page, people: People, c: Case) {
  const m = await metrics(people, c);
  await drop(page, version(c, 0), c.versions[0].today);
  await mapAll(page, c, m);
  await page.getByTestId(ids.check).click();
  await send(page);
  await expectRecorded(m, c.versions[0]);
  return m;
}

test.describe("numbers where they are", { tag: "@spreadsheet" }, () => {
  todo("D1 first mapping: drop, confirm, click a missing one, choose actuals, check, send", async ({ people }) => {
    const c = corpus("a1-across");
    const m = await metrics(people, c, { headcount: "People on board" });
    const page = people.admin;
    await drop(page, version(c, 0), c.versions[0].today);
    await expect(row(page, m.revenue)).toHaveAttribute("data-state", "suggested");
    await expect(row(page, m.headcount)).toHaveAttribute("data-state", "open");
    await page.locator(`[data-testid="${ids.actuals}"][data-kind="up_to_last_completed"]`).click();
    await mapAll(page, c, m, ["headcount"]);
    await page.getByTestId(ids.check).click();
    await expect(page.getByTestId(ids.value)).toHaveCount(c.versions[0].expect.values.length);
    await people.shot("check");
    await send(page);
    await expectRecorded(m, c.versions[0]);
    await page.goto(`/metrics/${m.headcount.slug}?tab=history`);
    await expect(page.getByRole("heading", { level: 1, name: /People on board/ })).toBeVisible();
  });

  todo("D2 the next version under another name needs no mapping", async ({ people }) => {
    const c = corpus("b-new_file_name");
    const page = people.admin;
    const m = await mapAndSend(page, people, c);
    await drop(page, version(c, 1), c.versions[1].today);
    await expect(page.getByTestId(ids.value).first()).toBeVisible();
    await expect(page.getByTestId(ids.save)).toHaveCount(0);
    await expect(page.getByTestId(ids.held)).toHaveCount(0);
    await send(page);
    await expectRecorded(m, c.versions[1]);
  });

  todo("D3 a renamed label is held with its reason and fixed by one click", async ({ people }) => {
    const c = corpus("b-label_renamed");
    const page = people.admin;
    const m = await mapAndSend(page, people, c);
    const [lost] = c.versions[1].expect.held;
    await drop(page, version(c, 1), c.versions[1].today);
    await expect(heldFor(page, m[lost.metric])).toHaveAttribute("data-code", lost.reason);
    await expect(page.getByTestId(ids.held)).toHaveCount(c.versions[1].expect.held.length);
    const before = (await offered(page)).filter((v) => v.metric !== String(m[lost.metric].id));

    // The renamed label is the one text in the second version that the first did not have.
    const tab = c.places.find((p) => p.metric === lost.metric)!.pick.tab;
    const texts = (i: number) => {
      const sheet = XLSX.read(version(c, i).buffer).Sheets[tab];
      return Object.entries(sheet).filter(([a, cell]) => /^A\d+$/.test(a) && typeof (cell as XLSX.CellObject).v === "string").map(([a, cell]) => [a, String((cell as XLSX.CellObject).v)]);
    };
    const old = new Set(texts(0).map(([, text]) => text));
    const [address] = texts(1).find(([, text]) => !old.has(text))!;

    await heldFor(page, m[lost.metric]).getByTestId(ids.fix).click();
    await clickCell(page, { tab, cell: address });
    await page.getByTestId(ids.save).click();
    await expect(heldFor(page, m[lost.metric])).toHaveCount(0);
    expect((await offered(page)).filter((v) => v.metric !== String(m[lost.metric].id))).toEqual(before);
  });

  todo("D4 down, across and single in one file; an unchanged single without a date is held until ticked", async ({ people }) => {
    const page = people.admin;
    const m = {
      revenue: await people.metric("Revenue", { submitters: ["admin"] }),
      orders: await people.metric("Orders", { submitters: ["admin"] }),
      cash: await people.metric("Cash at bank", { submitters: ["admin"] }),
    };
    const file = (name: string) =>
      upload(name, workbookOf({
        Across: [monthHeaders(3), ["Revenue", 11, 12, 13]],
        Down: [["Month", "Orders"], ["2026-01-01", 21], ["2026-02-01", 22], ["2026-03-01", 23]],
        Single: [["Cash at bank", 500]],
      }));
    await drop(page, file("one.xlsx"), "2026-04-15");
    for (const [ref, at] of [[m.revenue, { tab: "Across", cell: "D2" }], [m.orders, { tab: "Down", cell: "B4" }], [m.cash, { tab: "Single", cell: "B1" }]] as const) {
      await row(page, ref).getByTestId(ids.pick).click();
      await clickCell(page, at);
      await page.getByTestId(ids.save).click();
    }
    await page.getByTestId(ids.check).click();
    // The first time, the period of a single cell without a date is the person's to confirm.
    await expect(heldFor(page, m.cash)).toHaveAttribute("data-code", "single_period_unconfirmed");
    await heldFor(page, m.cash).getByTestId(ids.confirmHeld).check();
    await send(page);
    expect(await recorded(m.orders)).toEqual({ "2026-01-01": 21, "2026-02-01": 22, "2026-03-01": 23 });
    expect(await recorded(m.cash)).toEqual({ "2026-03-01": 500 });

    await drop(page, file("two.xlsx"), "2026-05-15");
    await expect(heldFor(page, m.cash)).toHaveAttribute("data-code", "single_unchanged_without_date");
    await heldFor(page, m.cash).getByTestId(ids.confirmHeld).check();
    await send(page);
    await expect.poll(() => recorded(m.cash)).toEqual({ "2026-03-01": 500, "2026-04-01": 500 });
  });

  for (const [id, control] of [["a6-in_thousands", ids.scale], ["a6-cost-sign", ids.sign], ["a6-percent", ids.percent]] as const) {
    todo(`D5 ${id}: scale, sign and percent are shown before confirming`, async ({ people }) => {
      const c = corpus(id);
      const m = await metrics(people, c);
      const page = people.admin;
      const [place] = c.places;
      await drop(page, version(c, 0), c.versions[0].today);
      await row(page, m[place.metric]).getByTestId(ids.pick).click();
      await clickCell(page, place.pick);
      await expect(page.getByTestId(control)).toBeVisible();
      for (const [period, value] of Object.entries(truthOf(c.versions[0], place.metric))) {
        await expect(page.locator(`[data-testid="${ids.preview}"][data-period="${period}"]`)).toHaveAttribute("data-value", String(value));
      }
      expect(await recorded(m[place.metric])).toEqual({});
    });
  }

  for (const id of ["a5-actual-plan", "a5-forecast-filled"]) {
    todo(`D6 ${id}: plan and forecast are never offered to send`, async ({ people }) => {
      const c = corpus(id);
      const m = await metrics(people, c);
      const page = people.admin;
      await drop(page, version(c, 0), c.versions[0].today);
      await mapAll(page, c, m);
      await page.getByTestId(ids.check).click();
      const allowed = c.versions[0].expect.values.map((v) => `${m[v.metric].id}|${v.period}|${v.value}`).sort();
      expect((await offered(page)).map((v) => `${v.metric}|${v.period}|${v.value}`).sort()).toEqual(allowed);
    });
  }

  todo("D7 only confirmed values and labels leave the browser", async ({ people }) => {
    const page = people.admin;
    const revenue = await people.metric("Revenue", { submitters: ["admin"] });
    const sentOut: string[] = [];
    page.on("request", (r) => sentOut.push(`${r.url()} ${r.postData() ?? ""}`));
    const file = upload("Confidential plan.xlsx", workbookOf({
      "Secret tab": [["Salary of a person", 98765]],
      P: [monthHeaders(5), ["Revenue", 11, 12, 13, 7001, 7002], ["Board bonus", 55555, 55556, 55557, 55558, 55559]],
    }));
    await drop(page, file, "2026-04-15");
    await row(page, revenue).getByTestId(ids.confirm).click();
    await page.getByTestId(ids.save).click();
    await page.getByTestId(ids.check).click();
    await send(page);
    const all = sentOut.join("\n");
    // Neither the file (by its zip signature or name) nor anything from a cell that no confirmed Place reads.
    for (const text of [/Salary/, /98765/, /Board bonus/, /55555/, /7001/, /7002/, /Confidential/, /Secret tab/, /PK\u0003\u0004/, /UEsDB/]) expect(all).not.toMatch(text);
  });

  todo("D8 hostile files are refused and markup in labels stays text", async ({ people }) => {
    const page = people.admin;
    const label = "<img src=x onerror=alert(1)>";
    const m = await people.metric("Revenue", { submitters: ["admin"] });
    const dialogs: string[] = [];
    page.on("dialog", (d) => { dialogs.push(d.message()); void d.dismiss(); });
    for (const [bytes, code] of [
      [new Uint8Array(30 * 1024 * 1024), "too_large"],
      [zipBomb(600), "unpacked_too_large"],
      [passwordProtected(), "password_protected"],
    ] as const) {
      await drop(page, upload("hostile.xlsx", bytes), "2026-04-15");
      await expect(page.getByTestId(ids.refusal)).toHaveAttribute("data-code", code);
    }
    await drop(page, upload("labels.xlsx", workbookOf({ P: [monthHeaders(3), [label, 1, 2, 3]] })), "2026-04-15");
    await row(page, m).getByTestId(ids.pick).click();
    await clickCell(page, { tab: "P", cell: "D2" });
    await expect(page.locator(`[data-testid="${ids.cell}"][data-cell="A2"]`)).toHaveText(label);
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    expect(dialogs).toEqual([]);
  });

  todo("D9 a person sees and sends only their Metrics, and not another person's Source", async ({ people }) => {
    const mine = await people.metric("Revenue", { submitters: ["admin"] });
    const theirs = await people.metric("Orders", { submitters: ["member"] });
    await people.share(theirs, "admin");
    const file = () => upload("p.xlsx", workbookOf({ P: [monthHeaders(3), ["Revenue", 1, 2, 3], ["Orders", 4, 5, 6]] }));
    await drop(people.admin, file(), "2026-04-15");
    await expect(row(people.admin, mine)).toBeVisible();
    // Seeing a Metric is not enough: only what the person may submit is offered.
    await expect(row(people.admin, theirs)).toHaveCount(0);
    await row(people.admin, mine).getByTestId(ids.confirm).click();
    await people.admin.getByTestId(ids.save).click();
    await people.admin.getByTestId(ids.check).click();
    await send(people.admin);
    await people.admin.goto(ROUTE);
    const source = await people.admin.getByTestId(ids.source).getAttribute("data-source");
    for (const who of ["member", "guest"] as const) {
      await people[who].goto(ROUTE);
      await expect(people[who].getByTestId(ids.source)).toHaveCount(0);
      await people[who].goto(`${ROUTE}/${source}`);
      await expect(people[who].getByText(mine.name)).toHaveCount(0);
    }
  });

  todo("D12 a name that fits two Metrics sends nothing, is asked once and then remembered", async ({ page, people }) => {
    const first = await people.metric("Sales", { submitters: ["admin"] });
    const second = await people.metric("Sales", { submitters: ["admin"] });
    const ziffrTab = (value: number) => {
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Metric", "2026-03"], ["  SALES ", value]]), "Ziffr");
      return upload("sales.xlsx", XLSX.write(book, { type: "buffer", bookType: "xlsx" }));
    };
    const question = page.getByTestId(ids.nameQuestion);

    await drop(page, ziffrTab(5), "2026-04-10");
    await expect(question).toHaveAttribute("data-name", /sales/i);
    await expect(page.getByTestId(ids.value)).toHaveCount(0);
    await question.locator(`[data-testid="${ids.nameChoice}"][data-metric="${second.id}"]`).click();
    await page.getByTestId(ids.check).click();
    await send(page);
    expect(await recorded(second)).toEqual({ "2026-03-01": 5 });
    expect(await recorded(first)).toEqual({});

    await drop(page, ziffrTab(6), "2026-04-11");
    await expect(page.locator(`[data-testid="${ids.value}"][data-metric="${second.id}"]`)).toHaveCount(1);
    await expect(question).toHaveCount(0);
  });

  todo("D10 a correction of an earlier month goes the usual correction way", async ({ people }) => {
    const c = corpus("b-earlier_month_corrected");
    const page = people.admin;
    const m = await mapAndSend(page, people, c);
    const fix = c.versions[1].expect.values.find((v) => v.change === "correction")!;
    const before = (await recorded(m[fix.metric]))[fix.period];
    await drop(page, version(c, 1), c.versions[1].today);
    const line = page.locator(`[data-testid="${ids.value}"][data-metric="${m[fix.metric].id}"][data-period="${fix.period}"]`);
    await expect(line).toHaveAttribute("data-change", "correction");
    expect((await recorded(m[fix.metric]))[fix.period]).toBe(before);
    await send(page);
    await expect.poll(async () => (await recorded(m[fix.metric]))[fix.period]).toBe(fix.value);
    // The same trail as a value typed again by hand: the Metric's history shows both.
    await page.goto(`/metrics/${m[fix.metric].slug}?tab=history`);
    await expect(page.getByRole("main")).toContainText(String(Math.floor(fix.value / 1000)));
  });

  for (const width of [390, 320]) {
    for (const scheme of ["light", "dark"] as const) {
      todo(`D11 ${width} wide, ${scheme}: keyboard only, no sideways scroll`, async ({ people }) => {
        const c = corpus("a1-across");
        const m = await metrics(people, c);
        const page = people.admin;
        await page.setViewportSize({ width, height: 800 });
        await page.emulateMedia({ colorScheme: scheme });
        const noSideways = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
        /** Moves focus with Tab until it is on the control, then presses Enter: no mouse. */
        const press = async (testid: string) => {
          const target = page.getByTestId(testid).first();
          for (let i = 0; i < 80 && !(await target.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press("Tab");
          await expect(target).toBeFocused();
          const box = await target.boundingBox();
          expect(box!.height).toBeGreaterThanOrEqual(44);
          await page.keyboard.press("Enter");
        };
        await drop(page, version(c, 0), c.versions[0].today);
        await noSideways();
        for (const place of c.places) {
          await expect(row(page, m[place.metric])).toBeVisible();
          await press(ids.confirm);
          await noSideways();
          await press(ids.save);
        }
        await press(ids.check);
        await noSideways();
        await people.shot("check");
        await press(ids.send);
        await expect(page.getByTestId(ids.sent)).toBeVisible();
        await noSideways();
      });
    }
  }
});
