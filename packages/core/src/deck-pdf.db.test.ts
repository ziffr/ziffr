// A deck's PDF against the real database (ticket #2732; GLOSSARY: Deck, Print Pass): the deck is read as the person before
// the service is asked, a pass works once, for one deck and under a minute, and what it opens is checked again when the
// page is read. The PDF service is a stand-in that does what the print page does with the pass it is given.
import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { Forbidden, Refused, type KeyActor, type Scope } from "./actor";
import { db } from "./db";
import { DECK_PDF_NOT_AVAILABLE, deckPdf, deckPdfAvailable, takeDeckPrintPass } from "./deck-pdf";
import { auditRowsOf, workspace } from "./test/db-fixtures";
import { must } from "./test/offered-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
const SECRET = "p".repeat(32);
let server: Server;
/** What the stand-in does with a request: its answer's status and body. */
let answer: (body: { deckId: number; pass: string }) => Promise<[number, string]>;
const asked: { auth: string | undefined; body: Record<string, unknown> }[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    let text = "";
    req.on("data", (c) => (text += c));
    req.on("end", () => {
      const body = JSON.parse(text);
      asked.push({ auth: req.headers.authorization, body });
      answer(body).then(([status, out]) => res.writeHead(status).end(out), (err) => res.writeHead(500).end(String(err)));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.ZIFFR_PDF_RENDER_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  process.env.ZIFFR_PDF_SECRET = SECRET;
});
afterAll(() => { delete process.env.ZIFFR_PDF_RENDER_URL; delete process.env.ZIFFR_PDF_SECRET; server.close(); });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { asked.length = 0; for (const c of cleanups.splice(0).reverse()) await c().catch(() => {}); });

const slide = { id: "sl_1", type: "cover", metrics: [], options: {}, headline: null, hidden: false, answers: [] };

async function setup() {
  const w = await workspace("Acme"); cleanups.push(w.cleanup);
  const ben = await w.person("member");
  const other = await w.person("member");
  const deck = (await must(db().from("decks").insert({ name: "Quarter", made: true, owner_id: ben, workspace_id: w.id, document: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides: [slide] } }).select("id").single()))!.id as number;
  return { w, ben, deck, person: w.actor(ben, "member"), stranger: w.actor(other, "member") };
}

const passes = async (workspaceId: string) => (await must(db().from("deck_print_passes").select("token_hash, expires_at, created_at").eq("workspace_id", workspaceId)))!;

/** A stand-in that first does `before`, then opens the page with the pass and answers a PDF if it opens. */
const opens = (before: () => Promise<unknown> = async () => {}) => async ({ deckId, pass }: { deckId: number; pass: string }): Promise<[number, string]> => {
  await before();
  return (await takeDeckPrintPass(pass, deckId)) ? [200, "%PDF-1.7 made"] : [502, ""];
};

describe("a deck's PDF", () => {
  it("is not available where no service is set up, and asks nobody", async () => {
    const s = await setup();
    const url = process.env.ZIFFR_PDF_RENDER_URL;
    delete process.env.ZIFFR_PDF_RENDER_URL;
    try {
      expect(deckPdfAvailable()).toBe(false);
      await expect(deckPdf(s.person, s.deck)).rejects.toThrow(DECK_PDF_NOT_AVAILABLE);
    } finally {
      process.env.ZIFFR_PDF_RENDER_URL = url;
    }
    expect(asked).toEqual([]);
  });

  it("gives the service the deck id and a pass alone, records the export and leaves no pass behind", async () => {
    const s = await setup();
    let seen: unknown;
    answer = async ({ deckId, pass }) => {
      const stored = await passes(s.w.id);
      seen = {
        stored: stored.length, clear: stored.some((p) => p.token_hash === pass),
        underAMinute: stored.every((p) => Date.parse(p.expires_at) - Date.parse(p.created_at) < 60_000),
        otherDeck: await takeDeckPrintPass(pass, deckId + 1),
        first: (await takeDeckPrintPass(pass, deckId))?.read.deck.name,
        again: await takeDeckPrintPass(pass, deckId),
      };
      return [200, "%PDF-1.7 made"];
    };
    const made = await deckPdf(s.person, s.deck);
    expect([Buffer.from(made.bytes).toString(), made.name]).toEqual(["%PDF-1.7 made", "Quarter"]);
    expect(seen).toEqual({ stored: 1, clear: false, underAMinute: true, otherDeck: null, first: "Quarter", again: null });
    expect(asked.map((a) => [a.auth, Object.keys(a.body).sort()])).toEqual([[`Bearer ${SECRET}`, ["deckId", "pass"]]]);
    expect(await passes(s.w.id)).toEqual([]);
    expect((await auditRowsOf(s.w.id, "export.deck")).map((r) => r.details)).toEqual([{ format: "pdf" }]);
  });

  it("is refused for a deck the person may not see, before the service is asked", async () => {
    const s = await setup();
    await expect(deckPdf(s.stranger, s.deck)).rejects.toBeInstanceOf(Forbidden);
    expect(asked).toEqual([]);
    expect(await passes(s.w.id)).toEqual([]);
  });

  it("needs a key that may read decks", async () => {
    const s = await setup();
    const keyOf = async (scopes: Scope[]) => {
      const { secret } = await createAccessKey(s.person, { name: "Assistant", scopes, expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
      return (await actorForSecret(secret)) as KeyActor;
    };
    answer = opens();
    await expect(deckPdf(await keyOf(["metrics:read"]), s.deck)).rejects.toBeInstanceOf(Forbidden);
    expect(asked).toEqual([]);
    await expect(deckPdf(await keyOf(["decks:read"]), s.deck)).resolves.toMatchObject({ name: "Quarter" });
  });

  it.each([
    ["has expired", async (s: Awaited<ReturnType<typeof setup>>) => db().from("deck_print_passes").update({ created_at: new Date(Date.now() - 120_000).toISOString(), expires_at: new Date(Date.now() - 61_000).toISOString() }).eq("workspace_id", s.w.id)],
    ["is of somebody who has since left", async (s: Awaited<ReturnType<typeof setup>>) => db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.ben)],
    ["is of a deck the person has since lost", async (s: Awaited<ReturnType<typeof setup>>) => db().from("decks").update({ owner_id: s.stranger.personId }).eq("id", s.deck)],
    ["is of a Workspace since closed", async (s: Awaited<ReturnType<typeof setup>>) => db().from("workspaces").update({ closed_by_admin_at: new Date().toISOString() }).eq("id", s.w.id)],
  ])("opens nothing with a pass that %s", async (_, change) => {
    const s = await setup();
    answer = opens(async () => must(change(s)));
    await expect(deckPdf(s.person, s.deck)).rejects.toBeInstanceOf(Refused);
    expect((await auditRowsOf(s.w.id, "export.deck"))).toEqual([]);
  });

  it("refuses what is not a PDF and an answer that is too large", async () => {
    const s = await setup();
    answer = async () => [200, "<html>"];
    await expect(deckPdf(s.person, s.deck)).rejects.toThrow("could not be made");
    answer = async () => [200, "%PDF-" + "x".repeat(11 * 1024 * 1024)];
    await expect(deckPdf(s.person, s.deck)).rejects.toThrow("too large");
    answer = async () => [429, ""];
    await expect(deckPdf(s.person, s.deck)).rejects.toThrow("another PDF");
    expect(await passes(s.w.id)).toEqual([]);
  });

  it("makes one at a time for a person and a Workspace, and a few a minute", async () => {
    const s = await setup();
    let release!: () => void, begun!: () => void;
    const started = new Promise<void>((r) => (begun = r));
    const held = new Promise<void>((r) => (release = r));
    answer = async () => { begun(); await held; return [200, "%PDF-1.7 made"]; };
    const first = deckPdf(s.person, s.deck);
    await started;
    await expect(deckPdf(s.person, s.deck)).rejects.toThrow("Slow down");
    const colleague = (await s.w.person("member"));
    await must(db().from("shares").insert({ workspace_id: s.w.id, object_type: "deck", object_id: s.deck, user_id: colleague, role: "viewer" }));
    await expect(deckPdf(s.w.actor(colleague, "member"), s.deck)).rejects.toThrow("Slow down");
    release();
    await first;
    answer = async () => [200, "%PDF-1.7 made"];
    // Refused calls counted for nothing: two more for this person, then the minute is full. The colleague still may.
    await deckPdf(s.person, s.deck);
    await deckPdf(s.person, s.deck);
    await expect(deckPdf(s.person, s.deck)).rejects.toThrow("Slow down");
    await expect(deckPdf(s.w.actor(colleague, "member"), s.deck)).resolves.toMatchObject({ name: "Quarter" });
    expect(asked).toHaveLength(4);
  });

  it("opens nothing for a made-up pass", async () => {
    expect(await takeDeckPrintPass(randomUUID(), 1)).toBeNull();
    expect(await takeDeckPrintPass("a".repeat(43), 1)).toBeNull();
    expect(await takeDeckPrintPass(null, 1)).toBeNull();
  });
});
