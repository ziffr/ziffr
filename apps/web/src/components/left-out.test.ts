// The words a deck's owner reads before sharing it (GLOSSARY: Share, Snapshot Part).
import { describe, expect, it, vi } from "vitest";
import { leftOutWords } from "./left-out";

vi.mock("@/app/deck-actions", () => ({ deckShareLeftOut: vi.fn() }));

describe("leftOutWords", () => {
  it("names each Snapshot and whom to ask", () => {
    expect(leftOutWords([{ from: "Sales, Q3 2026", count: 3 }])).toBe("Cannot see 3 Snapshot Parts (Sales, Q3 2026). Ask the dashboard's owner to share it.");
    expect(leftOutWords([{ from: "Sales, Q3 2026", count: 1 }, { from: "Operations, Q3 2026", count: 2 }])).toBe("Cannot see 1 Snapshot Part (Sales, Q3 2026) and 2 (Operations, Q3 2026). Ask each dashboard's owner to share it.");
  });
});
