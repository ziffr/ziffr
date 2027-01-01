import { describe, expect, it } from "vitest";
import { waitingNote } from "./waiting-words";

describe("the words for who is not asked yet", () => {
  it("is empty where nobody waits, and says why and what opens it", () => {
    expect(waitingNote([], true)).toBe("");
    expect(waitingNote([{ personId: "1", name: "Ben", state: "waiting" }], true)).toBe("Ben is written down and will be asked once you have sent one value of your own. This keeps trials from being used to send unwanted mail.");
    expect(waitingNote([{ personId: "1", name: "Anna", state: "invited" }, { personId: "2", name: "Cem", state: "invited" }], false)).toBe("Anna and Cem have an invitation and will be asked after accepting it.");
  });

  it("does not claim an invitation whose email could not be sent", () => {
    expect(waitingNote([{ personId: "1", name: "Ben", state: "unsent" }], true)).toBe("The invitation to Ben could not be emailed, so they are not asked yet. An Owner or Admin can send it again under Members and Groups; asking follows once it is accepted.");
  });
});
