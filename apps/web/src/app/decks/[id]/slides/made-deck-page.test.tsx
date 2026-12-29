// @vitest-environment happy-dom
// The deck page of a deck Ziffr makes (GLOSSARY: Deck, Slide; spec 0069): the form shows what will be saved.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DeckDescription } from "@ziffr/pack/deck-description";

const calls = vi.hoisted(() => ({ clear: vi.fn(async () => ({ ok: true })), save: vi.fn<(id: number, change: unknown) => Promise<{ ok: boolean }>>(async () => ({ ok: true })), push: vi.fn(), links: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: calls.push }), usePathname: () => "/decks/5/slides" }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/app/made-deck-actions", () => ({ clearMadeAnswers: calls.clear, saveMadeSlides: calls.save, renameMadeDeck: vi.fn(), footerOfMadeDeck: vi.fn(), themeOfMadeDeck: vi.fn() }));
// The Download button's action runs on the server: a test of this page never asks for a file.
vi.mock("@/app/deck-file-actions", () => ({ readDeckForFile: vi.fn() }));
vi.mock("next/link", () => ({ default: ({ href, children, onClick, ...rest }: { href: string; children: React.ReactNode; onClick?: (e: React.MouseEvent) => void }) => <a href={href} {...rest} onClick={(e) => { onClick?.(e); if (!e.defaultPrevented) calls.push(href); e.preventDefault(); }}>{children}</a> }));
vi.mock("@/components/theme-picker", () => ({ ThemePicker: () => null }));
// The Fonts field has tests of its own (components); its action runs on the server.
vi.mock("@/components/fonts-picker", () => ({ FontsPicker: () => null }));
vi.mock("@/app/theme-actions", () => ({ setDeckFontSet: vi.fn() }));
vi.mock("@/app/template-actions", () => ({ saveSlideLayout: vi.fn(), saveTemplate: vi.fn() }));
vi.mock("@/app/deck-workflow-template-actions", () => ({ saveAsDeckTemplate: vi.fn() }));
// Sharing, View Links and deleting have tests of their own: here only who gets the way to them.
vi.mock("@/components/share-sheet", () => ({ ShareSheet: () => <button type="button">Share</button> }));
vi.mock("@/components/view-links", () => ({ useShowViewLinks: () => calls.links }));
vi.mock("../delete-deck", () => ({ DeleteDeckDialog: ({ deckId, made }: { deckId: number; made?: boolean }) => <p>Deleting {deckId} {String(made)}</p> }));
vi.mock("@/decks/slides/slide-view", () => ({ SlideView: () => null }));

import { MadeDeckPage } from "./made-deck-page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const description = (answer: string, hidden = false): DeckDescription => ({
  format: "ziffr.deck/1", design: "band", emphasis: "strong",
  slides: [{ id: "sl_1", type: "questions", metrics: [], options: {}, headline: null, hidden, answers: [{ question: "What next?", text: answer, writtenOn: answer ? "2026-11-01" : null }] }],
});
let host: HTMLElement; let root: Root;
let sharing: React.ComponentProps<typeof MadeDeckPage>["sharing"] = null;
const page = (d: DeckDescription) => <MadeDeckPage id={5} name="Review" footer={null} themeId={null} themes={[]} description={d} drawing={null} leftOut={0} sharing={sharing} revision="r1" />;
const show = async (d: DeckDescription) => {
  if (!root) { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); }
  await act(async () => { root.render(page(d)); });
};
afterEach(() => { vi.useRealTimers(); act(() => root.unmount()); host.remove(); root = undefined as never; sharing = null; vi.clearAllMocks(); });
const button = (words: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === words)!;
const press = async (el: HTMLElement) => { await act(async () => { el.click(); }); };
/** Types into a field as a person does, so React hears it. */
const type = async (field: HTMLInputElement | HTMLTextAreaElement, words: string) => {
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!;
  await act(async () => { set.call(field, words); field.dispatchEvent(new Event("input", { bubbles: true })); });
};
/** Lets the pause before a save pass, as it does when the person has stopped typing. */
const saved = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(1000); }); };
const clearAnswers = async () => {
  await press(document.querySelector<HTMLElement>('[aria-label="More for this deck"]')!);
  await press([...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((m) => m.textContent === "Clear answers")!);
};
const answer = () => host.querySelector("textarea")!;
const headline = () => host.querySelector<HTMLInputElement>('input[placeholder="Ziffr writes one"]')!;

describe("what the owner and an Editor may do", () => {
  const link = (words: string) => [...host.querySelectorAll("a")].find((a) => a.textContent === words);

  it("offers the owner Share, View links, the Export menu and Delete in the more menu", async () => {
    sharing = { ownerId: "me", people: [], shares: [], groups: [], canInvite: false, reveals: {} };
    await show(description(""));
    expect(button("Share")).toBeDefined();
    await press(button("View links"));
    expect(calls.links).toHaveBeenCalledWith("deck", 5);
    await press(button("Export"));
    expect(link("Print or PDF") ?? [...document.querySelectorAll('[role="menuitem"]')].find((m) => m.textContent === "Print or PDF")).toBeDefined();
    expect(document.body.textContent).toContain("Download");
    await press(document.querySelector<HTMLElement>('[aria-label="More for this deck"]')!);
    await press([...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((m) => m.textContent?.startsWith("Delete deck"))!);
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect(host.textContent).toContain("Deleting 5 true");
  });

  it("offers an Editor the Export menu, and nothing of the owner's", async () => {
    await show(description(""));
    expect(button("Export")).toBeDefined();
    expect([button("Share"), button("View links")]).toEqual([undefined, undefined]);
    await press(document.querySelector<HTMLElement>('[aria-label="More for this deck"]')!);
    expect([...document.querySelectorAll('[role="menuitem"]')].map((m) => m.textContent)).toEqual(["Clear answers"]);
  });
});

describe("Clear answers", () => {
  it("empties the boxes, keeps other changes, and the next save does not write the old answer back", async () => {
    vi.useFakeTimers();
    await show(description("Hire two people"));
    await type(headline(), "My headline");
    await clearAnswers();
    await show(description(""));
    expect(answer().value).toBe("");
    expect(headline().value).toBe("My headline");
    await saved();
    expect(calls.save.mock.calls[0]![1]).toEqual({ slides: [{ id: "sl_1", hidden: false, headline: "My headline", answers: [{ question: "What next?", text: "" }] }] });
  });

  it("leaves the boxes as they are when clearing is refused", async () => {
    calls.clear.mockResolvedValueOnce({ error: "Not allowed" } as never);
    await show(description("Hire two people"));
    await clearAnswers();
    expect(answer().value).toBe("Hire two people");
  });
});

describe("the design and the emphasis", () => {
  const open = async () => { if (!host.querySelector("select")) await press(button("Look") ?? [...document.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Look"))!); };
  const select = (label: string) => [...host.querySelectorAll("label")].find((l) => l.firstElementChild?.textContent === label)!.querySelector("select")!;
  const choose = async (label: string, value: string) => {
    await act(async () => { select(label).value = value; select(label).dispatchEvent(new Event("change", { bubbles: true })); });
  };

  it("saves each at once when it is picked, and nothing else", async () => {
    await show(description(""));
    await open();
    await choose("Emphasis", "quiet");
    await choose("Design", "column-right");
    expect(calls.save.mock.calls.map((c) => c[1])).toEqual([{ emphasis: "quiet", slides: [] }, { design: "column-right", slides: [] }]);
  });

  it("keeps a refused pick in the form, and Try again sends it again", async () => {
    calls.save.mockResolvedValueOnce({ error: "Not allowed" } as never);
    await show(description(""));
    await open();
    await choose("Emphasis", "quiet");
    expect(select("Emphasis").value).toBe("quiet");
    expect(host.textContent).toContain("Not saved");
    await press(button("Try again"));
    expect(calls.save.mock.calls[1]![1]).toEqual({ emphasis: "quiet", slides: [] });
  });
});

describe("a hidden slide", () => {
  it("is labelled by the tick, before it is saved", async () => {
    await show(description("", true));
    expect(host.textContent).toContain("Hidden: not in the presentation");
    await press(host.querySelector<HTMLInputElement>('input[type="checkbox"]')!);
    expect(host.textContent).not.toContain("Hidden: not in the presentation");
    expect(host.textContent).toContain("Saved to show");
  });
});

describe("Present", () => {
  const present = () => [...host.querySelectorAll("a")].find((a) => a.getAttribute("href") === "/decks/5/present")!;

  it("goes straight to the presentation when nothing waits to be saved", async () => {
    await show(description("Hire two people"));
    await type(answer(), "Hire two people ");
    await press(present());
    expect(calls.push).toHaveBeenCalledWith("/decks/5/present");
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it("asks before it drops changes that are not saved", async () => {
    await show(description("Hire two people"));
    await type(headline(), "My headline");
    await press(present());
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect(calls.push).not.toHaveBeenCalled();
    await press(button("Cancel"));
    expect(calls.push).not.toHaveBeenCalled();
    expect(headline().value).toBe("My headline");
    await press(present());
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    await press(button("Present without saving"));
    expect(calls.push).toHaveBeenCalledWith("/decks/5/present");
  });
});

describe("saving by itself", () => {
  it("waits until the person stops typing, saves once and says so", async () => {
    vi.useFakeTimers();
    await show(description(""));
    await type(headline(), "My headline");
    expect(host.textContent).toContain("Unsaved changes");
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    await type(headline(), "My headline 2");
    await saved();
    expect(calls.save).toHaveBeenCalledTimes(1);
    expect(calls.save.mock.calls[0]![1]).toMatchObject({ slides: [{ id: "sl_1", headline: "My headline 2" }] });
    expect(host.textContent).toContain("Saved");
  });

  it("saves nothing when nothing changed", async () => {
    vi.useFakeTimers();
    await show(description(""));
    await saved();
    expect(calls.save).not.toHaveBeenCalled();
  });
});

describe("a slide card", () => {
  it("has a headline field and a Show tick, and no Enlarge where nothing is drawn", async () => {
    await show(description(""));
    expect(headline()).not.toBeNull();
    expect(host.querySelector('input[type="checkbox"]')).not.toBeNull();
    expect(button("Enlarge")).toBeUndefined();
  });
});

describe("the stored deck changes under the form", () => {
  it("takes the new stored value for a field not touched, keeps one that was typed, and saves only the typed one", async () => {
    vi.useFakeTimers();
    const two = (hidden: boolean, headlineText: string | null): DeckDescription => ({
      format: "ziffr.deck/1", design: "band", emphasis: "strong",
      slides: [{ id: "sl_1", type: "questions", metrics: [], options: {}, headline: headlineText, hidden, answers: [{ question: "What next?", text: "", writtenOn: null }] }],
    });
    await show(two(false, null));
    await type(headline(), "Mine");
    // Someone else hides the slide and the page is shown again with their change.
    await show(two(true, null));
    expect(host.querySelector<HTMLInputElement>('input[type="checkbox"]')!.getAttribute("aria-checked") ?? host.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toSatisfy((v: unknown) => v === "false" || v === false);
    expect(headline().value).toBe("Mine");
    await saved();
    expect(calls.save.mock.calls[0]![1]).toMatchObject({ slides: [{ id: "sl_1", hidden: true, headline: "Mine" }] });
  });
});

describe("the chart of a chart slide", () => {
  const charted: DeckDescription = { ...description(""), slides: [{ id: "sl_2", type: "chart", metrics: [1], options: {}, headline: null, hidden: false, answers: [] }] };

  it("starts as Automatic and saves only what was chosen", async () => {
    vi.useFakeTimers();
    await show(charted);
    const [form] = [...host.querySelectorAll<HTMLSelectElement>("select")].filter((s) => s.textContent!.startsWith("AutomaticColumns"));
    expect(form!.value).toBe("");
    await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(form), "value")!.set!.call(form, "line");
      form!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await saved();
    expect(calls.save).toHaveBeenCalledWith(5, { slides: [{ id: "sl_2", hidden: false, headline: null, answers: [], form: "line" }] }, "r1");
  });
});

describe("What is behind it on a table slide", () => {
  it("is offered on a table of more Metrics than a chart slide holds, and saved", async () => {
    vi.useFakeTimers();
    await show({ ...description(""), slides: [{ id: "sl_3", type: "table", metrics: [1, 2, 3], options: {}, headline: null, hidden: false, answers: [] }] });
    const notes = [...host.querySelectorAll("label")].find((l) => l.textContent?.startsWith("What is behind it"))!;
    await press(notes);
    await saved();
    expect(calls.save).toHaveBeenCalledWith(5, { slides: [{ id: "sl_3", hidden: false, headline: null, answers: [], notes: true }] }, "r1");
  });
});

describe("switching slides before the save", () => {
  it("saves what was typed on each slide, though another one is shown by then", async () => {
    vi.useFakeTimers();
    const slide = (id: string) => ({ id, type: "chart" as const, metrics: [1], options: {}, headline: null, hidden: false, answers: [] });
    await show({ ...description(""), slides: [slide("sl_a"), slide("sl_b")] });
    await type(headline(), "First");
    await press([...host.querySelectorAll("button")].find((b) => b.textContent!.trim() === "Next")!);
    expect(headline().value).toBe("");
    await type(headline(), "Second");
    await saved();
    expect(calls.save.mock.calls.at(-1)![1]).toEqual({ slides: [{ id: "sl_a", hidden: false, headline: "First", answers: [] }, { id: "sl_b", hidden: false, headline: "Second", answers: [] }] });
    window.history.replaceState(null, "", "/");
  });
});
