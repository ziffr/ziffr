// The press of a Chat Proposal against the database (spec 0123, ticket 5; GLOSSARY: Chat Proposal): the person it was shown to, the
// conversation and the message it was shown in, once only, and a typed yes in WhatsApp that must quote the proposal.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";
import { createChatProposal, openChatProposal } from "./chat-proposals";
import { TEAMS_CARD_ROOM } from "./teams-card";
import { pressProposal, showChatProposal, typedProposalPress } from "./chat-proposal-press";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const NEW = { app: "whatsapp", conversationId: "4915100", sourceMessageId: "m-src", kind: "record_values", args: { items: [{ metric: "m1", period: "2027-01", value: 42 }] }, before: { shown: "Revenue 2027-01: empty" }, values: 1 } as const;

async function setup(app: "whatsapp" | "slack" = "whatsapp") {
  const w = await workspace("Press"); cleanups.push(w.cleanup);
  const me = await w.person("member");
  const other = await w.person("member");
  const actor = w.actor(me, "member");
  const made = await createChatProposal(actor, { ...NEW, app, conversationId: app === "slack" ? "D1" : "4915100" });
  if (!made.ok) throw new Error(made.words);
  return { w, actor, otherActor: w.actor(other, "member"), id: made.id };
}
const state = async (id: string) => String((await db().from("chat_proposals").select("state").eq("id", id).single()).data?.state);

describe("a typed answer in WhatsApp", () => {
  it("counts only when it quotes the proposal's own message", async () => {
    const { actor, id } = await setup();
    expect(await openChatProposal(actor, id, "wamid.P1")).toBe(true);
    // No quote, another message, and words that are more than a yes: nothing happens, the proposal stays open.
    expect(await typedProposalPress(actor, { text: "yes", quoted: null, conversationId: "4915100", eventId: "wamid.1" })).toBeNull();
    expect(await typedProposalPress(actor, { text: "yes", quoted: "wamid.OTHER", conversationId: "4915100", eventId: "wamid.2" })).toBeNull();
    expect(await typedProposalPress(actor, { text: "yes, but 43", quoted: "wamid.P1", conversationId: "4915100", eventId: "wamid.3" })).toBeNull();
    expect(await typedProposalPress(actor, { text: "yes", quoted: "wamid.P1", conversationId: "4915199", eventId: "wamid.4" })).toBeNull();
    expect(await state(id)).toBe("open");
  });

  it("is ignored from another person, who learns nothing, and leaves the proposal open", async () => {
    const { actor, otherActor, id } = await setup();
    await openChatProposal(actor, id, "wamid.P1");
    expect(await typedProposalPress(otherActor, { text: "yes", quoted: "wamid.P1", conversationId: "4915100", eventId: "wamid.5" })).toBeNull();
    expect(await typedProposalPress(otherActor, { text: "no", quoted: "wamid.P1", conversationId: "4915100", eventId: "wamid.6" })).toBeNull();
    expect(await state(id)).toBe("open");
  });

  it("declines with a typed no, once, and a second no says it is done", async () => {
    const { actor, id } = await setup();
    await openChatProposal(actor, id, "wamid.P1");
    const first = await typedProposalPress(actor, { text: "no", quoted: "wamid.P1", conversationId: "4915100", eventId: "wamid.7" });
    expect(first?.ran).toBe(false);
    expect(first?.sentence).toBe("Okay, I did not record it.");
    expect(await state(id)).toBe("declined");
    // The proposal is not open any more: the same words find nothing and go on through the ordinary ladder.
    expect(await typedProposalPress(actor, { text: "yes", quoted: "wamid.P1", conversationId: "4915100", eventId: "wamid.8" })).toBeNull();
  });

  it("does nothing for a proposal that is past its ten minutes", async () => {
    const { actor, id } = await setup();
    await openChatProposal(actor, id, "wamid.P1");
    await db().from("chat_proposals").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", id);
    expect(await typedProposalPress(actor, { text: "yes", quoted: "wamid.P1", conversationId: "4915100", eventId: "wamid.9" })).toBeNull();
    expect(await state(id)).not.toBe("confirmed");
  });
});

describe("a press of a button", () => {
  const bind = (over: Record<string, string> = {}) => ({ app: "slack" as const, conversationId: "D1", messageId: "1700000000.000100", eventId: `I${Math.random()}`, ...over });

  it("is ignored from another person, in another conversation or on another message", async () => {
    const { actor, otherActor, id } = await setup("slack");
    await openChatProposal(actor, id, "1700000000.000100");
    const no = { id, choice: "no" as const, language: "en" as const };
    expect(await pressProposal([otherActor], no, bind())).toBeNull();
    expect(await pressProposal([actor], no, bind({ conversationId: "D2" }))).toBeNull();
    expect(await pressProposal([actor], no, bind({ messageId: "1700000000.000999" }))).toBeNull();
    expect(await pressProposal([actor], no, bind({ app: "telegram" as never }))).toBeNull();
    expect(await state(id)).toBe("open");
  });

  it("takes the right person's No once; a second press is answered, not run again", async () => {
    const { actor, otherActor, id } = await setup("slack");
    await openChatProposal(actor, id, "1700000000.000100");
    const no = { id, choice: "no" as const, language: "en" as const };
    // The person's own senders, with another Workspace's person first: the claim picks the one the proposal belongs to.
    const answered = await pressProposal([otherActor, actor], no, bind());
    expect(answered?.actor.personId).toBe(actor.personId);
    expect(answered?.sentence).toBe("Okay, I did not record it.");
    const again = await pressProposal([actor], no, bind());
    expect(again?.ran).toBe(false);
    expect(await state(id)).toBe("declined");
  });

  it("a press for an id nobody holds is ignored", async () => {
    const { actor } = await setup("slack");
    expect(await pressProposal([actor], { id: "00000000-0000-4000-8000-000000000000", choice: "yes", language: "en" }, bind())).toBeNull();
  });
});

const shown = (text = "Revenue 2027-01: 42", room = 100, tell: (w: string) => Promise<unknown> = async () => undefined) => ({ text, room, language: "en" as const, tell });

describe("showing a proposal", () => {
  it("opens it when the send gave a message id", async () => {
    const { actor, id } = await setup();
    expect(await showChatProposal(actor, id, shown(), async () => "wamid.S1")).toBe(true);
    expect(await state(id)).toBe("open");
  });

  it("ends it as not shown when the send fails or gives no id", async () => {
    const a = await setup();
    expect(await showChatProposal(a.actor, a.id, shown(), async () => { throw new Error("no"); })).toBe(false);
    expect(await state(a.id)).toBe("not_shown");
    const b = await setup();
    expect(await showChatProposal(b.actor, b.id, shown(), async () => null)).toBe(false);
    expect(await state(b.id)).toBe("not_shown");
  });

  it("does not show a text the chat would change, and says so", async () => {
    const { actor, id } = await setup();
    let sends = 0;
    const told: string[] = [];
    const ok = await showChatProposal(actor, id, { ...shown("Revenue Shop.de", 4000, async (w) => { told.push(w); }), changed: true }, async () => { sends++; return "m1"; });
    expect(ok).toBe(false);
    expect(sends).toBe(0);
    expect(told[0]).toContain("rename");
    expect(await state(id)).toBe("not_shown");
  });

  it("takes the buttons off a message that was sent but whose proposal could not be opened", async () => {
    const { actor, id } = await setup();
    const long = "m".repeat(201);
    const withdrawn: string[] = [];
    expect(await showChatProposal(actor, id, shown(), async () => long, async (m) => { withdrawn.push(m); })).toBe(false);
    expect(withdrawn).toEqual([long]);
    expect(await state(id)).toBe("not_shown");
  });

  // One check for every chat: a summary that does not fit is never cut (a yes to a cut summary would confirm what was not read).
  it.each([["WhatsApp", 4000], ["Telegram", 4096], ["Slack", 3000], ["Teams", TEAMS_CARD_ROOM]])("does not show a summary too long for %s, and says so", async (_app, room) => {
    const { actor, id } = await setup();
    let sends = 0;
    const told: string[] = [];
    const ok = await showChatProposal(actor, id, shown("x".repeat(room + 1), room, async (w) => { told.push(w); }), async () => { sends++; return "m1"; });
    expect(ok).toBe(false);
    expect(sends).toBe(0);
    expect(told).toHaveLength(1);
    expect(told[0]).toContain("fewer values");
    expect(await state(id)).toBe("not_shown");
    // Exactly as long as the room is still shown.
    const b = await setup();
    expect(await showChatProposal(b.actor, b.id, shown("x".repeat(room), room), async () => "m2")).toBe(true);
  });
});
