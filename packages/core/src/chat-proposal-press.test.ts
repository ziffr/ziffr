// The button data and the typed words of a Chat Proposal's confirmation (spec 0123, ticket 5; GLOSSARY: Chat Proposal): what is read, and
// what is refused. Nothing here needs the database.
import { describe, expect, it } from "vitest";
import { isProposalPress, proposalButtons, readProposalPress, readTypedAnswer, whatsAppAnswerLine } from "./chat-proposal-press";

const ID = "3f2b8f64-5717-4562-b3fc-2c963f66afa6";

describe("the buttons of a proposal", () => {
  it("carry only the id, the choice and a language letter, and fit Telegram's 64 bytes", () => {
    const [yes, no] = proposalButtons(ID, { yes: "Yes, record it", no: "No" }, "en");
    expect(yes.label).toBe("Yes, record it");
    expect(yes.data.length).toBeLessThanOrEqual(64);
    expect(readProposalPress(yes.data)).toEqual({ id: ID, choice: "yes", language: "en" });
    expect(readProposalPress(no.data)).toEqual({ id: ID, choice: "no", language: "en" });
    expect(readProposalPress(proposalButtons(ID, { yes: "Ja", no: "Nein" }, "de")[0].data)?.language).toBe("de");
    expect(isProposalPress(yes.data)).toBe(true);
  });

  it("are read strictly: nothing else is a press", () => {
    const [yes] = proposalButtons(ID, { yes: "y", no: "n" }, "en");
    for (const bad of ["", "p:", `${yes.data}:extra`, `${yes.data} `, yes.data.replace("p:", "k:"), yes.data.replace(/:ye$/, ":ze"), yes.data.slice(0, -4), `x${yes.data}`, "p:" + "A".repeat(23) + ":ye"]) {
      expect(readProposalPress(bad)).toBeNull();
    }
  });
});

describe("a typed answer in WhatsApp", () => {
  it("is exactly yes, y, ja, no or nein", () => {
    expect(readTypedAnswer("yes")).toEqual({ choice: "yes", language: "en" });
    expect(readTypedAnswer(" Yes. ")).toEqual({ choice: "yes", language: "en" });
    expect(readTypedAnswer("JA")).toEqual({ choice: "yes", language: "de" });
    expect(readTypedAnswer("nein")).toEqual({ choice: "no", language: "de" });
    expect(readTypedAnswer("no")).toEqual({ choice: "no", language: "en" });
  });

  it("is nothing else: a yes with more words, a number or another word is no answer", () => {
    for (const bad of ["yes, but 43", "yes please", "43", "ok", "yeah", "", null, undefined, "yes yes", "y!!", "ja bitte"]) expect(readTypedAnswer(bad)).toBeNull();
  });

  it("is asked for in the words under the proposal", () => {
    expect(whatsAppAnswerLine("en")).toContain("Reply YES to this message");
    expect(whatsAppAnswerLine("de")).toContain("JA");
  });
});
