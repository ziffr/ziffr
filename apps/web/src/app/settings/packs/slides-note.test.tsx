// @vitest-environment happy-dom
// A Pack's note about slides (GLOSSARY: Pack, Deck): only for a Pack whose decks are all drawn, only where the slide
// editor needs a license key and has none.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SlideLicense } from "@/decks/slide-license";
import { SlidesNote } from "./slides-note";

const { useSlideLicense, needsLicenseKey } = vi.hoisted(() => ({ useSlideLicense: vi.fn(), needsLicenseKey: vi.fn() }));
vi.mock("@/decks/slide-license", () => ({ useSlideLicense }));
vi.mock("@/decks/slide-license-rules", () => ({ needsLicenseKey }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const WORDS = "Slides cannot be shown on this Ziffr yet. The rest of this Pack works.";
const none: SlideLicense = { key: null, admin: false };
const deck = [{ kind: "metric" as const }, { kind: "deck" as const }];

let host: HTMLElement; let root: Root;
const show = (items: Parameters<typeof SlidesNote>[0]["items"]) => act(async () => { root.render(<SlidesNote items={items} />); });

describe("SlidesNote", () => {
  beforeEach(() => {
    useSlideLicense.mockReset().mockReturnValue(none);
    needsLicenseKey.mockReset().mockReturnValue(true);
    host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  });
  afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

  it("says so, and offers no way anywhere, for a Pack with a deck where a key is needed and missing", async () => {
    await show(deck);
    expect(host.textContent?.trim()).toBe(WORDS);
    expect(useSlideLicense).toHaveBeenCalledWith(true);
    expect(host.querySelector("a")).toBeNull();
  });

  it("asks nothing for a Pack without a deck", async () => {
    useSlideLicense.mockReturnValue(null);
    await show([{ kind: "metric" }]);
    expect(host.textContent).toBe("");
    expect(useSlideLicense).toHaveBeenCalledWith(false);
  });

  it("says nothing for a Pack with a deck that Ziffr makes", async () => {
    await show([{ kind: "deck" }, { kind: "deck", made: true }]);
    expect(host.textContent).toBe("");
    expect(useSlideLicense).toHaveBeenCalledWith(false);
  });

  it.each([
    ["while the answer is awaited", null, true],
    ["when no answer came", { ...none, failed: true }, true],
    ["with a key", { ...none, key: "tldraw-a.b" }, true],
    ["where no key is needed", none, false],
  ])("says nothing %s", async (_when, answer, needed) => {
    useSlideLicense.mockReturnValue(answer);
    needsLicenseKey.mockReturnValue(needed);
    await show(deck);
    expect(host.textContent).toBe("");
  });
});
