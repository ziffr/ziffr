// @vitest-environment happy-dom
// "Whom it is for" on a Pack Draft's Publish step (GLOSSARY: Pack Audience): what is asked and what Save sends.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { Classification } from "./classification";

const save = vi.fn(async (..._: unknown[]) => ({ ok: true as const, data: undefined }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/pack-draft-actions", () => ({ saveDraftClassification: (...a: unknown[]) => save(...a) }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe("Classification", () => {
  it("sends values or Any for each part, with the draft's state seen", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<Classification id="d1" read={{ audience: { functions: ["sales"], segments: ["b2b"] }, missing: ["industries"], updatedAt: "t1" }} />));
    const click = (group: string, label: string) => {
      const set = [...host.querySelectorAll("fieldset")].find((f) => f.querySelector("legend")!.textContent === group)!;
      return act(async () => [...set.querySelectorAll("label span")].find((s) => s.textContent === label)!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    };
    expect([...host.querySelectorAll("legend")].map((l) => l.textContent)).toEqual(["Business Function", "Industry"]);
    await click("Business Function", "Any");
    await click("Industry", "Retail");
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Save")!.click());
    expect(save).toHaveBeenCalledWith("d1", { functions: [], industries: ["retail"], employeeBands: [], segments: ["b2b"], any: ["functions"], seen: "t1" });
    await act(async () => root.unmount());
  });
});
