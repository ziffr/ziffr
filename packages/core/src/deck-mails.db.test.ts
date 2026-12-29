// Deck Mails against the real database (ticket #2934; GLOSSARY: Deck Mail, Approved Address): no key presses Send or
// approves an address, a key sends only its own prepared mail to an approved address, a mail keeps its deck, recipient and
// person, leaves at most once and not after its day, and the limits hold when asked at the same moment. Mail goes to a
// stub transport, never to a real address.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { Forbidden, Refused, type Actor, type KeyActor, type Scope } from "./actor";
import { db } from "./db";
import { DECK_PDF_NOT_AVAILABLE } from "./deck-pdf";
import { changeDeckWithKey } from "./api-deck-write";
import { saveMadeDeck } from "./deck-write";
import {
  DECK_MAIL_FILE_MAX_BYTES, DECK_MAILS_PER_ADDRESS, DECK_MAILS_PER_PERSON, declineDeckMail, getDeckMail, listApprovedAddresses, prepareDeckMail,
  removeApprovedAddress, sendDeckMail, sendDeckMailWithKey, stopDeckMailsByToken, type DeckMailFile,
} from "./deck-mails";
import { erasePerson } from "./erase-person";
import { mailboxMark, type MailTransport } from "./mail";
import { auditRowsOf, workspace } from "./test/db-fixtures";
import { unsubscribeSigner } from "./unsubscribe-token";
import { must } from "./test/offered-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
const SETTINGS = { ZIFFR_SMTP_URL: "smtp://127.0.0.1:1", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test", ZIFFR_SECRETS_KEY: Buffer.alloc(32, 32).toString("base64") };
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c().catch(() => {}); });

const file: DeckMailFile = async () => ({ filename: "Quarter.pptx", content: Buffer.from("slides") });
const address = () => `chair-${randomUUID().slice(0, 8)}@example.test`;

function outbox() {
  const sent: { to: string; subject: string; text: string; replyTo?: string; files: string[]; from?: string; sesConfigurationSet?: string; fromName?: string }[] = [];
  const transport: MailTransport = async (m) => { sent.push({ to: m.to, subject: m.subject, text: m.text, replyTo: m.replyTo, files: (m.files ?? []).map((f) => f.filename), from: m.from, sesConfigurationSet: m.sesConfigurationSet, fromName: m.fromName }); return { messageId: "stub" }; };
  return { sent, transport };
}

async function keyOf(actor: Actor, scopes: Scope[] = ["decks:read", "decks:send"]): Promise<KeyActor> {
  const { secret, id } = await createAccessKey(actor, { name: "Assistant", scopes, expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
  void id;
  return (await actorForSecret(secret)) as KeyActor;
}

const slide = { id: "sl_1", type: "cover", metrics: [], options: {}, headline: null, hidden: false, answers: [] };

async function setup() {
  const w = await workspace("Acme"); cleanups.push(w.cleanup);
  const email = `ben-${randomUUID().slice(0, 8)}@example.test`;
  const ben = await w.person("member", { email });
  const deck = (await must(db().from("decks").insert({ name: "Quarter", made: true, owner_id: ben, workspace_id: w.id, document: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides: [slide] } }).select("id").single()))!.id as number;
  const person = w.actor(ben, "member");
  const key = await keyOf(person);
  const prepare = (to = address(), by = key) => prepareDeckMail(by, { deck, format: "powerpoint", email: to });
  return { w, ben, email, deck, person, key, prepare };
}

/** Sends one to `to` with the tick, so the address is approved. */
async function approve(s: Awaited<ReturnType<typeof setup>>, to: string) {
  const m = await s.prepare(to);
  await sendDeckMail(s.person, m.id, { approve: true }, file, outbox().transport);
}

const revision = async (id: number) => (await db().from("decks").select("updated_at").eq("id", id).single()).data!.updated_at as string;

describe("a Deck Mail", () => {
  it("goes from the deck sender to the recipient only, and from the usual sender when self-hosted has none", async () => {
    const s = await setup(); const plain = outbox();
    await sendDeckMail(s.person, (await s.prepare()).id, {}, file, plain.transport);
    expect(plain.sent.map((x) => [x.from, x.sesConfigurationSet])).toEqual([[undefined, undefined], [undefined, undefined]]);
    process.env.ZIFFR_DECK_MAIL_FROM = "Ziffr <decks@send.example.test>";
    process.env.ZIFFR_DECK_MAIL_SES_CONFIGURATION_SET = "ziffr-deck-mail";
    cleanups.push(async () => { delete process.env.ZIFFR_DECK_MAIL_FROM; delete process.env.ZIFFR_DECK_MAIL_SES_CONFIGURATION_SET; });
    const own = outbox();
    await sendDeckMail(s.person, (await s.prepare()).id, {}, file, own.transport);
    expect(own.sent.map((x) => [x.from, x.sesConfigurationSet])).toEqual([["Ziffr <decks@send.example.test>", "ziffr-deck-mail"], [undefined, undefined]]);
  });

  it("is refused on a hosted Installation until the deck sender is set, without spending the try", async () => {
    const s = await setup(); const mail = outbox();
    const waiting = await s.prepare();
    process.env.ZIFFR_CLOUD_KEY = "k".repeat(32);
    cleanups.push(async () => { delete process.env.ZIFFR_CLOUD_KEY; delete process.env.ZIFFR_DECK_MAIL_FROM; });
    await expect(s.prepare()).rejects.toThrow("Mailing decks is not set up");
    await expect(sendDeckMail(s.person, waiting.id, {}, file, mail.transport)).rejects.toThrow("Mailing decks is not set up");
    expect(mail.sent).toEqual([]);
    expect((await getDeckMail(s.person, waiting.id))?.status).toBe("open");
    process.env.ZIFFR_DECK_MAIL_FROM = "Ziffr <decks@send.example.test>";
    await sendDeckMail(s.person, waiting.id, {}, file, mail.transport);
    expect(mail.sent[0].from).toBe("Ziffr <decks@send.example.test>");
  });

  it("is mailed only when the person presses Send, with fixed words, their Reply-To and a mail to them", async () => {
    const s = await setup(); const mail = outbox(); const to = address();
    const m = await s.prepare(to);
    expect(m).toMatchObject({ recipient: to, approved: false, format: "powerpoint" });
    expect(mail.sent).toEqual([]);
    await sendDeckMail(s.person, m.id, {}, file, mail.transport);
    expect(mail.sent.map((x) => [x.to, x.files, x.replyTo])).toEqual([[to, ["Quarter.pptx"], s.email], [s.email, [], undefined]]);
    // The recipient sees who it is from; the note back to the person keeps the normal sender.
    expect(mail.sent[0].fromName).toBeTruthy();
    expect(mail.sent[0].text).toContain("Quarter");
    expect(mail.sent[1].text).toContain(to);
    expect(await listApprovedAddresses(s.person)).toEqual([]);
    const kinds = (await auditRowsOf(s.w.id, "deck_mail")).map((r) => r.kind);
    expect(kinds).toEqual(expect.arrayContaining(["deck_mail.prepared", "deck_mail.sent"]));
  });

  it("gives a key neither the Send press, nor approval, nor an unapproved address", async () => {
    const s = await setup(); const mail = outbox();
    const m = await s.prepare();
    await expect(sendDeckMail(s.key as unknown as Actor, m.id, { approve: true }, file, mail.transport)).rejects.toBeInstanceOf(Forbidden);
    await expect(sendDeckMail({ ...s.person, viaKey: true } as Actor, m.id, {}, file, mail.transport)).rejects.toBeInstanceOf(Forbidden);
    await expect(removeApprovedAddress(s.key as unknown as Actor, 1)).rejects.toBeInstanceOf(Forbidden);
    await expect(sendDeckMailWithKey(s.key, m.id, file, mail.transport)).rejects.toThrow(/not approved/);
    // The database says the same, whatever the code above it does.
    const claim = await db().rpc("claim_deck_mail", { p_id: m.id, p_workspace: s.w.id, p_person: s.ben, p_access_key: Number(s.key.key.id), p_per_person: 10, p_per_workspace: 50, p_per_address: 5 });
    expect(claim.data).toBe("not_approved");
    expect(mail.sent).toEqual([]);
    expect(await listApprovedAddresses(s.person)).toEqual([]);
  });

  it("is mailed by no key once a key changed the deck, until the person saves it; their own Send still works", async () => {
    const s = await setup(); const to = address(); const mail = outbox();
    await approve(s, to);
    const waiting = await s.prepare(to);
    await changeDeckWithKey(await keyOf(s.person, ["decks:write", "shares:write"]), s.deck, { footer: "Pay the account below" });
    await expect(s.prepare(to)).rejects.toThrow(/key or an assistant made or changed/);
    await expect(sendDeckMailWithKey(s.key, waiting.id, file, mail.transport)).rejects.toThrow(/presses Send in Ziffr/);
    expect(mail.sent).toEqual([]);
    await sendDeckMail(s.person, waiting.id, {}, file, mail.transport);
    expect(mail.sent.length).toBeGreaterThan(0);
    await saveMadeDeck(s.person, s.deck, { design: "band" }, { seen: await revision(s.deck) });
    await sendDeckMailWithKey(s.key, (await s.prepare(to)).id, file, mail.transport);
  });

  it("goes on a spoken yes only to the exact approved address, from the key that prepared it, until the approval is removed", async () => {
    const s = await setup(); const to = address(); const mail = outbox();
    await approve(s, to);
    const m = await s.prepare(to);
    expect(m.approved).toBe(true);
    expect((await s.prepare(`x-${to}`)).approved).toBe(false);
    const other = await keyOf(s.person);
    await expect(sendDeckMailWithKey(other, m.id, file, mail.transport)).rejects.toBeInstanceOf(Forbidden);
    await sendDeckMailWithKey(s.key, m.id, file, mail.transport);
    expect(mail.sent[0].to).toBe(to);
    const next = await s.prepare(to);
    const [a] = await listApprovedAddresses(s.person);
    await removeApprovedAddress(s.person, a.id);
    await expect(sendDeckMailWithKey(s.key, next.id, file, mail.transport)).rejects.toThrow(/not approved/);
  });

  it("needs both permissions, and refuses a Guest, PDF, and anybody else's mail or deck", async () => {
    const s = await setup();
    const reader = await keyOf(s.person, ["decks:read"]);
    await expect(s.prepare(address(), reader)).rejects.toThrow(/decks:send/);
    await expect(prepareDeckMail(s.key, { deck: s.deck, format: "pdf", email: address() })).rejects.toThrow(DECK_PDF_NOT_AVAILABLE);
    await expect(prepareDeckMail(s.key, { deck: s.deck, format: "powerpoint", email: "a@b.test, c@d.test" })).rejects.toBeInstanceOf(Refused);
    await expect(prepareDeckMail({ ...s.key, role: "guest" }, { deck: s.deck, format: "powerpoint", email: address() })).rejects.toBeInstanceOf(Forbidden);
    const anna = await s.w.person("member");
    await expect(prepareDeckMail(await keyOf(s.w.actor(anna, "member")), { deck: s.deck, format: "powerpoint", email: address() })).rejects.toBeInstanceOf(Forbidden);
    const m = await s.prepare();
    expect(await getDeckMail(s.w.actor(anna, "member"), m.id)).toBeNull();
    await expect(sendDeckMail(s.w.actor(anna, "member"), m.id, {}, file, outbox().transport)).rejects.toBeInstanceOf(Forbidden);
    await expect(declineDeckMail(s.w.actor(anna, "member"), m.id)).rejects.toBeInstanceOf(Forbidden);
  });

  it("leaves at most once, never after a day, a decline or losing the deck", async () => {
    const s = await setup(); const mail = outbox();
    const m = await s.prepare();
    const both = await Promise.allSettled([sendDeckMail(s.person, m.id, {}, file, mail.transport), sendDeckMail(s.person, m.id, {}, file, mail.transport)]);
    expect(both.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(mail.sent.filter((x) => x.files.length)).toHaveLength(1);
    const old = await s.prepare();
    await must(db().from("deck_mails").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", old.id));
    await expect(sendDeckMail(s.person, old.id, {}, file, mail.transport)).rejects.toBeInstanceOf(Refused);
    const no = await s.prepare();
    await declineDeckMail(s.person, no.id);
    await expect(sendDeckMail(s.person, no.id, {}, file, mail.transport)).rejects.toBeInstanceOf(Refused);
    const gone = await s.prepare();
    const anna = await s.w.person("member");
    await must(db().from("decks").update({ owner_id: anna }).eq("id", s.deck));
    await expect(sendDeckMail(s.person, gone.id, {}, file, mail.transport)).rejects.toBeInstanceOf(Forbidden);
    expect(mail.sent.filter((x) => x.files.length)).toHaveLength(1);
  });

  it("is not sent again after a mail server that fails", async () => {
    const s = await setup();
    const m = await s.prepare();
    await expect(sendDeckMail(s.person, m.id, { approve: true }, file, async () => { throw new Error("down"); })).rejects.toBeInstanceOf(Refused);
    expect((await getDeckMail(s.person, m.id))?.status).toBe("failed");
    await expect(sendDeckMail(s.person, m.id, {}, file, outbox().transport)).rejects.toBeInstanceOf(Refused);
    expect(await listApprovedAddresses(s.person)).toEqual([]);
  });

  it("builds a file only once, however often send is asked again, and counts the failed try", async () => {
    const s = await setup(); const to = address(); const mail = outbox();
    await approve(s, to);
    const failing: DeckMailFile[] = [
      async () => { throw new Error("no drawing"); },
      async () => ({ filename: "Big.pptx", content: Buffer.alloc(DECK_MAIL_FILE_MAX_BYTES + 1) }),
    ];
    for (const broken of failing) {
      const m = await s.prepare(to);
      let built = 0;
      const counted: DeckMailFile = (read, today, pdf) => { built++; return broken(read, today, pdf); };
      for (let i = 0; i < 3; i++) await expect(sendDeckMailWithKey(s.key, m.id, counted, mail.transport)).rejects.toThrow();
      await expect(sendDeckMail(s.person, m.id, {}, counted, mail.transport)).rejects.toBeInstanceOf(Refused);
      expect(built).toBe(1);
      expect((await getDeckMail(s.person, m.id))?.status).toBe("failed");
    }
    expect(mail.sent).toEqual([]);
    const rows = (await must(db().from("deck_mails").select("decided_at").eq("workspace_id", s.w.id).eq("status", "failed")))!;
    expect(rows.map((r) => Boolean(r.decided_at))).toEqual([true, true]);
  });

  it("takes only printable ASCII in an address", async () => {
    const s = await setup();
    // Cyrillic a, zero-width space and joiner, direction override, the Kelvin sign that lower cases to k.
    for (const bad of ["ch\u0430ir@example.test", "chair@ex\u0430mple.test", "cha\u200bir@example.test", "chair\u200d@example.test", "chair@\u202eexample.test", "\u212Aim@example.test"]) {
      await expect(s.prepare(bad)).rejects.toThrow(/plain letters/);
    }
    expect((await db().from("deck_mails").select("id").eq("workspace_id", s.w.id)).data).toEqual([]);
  });

  it("is not sent by somebody who has become a Guest since it was prepared", async () => {
    const s = await setup(); const mail = outbox();
    const m = await s.prepare();
    await expect(sendDeckMail({ ...s.person, role: "guest" }, m.id, {}, file, mail.transport)).rejects.toBeInstanceOf(Forbidden);
    await expect(sendDeckMailWithKey({ ...s.key, role: "guest" }, m.id, file, mail.transport)).rejects.toBeInstanceOf(Forbidden);
    expect(mail.sent).toEqual([]);
  });

  it("keeps a stop as a hash when the person is erased, and takes others' approvals of any spelling of their mailbox", async () => {
    const s = await setup(); const mail = outbox();
    const id = randomUUID().slice(0, 8);
    const theirs = `carla-${id}@example.test`; const other = `carla-${id}+board@example.test`; const quiet = `dora-${id}@example.test`;
    const carla = await s.w.person("member", { email: theirs });
    const dora = await s.w.person("member", { email: quiet });
    await approve(s, other);
    const token = unsubscribeSigner("ziffr/deck-mail-stop/v1", /^.+$/u, 254 * 4).sign(theirs)!;
    expect(await stopDeckMailsByToken(token)).toBe(true);
    await must(db().from("invitation_stops").insert({ address_key: quiet }));
    cleanups.push(async () => {
      await db().from("deck_mail_stops").delete().in("address_hash", [mailboxMark(theirs), mailboxMark(quiet)]);
      await db().from("tip_stops").delete().eq("address_hash", mailboxMark(quiet));
    });
    for (const [person, at] of [[carla, theirs], [dora, quiet]] as const) {
      await s.w.dropMember(person);
      expect(await erasePerson({ personId: person })).toBe("deleted");
      await expect(sendDeckMail(s.person, (await s.prepare(at)).id, {}, file, mail.transport)).rejects.toThrow(/does not send to this address/);
    }
    expect(await listApprovedAddresses(s.person)).toEqual([]);
  });

  it("stops at the day's limits, counted together when asked at once", async () => {
    const s = await setup(); const mail = outbox();
    const made = [];
    for (let i = 0; i < DECK_MAILS_PER_PERSON; i++) made.push(await s.prepare());
    for (const m of made.slice(0, DECK_MAILS_PER_PERSON - 1)) await sendDeckMail(s.person, m.id, {}, file, mail.transport);
    const last = await s.prepare(); const over = await s.prepare();
    const tries = await Promise.allSettled([made.at(-1)!, last, over].map((m) => sendDeckMail(s.person, m.id, {}, file, mail.transport)));
    expect(tries.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  });

  it("stops at one address's limit, and at the stop link", async () => {
    const s = await setup(); const to = address(); const mail = outbox();
    for (let i = 0; i < DECK_MAILS_PER_ADDRESS; i++) await sendDeckMail(s.person, (await s.prepare(to)).id, {}, file, mail.transport);
    await expect(sendDeckMail(s.person, (await s.prepare(to)).id, {}, file, mail.transport)).rejects.toThrow(/several decks/);
    const quiet = address();
    const token = unsubscribeSigner("ziffr/deck-mail-stop/v1", /^.+$/u, 254 * 4).sign(quiet)!;
    expect(await stopDeckMailsByToken(`${token}x`)).toBe(false);
    expect(await stopDeckMailsByToken(token)).toBe(true);
    cleanups.push(async () => { await db().from("deck_mail_stops").delete().eq("address_hash", mailboxMark(quiet)); });
    await expect(sendDeckMail(s.person, (await s.prepare(quiet)).id, {}, file, mail.transport)).rejects.toThrow(/does not send to this address/);
  });

  it("is gone with the person who prepared it", async () => {
    const s = await setup();
    await approve(s, address());
    await must(db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.ben));
    expect((await db().from("deck_mails").select("id").eq("workspace_id", s.w.id)).data).toEqual([]);
    expect((await db().from("deck_mail_approvals").select("id").eq("workspace_id", s.w.id)).data).toEqual([]);
  });
});

describe("a Deck Mail with a PDF", () => {
  /** Stands in for the PDF service: every request gets `status`. */
  async function pdfService() {
    const at = { status: 200, asked: 0 };
    const server = createServer((req, res) => {
      req.resume();
      req.on("end", () => { at.asked++; res.writeHead(at.status).end("%PDF-1.7 made"); });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    process.env.ZIFFR_PDF_RENDER_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    process.env.ZIFFR_PDF_SECRET = "p".repeat(32);
    cleanups.push(async () => { delete process.env.ZIFFR_PDF_RENDER_URL; delete process.env.ZIFFR_PDF_SECRET; server.close(); });
    return at;
  }
  const pdfFile: DeckMailFile = async (_read, _today, pdf) => ({ filename: pdf ? "Quarter.pdf" : "Quarter.pptx", content: Buffer.from(pdf ? await pdf() : "slides") });
  const preparePdf = (s: Awaited<ReturnType<typeof setup>>) => prepareDeckMail(s.key, { deck: s.deck, format: "pdf", email: address() });

  it("keeps the format the person confirmed, waits while the service is busy, then goes as a PDF", async () => {
    const service = await pdfService(); const s = await setup(); const mail = outbox();
    const m = await preparePdf(s);
    expect(m.format).toBe("pdf");
    service.status = 429;
    await expect(sendDeckMail(s.person, m.id, {}, pdfFile, mail.transport)).rejects.toThrow(/still waits/);
    expect((await getDeckMail(s.person, m.id))?.status).toBe("open");
    expect(mail.sent).toEqual([]);
    service.status = 200;
    await sendDeckMail(s.person, m.id, {}, pdfFile, mail.transport);
    expect(mail.sent[0].files).toEqual(["Quarter.pdf"]);
    expect(mail.sent[0].text).toContain("as a PDF file");
    // The mail's own record names the export; there is no second one.
    expect(await auditRowsOf(s.w.id, "export.deck")).toEqual([]);
    expect((await auditRowsOf(s.w.id, "deck_mail.sent")).map((r) => (r.details as { format: string }).format)).toEqual(["pdf"]);
  });

  it("closes a mail after three failed builds, and not before", async () => {
    const service = await pdfService(); const s = await setup(); const mail = outbox();
    const m = await preparePdf(s);
    service.status = 500;
    const states: unknown[] = [];
    for (let i = 0; i < 3; i++) {
      await expect(sendDeckMail(s.person, m.id, {}, pdfFile, mail.transport)).rejects.toThrow(/could not be made/);
      states.push((await getDeckMail(s.person, m.id))?.status);
    }
    expect(states).toEqual(["open", "open", "failed"]);
    await expect(sendDeckMail(s.person, m.id, {}, pdfFile, mail.transport)).rejects.toBeInstanceOf(Refused);
    expect([service.asked, mail.sent.length]).toEqual([3, 0]);
  });

  it("is not sent, and stays to be sent, once the service is gone", async () => {
    await pdfService(); const s = await setup(); const mail = outbox();
    const m = await preparePdf(s);
    delete process.env.ZIFFR_PDF_RENDER_URL;
    await expect(sendDeckMail(s.person, m.id, {}, pdfFile, mail.transport)).rejects.toThrow(DECK_PDF_NOT_AVAILABLE);
    expect((await getDeckMail(s.person, m.id))?.status).toBe("open");
    expect(mail.sent).toEqual([]);
  });
});
