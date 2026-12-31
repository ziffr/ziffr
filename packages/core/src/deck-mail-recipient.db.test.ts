// What a Deck Mail holds for its recipient, against the real database (GLOSSARY: Deck Mail, Total, Snapshot Part): a slide
// showing a number that rests on a closed Total goes only to an address that may see that Total, on every way a mail is
// sent and in both formats. Mail and the PDF service are stubs.
import { importProvisional } from "./provisional";
import { createViewLink, openViewLink } from "./view-links";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { actorForSecret, actorOfKey, createAccessKey, KEY_ROW } from "./access-keys";
import type { KeyActor } from "./actor";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { takeDeckPrintPass } from "./deck-pdf";
import { proposeDeckMail } from "./assistant-figures";
import { prepareDeckMail, sendDeckMail, sendDeckMailAfterYes, sendDeckMailWithKey, type DeckMailFile } from "./deck-mails";
import { readDeck, type ReadDeck } from "./deck-read";
import { makeMadeDeckFromSnapshot } from "./deck-write";
import type { MailTransport } from "./mail";
import { showSnapshot, takeSnapshot } from "./snapshots";
import { workspace } from "./test/db-fixtures";
import { must } from "./test/offered-fixtures";
import { createTotal } from "./total-changes";
import { openTotal, totalOpening } from "./total-opening";

// Acting after a spoken yes is switched off in the product; here it is on, to check what is read back.
vi.mock("./after-a-yes-switch", () => ({ AFTER_A_YES_OFFERED: true }));
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
const SETTINGS = { ZIFFR_SMTP_URL: "smtp://127.0.0.1:1", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test", ZIFFR_SECRETS_KEY: Buffer.alloc(32, 32).toString("base64") };
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c().catch(() => {}); });

const outsider = () => `chair-${randomUUID().slice(0, 8)}@example.test`;
const slide = (id: string, type: string, metrics: number[]) => ({ id, type, metrics, options: {}, headline: null, hidden: false, answers: [] });
const outbox = () => {
  const sent: { to: string; text: string; files: string[] }[] = [];
  const transport: MailTransport = async (m) => { sent.push({ to: m.to, text: m.text, files: (m.files ?? []).map((f) => f.filename) }); return { messageId: "stub" }; };
  return { sent, transport };
};

/** An owner's Total "Sum" over Revenue and Costs, a deck with a slide of Revenue, one of the Total alone and one of the
 * Total with what it adds up, and two members: `full` sees all three Metrics, `partial` the Total and Revenue only. */
async function setup() {
  const w = await workspace("Acme"); cleanups.push(w.cleanup);
  const person = async (kind: "owner" | "member") => { const email = `${randomUUID().slice(0, 8)}@example.test`; return { email, id: await w.person(kind, { email }) }; };
  const me = await person("owner"), full = await person("member"), partial = await person("member");
  const rev = await w.metric(me.id, { name: "Revenue", unit: "EUR" });
  const costs = await w.metric(me.id, { name: "Costs", unit: "EUR" });
  await w.value(rev.id, "2026-11-01", 222, me.id);
  await w.value(costs.id, "2026-11-01", 5, me.id);
  const owner = w.actor(me.id);
  const total = await createTotal(owner, { name: "Sum", parts: [rev.id, costs.id] }, { recordCreated: async () => undefined, promptSubmitter: async () => false as const });
  const see = (metric: number, user: string) => must(db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: metric, user_id: user, role: "viewer" }));
  for (const m of [total.id, rev.id, costs.id]) await see(m, full.id);
  for (const m of [total.id, rev.id]) await see(m, partial.id);
  const slides = [slide("sl_rev", "summary", [rev.id]), slide("sl_total", "summary", [total.id]), slide("sl_all", "summary", [total.id, rev.id, costs.id])];
  const deck = (await must(db().from("decks").insert({ name: "Quarter", made: true, owner_id: me.id, workspace_id: w.id, document: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides } }).select("id").single()))!.id as number;
  const { secret } = await createAccessKey(owner, { name: "Assistant", scopes: ["decks:read", "decks:send"], expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
  const key = (await actorForSecret(secret)) as KeyActor;
  const redraw = (next: object[]) => must(db().from("decks").update({ document: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides: next } }).eq("id", deck));
  const open = async () => openTotal(owner, total.id, (await totalOpening(owner, total.id)).fingerprint);
  return { w, me, full, partial, owner, rev, costs, total, deck, key, open, redraw };
}
type Setup = Awaited<ReturnType<typeof setup>>;
const given = (read: ReadDeck) => read.deck.description.slides.map((s) => s.id);
const slidesTo = async (s: Setup, to?: string) => given(await readDeck(s.owner, s.deck, { forFile: true, mailTo: to }));
const seenBy = () => {
  const reads: ReadDeck[] = [];
  const file: DeckMailFile = async (read) => { reads.push(read); return { filename: "Quarter.pptx", content: Buffer.from("slides") }; };
  return { reads, file };
};

/** A stub PDF service: `onPass` does with the Print Pass what the print page would. */
async function printService(onPass: (pass: string) => Promise<void>) {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => void (async () => {
      await onPass((JSON.parse(body) as { pass: string }).pass);
      res.writeHead(200, { "content-type": "application/pdf" }); res.end("%PDF-1.4 stub");
    })());
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  process.env.ZIFFR_PDF_RENDER_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  process.env.ZIFFR_PDF_SECRET = "p".repeat(32);
  cleanups.push(async () => { delete process.env.ZIFFR_PDF_RENDER_URL; delete process.env.ZIFFR_PDF_SECRET; server.close(); });
}

describe("a Total in a Deck Mail", () => {
  it("is judged by what a member sees, and for anyone else by what the file shows", async () => {
    const s = await setup();
    expect(await slidesTo(s)).toEqual(["sl_rev", "sl_total", "sl_all"]);
    expect(await slidesTo(s, s.full.email)).toEqual(["sl_rev", "sl_total", "sl_all"]);
    expect(await slidesTo(s, s.partial.email)).toEqual(["sl_rev"]);
    // The third slide shows every part, so the file itself lets an outsider add the Total up.
    expect(await slidesTo(s, outsider())).toEqual(["sl_rev", "sl_total", "sl_all"]);
    await db().from("decks").update({ document: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides: [slide("sl_rev", "summary", [s.rev.id]), slide("sl_total", "summary", [s.total.id])] } }).eq("id", s.deck);
    const cut = await readDeck(s.owner, s.deck, { forFile: true, mailTo: outsider() });
    expect([given(cut), cut.leftOut, cut.keptFromRecipient]).toEqual([["sl_rev"], 1, 1]);
    expect(cut.data.metrics.map((m) => m.id)).toEqual([s.rev.id]);
    expect(JSON.stringify(cut)).not.toContain("227");
    await s.open();
    expect(await slidesTo(s, outsider())).toEqual(["sl_rev", "sl_total"]);
    expect(await slidesTo(s, s.partial.email)).toEqual(["sl_rev", "sl_total"]);
  });

  it("is sent no Provisional value of a Total", async () => {
    const s = await setup();
    const today = new Date().toISOString().slice(0, 10);
    await importProvisional(s.w.id, s.rev.id, `${today.slice(0, 7)}-01`, 700, { asOf: today });
    await importProvisional(s.w.id, s.costs.id, `${today.slice(0, 7)}-01`, 30, { asOf: today });
    const early = async (to?: string) => Object.keys((await readDeck(s.owner, s.deck, { forFile: true, mailTo: to })).data.provisional ?? {}).map(Number).sort((a, b) => a - b);
    expect(await early()).toEqual([s.rev.id, s.costs.id, s.total.id].sort((a, b) => a - b));
    expect(await early(s.full.email)).toEqual([s.rev.id, s.costs.id]);
    // Nor does any slide type get it to print: a questions slide over the Total, mailed or behind a View Link.
    await s.redraw([{ ...slide("sl_q", "questions", [s.total.id]), answers: [{ question: "Why?", text: "Because.", writtenOn: null }] }]);
    expect(JSON.stringify((await readDeck(s.owner, s.deck, { forFile: true, mailTo: outsider() })).data)).not.toContain("730");
    const token = await createViewLink(s.owner, "deck", s.deck, { label: "Deck", expires: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10), frozen: false });
    expect(JSON.stringify(await openViewLink(token))).not.toContain('"value":730');
  });

  it("stays out on each way of sending, and the sender is told", async () => {
    const s = await setup(); const mail = outbox(); const { reads, file } = seenBy();
    const prepare = () => prepareDeckMail(s.key, { deck: s.deck, format: "powerpoint", email: s.partial.email });
    await sendDeckMail(s.owner, (await prepare()).id, { approve: true }, file, mail.transport);
    await sendDeckMailWithKey(s.key, (await prepare()).id, file, mail.transport);
    await sendDeckMailAfterYes(s.key, (await prepare()).id, file, mail.transport);
    expect(reads.map(given)).toEqual([["sl_rev"], ["sl_rev"], ["sl_rev"]]);
    const notes = mail.sent.filter((m) => m.to === s.me.email);
    expect(notes).toHaveLength(3);
    for (const n of notes) expect(n.text).toContain("Left out: 2 slides with a Total this address may not see.");
    expect(mail.sent.filter((m) => m.to === s.partial.email).every((m) => !m.text.includes("Left out"))).toBe(true);
  });

  it("is not sent at all, and stays to be sent, when no slide is left", async () => {
    const s = await setup(); const mail = outbox(); const { reads, file } = seenBy();
    await db().from("decks").update({ document: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides: [slide("sl_total", "summary", [s.total.id])] } }).eq("id", s.deck);
    const m = await prepareDeckMail(s.key, { deck: s.deck, format: "powerpoint", email: s.partial.email });
    await expect(sendDeckMail(s.owner, m.id, {}, file, mail.transport)).rejects.toThrow(/no slide that address can be given/);
    expect([reads.length, mail.sent.length]).toEqual([0, 0]);
  });

  it("stays out of the PDF: the print page is cut for the mail's address", async () => {
    const s = await setup(); const mail = outbox(); const printed: string[][] = [];
    await printService(async (pass) => {
      const page = await takeDeckPrintPass(pass, s.deck);
      printed.push(page ? given(page.read) : []);
    });
    const file: DeckMailFile = async (_read, _today, pdf) => ({ filename: "Quarter.pdf", content: Buffer.from(await pdf!()) });
    const m = await prepareDeckMail(s.key, { deck: s.deck, format: "pdf", email: s.partial.email });
    await sendDeckMail(s.owner, m.id, {}, file, mail.transport);
    expect(printed).toEqual([["sl_rev"]]);
  });

  it("is not vouched for by a hidden slide, which the file does not hold", async () => {
    const s = await setup();
    await s.redraw([slide("sl_rev", "summary", [s.rev.id]), slide("sl_total", "summary", [s.total.id]), { ...slide("sl_all", "summary", [s.total.id, s.rev.id, s.costs.id]), hidden: true }]);
    expect(await slidesTo(s)).toEqual(["sl_rev", "sl_total", "sl_all"]);
    const cut = await readDeck(s.owner, s.deck, { forFile: true, mailTo: outsider() });
    expect([given(cut), cut.leftOut, cut.keptFromRecipient]).toEqual([["sl_rev"], 1, 1]);
    expect(given(await readDeck(s.owner, s.deck, { forFile: true, mailTo: s.full.email }))).toEqual(["sl_rev", "sl_total"]);
  });

  it("is not vouched for by a slide that only names the Metrics", async () => {
    const s = await setup();
    await s.redraw([slide("sl_total", "summary", [s.total.id]), slide("sl_def", "definitions", [s.total.id, s.rev.id, s.costs.id]), slide("sl_q", "questions", [s.rev.id, s.costs.id])]);
    expect(await slidesTo(s, outsider())).toEqual(["sl_def", "sl_q"]);
  });

  it("needs what it adds up in the same periods as the file shows the Total", async () => {
    const s = await setup();
    for (const [period, a, b] of [["2026-09-01", 100, 1], ["2026-10-01", 200, 2]] as const) {
      await s.w.value(s.rev.id, period, a, s.me.id);
      await s.w.value(s.costs.id, period, b, s.me.id);
    }
    // The list shows the two newest periods of what is added up, the chart of the Total all three.
    await s.redraw([slide("sl_parts", "summary", [s.rev.id, s.costs.id]), slide("sl_chart", "chart", [s.total.id])]);
    expect(await slidesTo(s, outsider())).toEqual(["sl_parts"]);
    expect(await slidesTo(s, s.full.email)).toEqual(["sl_parts", "sl_chart"]);
    await s.redraw([slide("sl_parts", "chart", [s.rev.id, s.costs.id]), slide("sl_chart", "chart", [s.total.id])]);
    expect(await slidesTo(s, outsider())).toEqual(["sl_parts", "sl_chart"]);
  });

  it("takes another spelling of a member's mailbox as that member", async () => {
    const s = await setup();
    const spelled = (email: string) => email.toUpperCase().replace("@", "+BOARD@");
    expect(await slidesTo(s, spelled(s.partial.email))).toEqual(["sl_rev"]);
    // It may be someone else's address: the file has to show what a Total adds up, too.
    await s.redraw([slide("sl_rev", "summary", [s.rev.id]), slide("sl_total", "summary", [s.total.id])]);
    expect(await slidesTo(s, s.full.email.toUpperCase())).toEqual(["sl_rev", "sl_total"]);
    expect(await slidesTo(s, spelled(s.full.email))).toEqual(["sl_rev"]);
  });

  it("sends nothing when only the cover would be left", async () => {
    const s = await setup();
    await s.redraw([slide("sl_cover", "cover", []), slide("sl_total", "summary", [s.total.id]), slide("sl_about", "about", [])]);
    expect(await slidesTo(s, s.partial.email)).toEqual([]);
    expect(await slidesTo(s, s.full.email)).toEqual(["sl_cover", "sl_total", "sl_about"]);
  });

  it("is told before a spoken yes, or refused then", async () => {
    const s = await setup();
    await must(db().from("workspaces").update({ assistants_act_after_yes: true }).eq("id", s.w.id));
    const client = `zc_${randomUUID().replace(/-/g, "").slice(0, 22)}`;
    await must(db().from("oauth_clients").insert({ id: client, name: "Assistant", redirect_uris: ["https://assistant.example.test/cb"] }));
    cleanups.push(async () => { await db().from("access_keys").delete().eq("workspace_id", s.w.id); await db().from("oauth_clients").delete().eq("id", client); });
    await must(db().from("access_keys").update({ kind: "assistant", oauth_client_id: client, scopes: ["decks:read", "decks:send", "addresses:new"] }).eq("created_by", s.me.id));
    const row = (await must(db().from("access_keys").select(KEY_ROW).eq("created_by", s.me.id).single()))!;
    const yes = (await actorOfKey(row as never)) as KeyActor;
    const propose = async () => proposeDeckMail(yes, { deckMail: (await prepareDeckMail(yes, { deck: s.deck, format: "powerpoint", email: outsider() })).id });
    await s.redraw([slide("sl_rev", "summary", [s.rev.id]), slide("sl_total", "summary", [s.total.id])]);
    expect((await propose()).readBack).toContain("1 slide with a Total this address may not see will be left out.");
    await s.redraw([slide("sl_total", "summary", [s.total.id])]);
    await expect(propose()).rejects.toThrow(/no slide that address can be given/);
  });

  it("makes no print page for a mail of another deck", async () => {
    const s = await setup(); const mail = outbox(); const pages: unknown[] = [];
    let mailId = 0, other = 0;
    await printService(async (pass) => {
      await must(db().from("deck_mails").update({ deck_id: other }).eq("id", mailId));
      pages.push(await takeDeckPrintPass(pass, s.deck));
    });
    const m = await prepareDeckMail(s.key, { deck: s.deck, format: "pdf", email: s.full.email });
    other = (await must(db().from("decks").insert({ name: "Other", made: true, owner_id: s.me.id, workspace_id: s.w.id, document: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides: [] } }).select("id").single()))!.id as number;
    mailId = m.id;
    const file: DeckMailFile = async (_read, _today, pdf) => ({ filename: "Quarter.pdf", content: Buffer.from(await pdf!()) });
    await sendDeckMail(s.owner, m.id, {}, file, mail.transport).catch(() => {});
    expect(pages).toEqual([null]);
  });

  it("is judged the same way on a Snapshot Part, by what was counted then", async () => {
    const s = await setup();
    const dash = await createDashboard(s.owner, "Sales");
    await placeWidget(s.owner, dash, { type: "metric", id: s.rev.id });
    await placeWidget(s.owner, dash, { type: "metric", id: s.total.id });
    const snap = await takeSnapshot(s.owner, dash, { kind: "month", start: "2026-11-01" });
    await showSnapshot(s.owner, snap);
    const deck = await makeMadeDeckFromSnapshot(s.owner, snap);
    const parts = async (to?: string) => (await readDeck(s.owner, deck, { forFile: true, mailTo: to })).deck.description.slides.filter((x) => x.type === "snapshot").length;
    expect(await parts()).toBe(2);
    expect(await parts(s.full.email)).toBe(2);
    expect(await parts(s.partial.email)).toBe(1);
    expect(await parts(outsider())).toBe(1);
  });
});
