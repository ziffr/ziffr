// The history of Promotions (GLOSSARY: Promotion): each part is named with its kind, a hidden one is only counted.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("./actions", () => ({ undoAction: vi.fn() }));
import { History } from "./history";

describe("History", () => {
  it("tells parts of one name apart by kind, and leaves a hidden one unnamed", () => {
    const html = renderToStaticMarkup(<History records={[{
      id: "1", at: "2026-12-24T10:00:00Z", by: null, direction: "in", other: "Test", undoneAt: null, undoable: false,
      parts: [
        { kind: "dashboard", action: "created", name: "Shop" },
        { kind: "deck", action: "created", name: "Shop" },
        { kind: "metric", action: "updated", name: null },
      ],
    }]} />);
    expect(html).toContain("Shop (Dashboard), Shop (Deck), 1 part that is gone or hidden from you");
    expect(html).not.toContain("(Metric)");
  });
});
