// @vitest-environment happy-dom
// The preview beside "Tell people" and "Set-up questions" (spec 0073; GLOSSARY: Pack Draft, Starter Kit): what is typed
// shows at the spot with the field's number, the focused field's spot is lit, and it says only what the screens do.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PackDraftAbout } from "@ziffr/core/pack-draft-steps";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/app/pack-draft-actions", () => ({ saveDraftAbout: vi.fn() }));
vi.mock("@/app/pack-actions", () => ({ themeLogoPreview: vi.fn() }));
vi.mock("@/app/pack-guide-actions", () => ({ describePack: vi.fn(), checkPackDescription: vi.fn() }));
import { DraftAbout } from "./draft-about";
import { SetUpSeen } from "./draft-set-up-seen";
import type { SetUpState } from "./describe-set-up";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const about: PackDraftAbout = {
  id: "d1", updatedAt: "2026-01-01", name: "Weekly sales", summary: "Your week.", author: "Northwind", license: "CC-BY-4.0", tags: "sales", logo: null, themes: [],
  numbers: [{ ref: "sales", name: "Sales", period: "week" }] as PackDraftAbout["numbers"], comesFrom: { sales: { by: "system", system: "Salesforce" } }, feedTemplates: {}, contents: "",
  guide: null, installed: [], setUpLine: null,
};

let box: HTMLDivElement;
let root: Root;
beforeEach(() => { box = document.body.appendChild(document.createElement("div")); root = createRoot(box); });
afterEach(() => { act(() => root.unmount()); box.remove(); });
const preview = () => box.querySelector('[aria-label="What your users see"]')!;

describe("Tell people", () => {
  it("shows the fields at their numbers and lights the focused one", () => {
    act(() => root.render(<DraftAbout about={about} />));
    expect(preview().textContent).toContain("Weekly sales");
    expect(preview().textContent).toContain("Northwind · Community");
    expect(preview().textContent).toContain("Works with: Salesforce");
    expect(preview().textContent).toContain("Licence: CC BY 4.0");
    const author = [...box.querySelectorAll("input")].find((i) => i.value === "Northwind")!;
    act(() => author.focus());
    expect([...preview().querySelectorAll("[data-lit]")].map((e) => e.getAttribute("data-spot"))).toEqual(["3"]);
  });

  it("says when the set-up sentence shows in the place of the one sentence", () => {
    act(() => root.render(<DraftAbout about={{ ...about, setUpLine: "Meetings, prepared." }} />));
    expect(preview().textContent).toContain("Meetings, prepared.");
    expect(preview().textContent).toContain("Your sentence from step 3 shows here instead.");
  });
});

describe("Set-up questions", () => {
  const declarations = {
    name: "Weekly sales", summary: "Your week.",
    metrics: [{ key: "sales", name: "Sales", period: "week" as const, takesValues: true, submitters: ["rep"] }],
    positions: [{ key: "lead", name: "Lead" }, { key: "rep", name: "Rep" }],
    workflows: [{ key: "w", name: "Weekly", approvers: 1, approveBy: ["lead"] }],
  };
  const state: SetUpState = {
    setUp: { happens: ["You are asked", ""], positions: { lead: { question: "Who checks the week?" } }, asks: { sales: { question: "Target?", name: "Target", every: "quarter" } } },
    setUpProblems: [], numbers: [{ ref: "sales", name: "Sales", period: "week" }] as SetUpState["numbers"], positions: declarations.positions, repeats: [], setUps: [],
  };

  it("shows the screens the typed words make", () => {
    const html = renderToStaticMarkup(<SetUpSeen declarations={declarations} state={state} at="positions.lead.question" />);
    for (const words of ["Your week.", "You are asked", "Every week", "Who checks the week?", "Who is Rep?", "Target?", "becomes the target of Sales"]) expect(html).toContain(words);
    expect(html).toContain('data-lit="true"');
  });
});
