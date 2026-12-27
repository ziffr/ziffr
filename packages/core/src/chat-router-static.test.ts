// The order of the ladder is decided in one place (spec 0119): a chat adapter that decides it itself fails here.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ADAPTERS = ["slack-command.ts", "slack-inbound.ts", "slack-capture.ts", "telegram-inbound.ts", "telegram-capture.ts", "teams-replies.ts", "teams-capture.ts", "whatsapp-reply.ts"];
const read = (f: string) => readFileSync(new URL(`./${f}`, import.meta.url), "utf8");

describe("chat adapters leave the order to the router", () => {
  it.each(["telegram-inbound.ts", "teams-replies.ts", "whatsapp-reply.ts"])("%s asks the router for the fixed words", (file) => {
    expect(read(file)).toMatch(/from "\.\/chat-router"/);
  });
  it.each(["slack-capture.ts"])("%s asks the router before capture", (file) => {
    expect(read(file)).toMatch(/answerUnasked/);
  });
  it("the /ziffr command hands the words to the shared path and works out no figure or order itself", () => {
    const text = read("slack-command.ts");
    expect(text).toMatch(/takeUnaskedSlack/);
    expect(text).not.toMatch(/from "\.\/(roundup|schedule|chat-answers|capture)"/);
  });
  it("the shared unasked path asks the router before capture", () => {
    const text = read("capture-chat.ts");
    expect(text.indexOf("answerUnasked(actor, chat, text, (later) => say(actor, later), from.proposal?.(actor))")).toBeGreaterThan(-1);
    expect(text.indexOf("answerUnasked(actor, chat, text, (later) => say(actor, later), from.proposal?.(actor))")).toBeLessThan(text.indexOf("captureValue(actor, { message: text"));
  });
  it("the shared router answers help, greetings and my Metrics without a model, and a model answer of nothing falls back to the fixed words", () => {
    const route = read("chat-route.ts");
    expect(route).toMatch(/command === "help" \|\| routed\.command === "greeting"\) return plain\(helpText/);
    expect(route).toMatch(/command === "my_metrics"\) \{\s+const list = await myMetricsAnswer/);
    expect(read("ask-chat.ts")).toMatch(/isOnlyUnchecked\(result\.text\)/);
  });
  it.each(ADAPTERS)("%s has no word lists or command readers of its own", (file) => {
    const text = read(file);
    expect(text).not.toMatch(/isTeamsGreeting|workspaceCommandOf\(/);
    expect(text).not.toMatch(/["']how["'],\s*["']what["']|QUESTION_WORDS|\bwarum\b/);
  });
});
