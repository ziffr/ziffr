import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { languageRules, RULES, type ModelClient } from "../src/agent.ts";
import { handleChat, type ChatContext } from "../src/chat.ts";
import { loadConfig } from "../src/config.ts";
import { openDb } from "../src/db.ts";
import { DEFAULT_LANGUAGE_NOTE_FILE, loadLanguageNote, looksNonEnglish } from "../src/language.ts";
import { startSession } from "../src/limits.ts";
import { buildIndex } from "../src/search.ts";

const T = 1_800_000_000_000;
const cfg = loadConfig({ SESSION_SECRET: "s", IP_SALT: "i", ZIFFR_TURNSTILE_SECRET: "t", KILL_FILE: "/nonexistent/KILL", DAILY_CAP_USD: "1", SESSION_TOKEN_CAP: "50000" });
const usage = { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 20_000, cache_creation_input_tokens: 0 };
const msg = (content: unknown[], stop: string): Anthropic.Message => ({ id: "m", type: "message", role: "assistant", model: "m", content, stop_reason: stop, usage } as unknown as Anthropic.Message);
const stay = (flag?: boolean) => ({ type: "tool_use", id: "s", name: "suggest_next_step", input: { kind: "stay_in_touch", ...(flag === undefined ? {} : { visitor_wrote_non_english: flag }) } });
const text = (t: string) => ({ type: "text", text: t });
function setup(replies: Anthropic.Message[]) {
  const calls: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const client: ModelClient = { messages: { create: async (p) => { calls.push(p); return replies.shift()!; } } };
  const db = openDb(":memory:");
  startSession(db, "sess", "h", T);
  db.prepare("UPDATE sessions SET turns = 1 WHERE id = 'sess'").run(); // a later turn, so "stay in touch" is otherwise allowed
  const cx: ChatContext = { cfg, db, index: buildIndex([]), client, digest: "D", hash: "h", env: {}, languageNote: "NOTE-SENTENCE." };
  return { cx, calls, db };
}
const who = { session: "sess", ipGroup: "g", ipHash: "h" };
const ask = (cx: ChatContext, q: string) => handleChat(cx, who, { messages: [{ role: "user", content: "What is Ziffr?" }, { role: "assistant", content: "A record." }, { role: "user", content: q }] }, T);

describe("English only", () => {
  it("the prompt says always English, includes the owner's note, and no longer says the visitor's language", async () => {
    const { cx, calls } = setup([msg([text("ok")], "end_turn")]);
    await ask(cx, "Was kostet Ziffr?");
    const sys = (calls[0].system as Anthropic.TextBlockParam[])[0].text;
    expect(sys).toContain("always answer in English");
    expect(sys).toContain('"NOTE-SENTENCE."');
    expect(RULES).not.toMatch(/visitor's language/);
    expect(languageRules("")).not.toContain("exactly");
  });
  it("the committed note file holds the owner's sentence; comments and an empty file mean no note", () => {
    expect(loadLanguageNote(DEFAULT_LANGUAGE_NOTE_FILE)).toBe("I can only chat in English for now. More languages are coming in the next couple of days.");
    const f = join(mkdtempSync(join(tmpdir(), "ln-")), "n.md"); writeFileSync(f, "// only a comment\n");
    expect(loadLanguageNote(f)).toBe("");
    expect(loadLanguageNote("/nonexistent/x.md")).toBe("");
  });
  it("the tool carries the optional boolean, and the model's flag blocks stay_in_touch in code", async () => {
    const a = setup([msg([text("Glad to help."), stay(true)], "tool_use")]);
    expect((await ask(a.cx, "Gut, wie bleibe ich informiert?")).ctas).toEqual([]);
    const tool = (a.calls[0].tools as Array<{ name: string; input_schema: { properties: Record<string, unknown>; required: string[] } }>).find((t) => t.name === "suggest_next_step")!;
    expect(tool.input_schema.properties.visitor_wrote_non_english).toEqual(expect.objectContaining({ type: "boolean" }));
    expect(tool.input_schema.required).toEqual(["kind"]);
    expect(a.db.prepare("SELECT non_english FROM sessions WHERE id = 'sess'").get()).toEqual({ non_english: 1 });
    const b = setup([msg([text("Glad to help."), stay(false)], "tool_use")]);
    expect((await ask(b.cx, "Nice, how do I follow you?")).ctas.map((c) => c.kind)).toEqual(["stay_in_touch"]);
  });
  it("once a session is non-English, stay_in_touch stays blocked on later turns, even without the flag", async () => {
    const a = setup([msg([text("Hello."), { type: "tool_use", id: "t", name: "suggest_next_step", input: { kind: "trial", visitor_wrote_non_english: true } }], "tool_use"), msg([text("More."), stay()], "tool_use")]);
    expect((await ask(a.cx, "Quiero probarlo")).ctas.map((c) => c.kind)).toEqual(["trial"]);
    expect((await ask(a.cx, "Gracias, ¿cómo sigo?")).ctas).toEqual([]);
  });
  it("the script check blocks it with no flag at all (Japanese), and sees nothing in Latin-1 languages", async () => {
    expect(looksNonEnglish("Ziffrはいくらですか？")).toBe(true);
    expect(looksNonEnglish("Привет, сколько стоит Ziffr?")).toBe(true);
    expect(looksNonEnglish("Was kostet Ziffr? Größe, Übung")).toBe(false);
    expect(looksNonEnglish("What does it cost?")).toBe(false);
    expect(looksNonEnglish("12345 ???")).toBe(false);
    const a = setup([msg([text("Glad."), stay()], "tool_use")]);
    expect((await ask(a.cx, "ありがとう、どうすれば情報を受け取れますか")).ctas).toEqual([]);
  });
});
