// Workspace settings > Ask Ziffr (spec 0119, ticket 10): the states the section can be in, and what it never shows.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/ask-ziffr-actions", () => ({ removeAskKey: vi.fn(), replaceAskKey: vi.fn(), saveAskKey: vi.fn(), setAskEnabled: vi.fn(), setAskChatWrites: vi.fn(), setAskLimits: vi.fn(), setAskMemoryChoice: vi.fn(), setAskQualityChoice: vi.fn(), testAskKey: vi.fn(), copyOrganisationAskKey: vi.fn() }));
import { AskZiffrSection, keyHint, privacyNotice, type AskZiffrView } from "./ask-ziffr";

const html = (view: AskZiffrView) => renderToStaticMarkup(<AskZiffrSection view={view} />);
const key = (over: Partial<Extract<AskZiffrView, { kind: "key" }>> = {}): AskZiffrView => ({ kind: "key", providerName: "Anthropic", organisationKey: null, copiedFromOrganisation: false, organisationKeyNewer: false, lastFour: "1234", setAt: "2026-12-10T10:00:00Z", numberStyle: "1,234.5", enabled: true, memory: "24h", quality: "fast", memoryAcknowledged: true, chatWrites: false, chatCaps: { personProposals: 20, workspaceProposals: 200, personWrites: 30, workspaceWrites: 300 }, capPerson: 30, capWorkspace: 300, usage: [], ...over });

describe("AskZiffrSection", () => {
  it("says the plan does not include it and shows no key field", () => {
    const h = html({ kind: "no-plan" });
    expect(h).toContain("Your plan does not include answering with your own key");
    expect(h).toContain("Team, Business");
    expect(h).not.toContain("<input");
  });

  it("without a key shows a password field that is not prefilled, the exact notice and a Save that stays off", () => {
    const h = html({ kind: "no-key", providerName: "Anthropic", organisationKey: null });
    expect(h).toContain('type="password"');
    expect(h).toContain('autoComplete="off"');
    expect(h).not.toMatch(/type="password"[^>]*value="[^"]/);
    expect(h).toContain(privacyNotice("Anthropic").replace(/'/g, "&#x27;").replace(/"/g, "&quot;"));
    expect(privacyNotice("Anthropic")).toContain("the last 10 questions and answers of each person are kept by Ziffr, sealed, for 24 hours");
    expect(privacyNotice("Anthropic", "off")).not.toContain("kept by Ziffr");
    expect(h).toMatch(/<button[^>]*disabled[^>]*>Save key/);
  });

  it("with a key shows only its last four and the date, the switch, Replace and Remove", () => {
    const h = html(key());
    expect(h).toContain("ending …1234, set on 10 Dec 2026");
    expect(h).toContain("Ask Ziffr is on");
    expect(h).toContain("Switch off");
    expect(h).toContain("not a sub-processor of Ziffr");
    expect(h).toContain("Replace key");
    expect(h).toContain("Remove key");
    expect(h).not.toContain('type="password"');
    expect(h).toContain('value="30"');
    expect(h).toContain('value="300"');
  });

  it("when off offers the switch back on, and with no usage says there are no questions yet", () => {
    const h = html(key({ enabled: false }));
    expect(h).toContain("Ask Ziffr is off");
    expect(h).toContain("Switch on");
    expect(h).toContain("No questions yet.");
  });

  it("lists usage by person and day with questions and tokens, and no question text", () => {
    const h = html(key({ usage: [{ day: "2026-12-16", person: "Anna", questions: 1, tokens: 1234, proposals: 2, writes: 3 }, { day: "2026-12-15", person: null, questions: 2, tokens: 10, proposals: 0, writes: 0 }] }));
    expect(h).toContain("16 Dec 2026 · Anna");
    expect(h).toContain("1 question · 1,234 tokens");
    expect(h).toContain("A person who left");
    expect(h).toContain("2 prepared changes, 3 values");
  });

  it("shows Chat writes off to begin with, with the plain words and the daily limits", () => {
    const h = html(key());
    expect(h).toContain("Off: it only answers.");
    expect(h).toContain("Chat writes are off.");
    expect(h).toContain("Switch Chat writes on");
    expect(h).toContain("20 prepared changes and 30 values");
    expect(html(key({ chatWrites: true }))).toContain("Switch Chat writes off");
    expect(html(key({ enabled: false }))).toMatch(/<button[^>]*disabled[^>]*>Switch Chat writes on/);
  });

  it("has a Show button for the key field, with a name, and no counter before anything is typed", () => {
    const h = html({ kind: "no-key", providerName: "Anthropic", organisationKey: null });
    expect(h).toContain('aria-label="Show the key"');
    expect(h).toContain('aria-pressed="false"');
    expect(h).not.toContain("characters</span>");
  });

  it("says why a key looks wrong, with counts only", () => {
    const ok = "sk-ant-" + "a".repeat(100);
    expect(keyHint("")).toBeNull();
    expect(keyHint(ok)).toBeNull();
    expect(keyHint(`  ${ok}\n`)).toBeNull();
    expect(keyHint("abcdefghijklmnopqrstuvwxyz0123456789")).toContain("does not start with sk-ant-");
    expect(keyHint("sk-ant-abc")).toBe("It has 10 characters; a key from Anthropic is about 100 and starts with sk-ant-.");
    expect(keyHint("sk-ant-aaaaaaaa bbbbbbbbbbbbbbbbbbbbbbbbb")).toContain("space or line break");
    expect(keyHint("sk-ant-" + "a".repeat(30) + "!")).toContain("characters a key does not have");
    expect(keyHint("sk-ant-" + "a".repeat(400))).toContain("It has 407 characters");
  });

  it("shows Memory and Model quality, and says Memory is off until it is saved once for an old key", () => {
    const old = html(key({ memoryAcknowledged: false }));
    expect(old).toContain("Memory is <strong>off</strong> for now");
    expect(old).toContain("not Owners or Admins");
    expect(old).toContain("Fast and cheap");
    expect(old).toContain("7 days");
    expect(html(key())).not.toContain("for now");
  });

  it("offers Test key beside a stored key", () => {
    expect(html(key())).toContain("Test key");
  });

  it("offers the Organisation's key by its last four only, with the same notice, and no key text", () => {
    const org = { lastFour: "9876", setAt: "2026-12-12T10:00:00Z" };
    const h = html({ kind: "no-key", providerName: "Anthropic", organisationKey: org });
    expect(h).toContain("Use my Organisation&#x27;s key");
    expect(h).toContain("ending …9876, set on 12 Dec 2026");
    expect(h).toContain(privacyNotice("Anthropic").replace(/'/g, "&#x27;").replace(/"/g, "&quot;"));
    expect(h).toMatch(/<button[^>]*disabled[^>]*>Use my Organisation&#x27;s key/);
    expect(h).toContain("Save key");
  });

  it("says when the Organisation's key is newer, only for a Workspace that copied it", () => {
    const org = { lastFour: "9876", setAt: "2026-12-12T10:00:00Z" };
    const h = html(key({ organisationKey: org, copiedFromOrganisation: true, organisationKeyNewer: true }));
    expect(h).toContain("copied from your Organisation");
    expect(h).toContain("The Organisation&#x27;s key is newer");
    expect(html(key({ organisationKey: org, copiedFromOrganisation: true }))).not.toContain("is newer");
  });
});
