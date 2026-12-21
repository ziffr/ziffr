// The words of the marks on the Metrics list (GLOSSARY: Metric, Due Date, Question, Task).
import { describe, expect, it } from "vitest";
import { asksYouWords, firstName, waitingForWords, yourValueWords } from "./metric-list-words";

const today = "2026-12-21";
const ahead = { date: "2026-12-28", late: false };
const late = { date: "2026-12-18", late: true };

describe("the words of the marks on the Metrics list", () => {
  it("says whose value is due or late", () => {
    expect(yourValueWords(ahead, today)).toBe("Your value is due 28 Dec");
    expect(yourValueWords(late, today)).toBe("Your value is late since 18 Dec");
    expect(yourValueWords({ date: today, late: false }, today)).toBe("Your value is due today");
    expect(waitingForWords({ ...ahead, who: "Anna", more: 0 }, today)).toBe("Waiting for Anna · due 28 Dec");
    expect(waitingForWords({ ...ahead, who: "Anna", more: 2 }, today)).toBe("Waiting for Anna and 2 others · due 28 Dec");
    expect(waitingForWords({ ...late, who: "Anna", more: 1 }, today)).toBe("Waiting for Anna and 1 other · late since 18 Dec");
    expect(waitingForWords({ ...ahead, who: null, more: 0 }, today)).toBe("Waiting for another person · due 28 Dec");
  });

  it("says who asks the person", () => {
    expect(asksYouWords({ who: "Anna", more: 0 })).toBe("Anna asks you");
    expect(asksYouWords({ who: "Anna", more: 2 })).toBe("Anna and 2 others ask you");
    expect(asksYouWords({ who: null, more: 0 })).toBe("Another person asks you");
    expect(firstName("  Anna Berg ")).toBe("Anna");
  });
});
