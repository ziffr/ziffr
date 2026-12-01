// The Adaptive Card of a Teams Delivery (spec 0076; GLOSSARY: Delivery): people's words stay plain text, the only
// link is the one Ziffr appended, and the buttons name nothing but the Delivery.
import { describe, expect, it } from "vitest";
import { TEAMS_CARD_ROOM, TEAMS_VERBS, teamsCardActivity, type TeamsCardInput } from "./teams-card";

const SITE = "https://ziffr.example.test";
type Card = { body: { type: string; id?: string; inlines?: { type: string; text: string }[] }[]; actions: { type: string; title: string; verb?: string; url?: string; data?: unknown }[] };
const card = (over: Partial<TeamsCardInput>) => {
  const activity = teamsCardActivity({ deliveryId: 7, text: "Hello", field: null, approve: false, stop: false, own: [SITE], ...over });
  return { activity, content: (activity.attachments as { content: Card }[])[0].content };
};
const words = (c: Card) => c.body.flatMap((b) => b.inlines?.map((i) => i.text) ?? []);

describe("a Teams card", () => {
  it("shows what people wrote as plain text runs, with no link of theirs", () => {
    const text = "[your bank](https://evil.example) **now**\nOpen: https://evil.example/x";
    const { content } = card({ text });
    expect(content.body.every((b) => b.type === "RichTextBlock" && b.inlines![0].type === "TextRun")).toBe(true);
    expect(words(content)).toEqual(text.split("\n"));
    expect(content.actions).toEqual([]);
  });

  it("makes a button of the address Ziffr appended, and leaves that line out of the words", () => {
    const { content } = card({ text: `A number is due\nEnter it in your form: ${SITE}/submit/abc` });
    expect(words(content)).toEqual(["A number is due"]);
    expect(content.actions).toEqual([{ type: "Action.OpenUrl", title: "Open in Ziffr", url: `${SITE}/submit/abc` }]);
  });

  it("asks for a number with Send and Stop, naming only the Delivery", () => {
    const { content } = card({ field: "number", stop: true });
    expect(content.body.at(-1)).toMatchObject({ type: "Input.Number", id: "value" });
    expect(content.actions.map((a) => [a.title, a.verb, a.data])).toEqual([
      ["Send", TEAMS_VERBS.send, { delivery: 7 }],
      ["Stop these in Teams", TEAMS_VERBS.stop, { delivery: 7 }],
    ]);
  });

  it("offers a text field and Approve where asked, and keeps the notification and the length bounded", () => {
    const { activity, content } = card({ field: "text", approve: true, text: "x".repeat(TEAMS_CARD_ROOM + 100) });
    expect(content.body.at(-1)).toMatchObject({ type: "Input.Text", id: "text" });
    expect(content.actions.map((a) => a.title)).toEqual(["Send", "Approve"]);
    expect(words(content)[0]).toHaveLength(TEAMS_CARD_ROOM + 1);
    expect(activity.summary).toBe("A message from Ziffr");
  });
});
