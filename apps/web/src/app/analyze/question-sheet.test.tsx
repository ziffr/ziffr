// @vitest-environment happy-dom
// The sheet of questions (GLOSSARY: Method; ticket #3175): search and the All / Free filter narrow the list, a question that fits is
// picked with a tap, and the way into the Playground is for Owners and Admins only.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fact, listFor } from "./picker.fixtures";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("server-only", () => ({}));
vi.mock("@/app/paste-actions", () => ({ pasteTemplateFile: vi.fn() }));
vi.mock("@/app/canvas-actions", () => ({ saveToPool: vi.fn(), canvasSet: vi.fn() }));
vi.mock("@/app/picker-actions", () => ({ standingRun: vi.fn(), standingState: vi.fn(), pickerExample: vi.fn() }));
import { QuestionSheet } from "./question-sheet";

let host: HTMLElement; let root: Root;
const picked: string[] = [];
async function mount(writes = false) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<QuestionSheet open onOpenChange={() => {}} list={listFor([fact(1, "Revenue"), fact(2, "Visits")])} failed={false} writes={writes} onPick={(id) => picked.push(id)} />); });
}
afterEach(() => { act(() => root.unmount()); host.remove(); picked.length = 0; });
const rows = () => [...document.body.querySelectorAll("section > ul > li")];
const type = async (v: string) => {
  const input = document.body.querySelector("input[type=search]") as HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, v); input.dispatchEvent(new Event("input", { bubbles: true })); });
};

describe("the question sheet", () => {
  it("is a dialog with a search and the questions in groups", async () => {
    await mount();
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
    expect(rows()).toHaveLength(16);
  });

  it("narrows the list by the words typed and says so when nothing matches", async () => {
    await mount();
    await type("heading");
    expect(rows().length).toBeGreaterThan(0);
    expect(rows().length).toBeLessThan(16);
    await type("zzzz");
    expect(rows()).toHaveLength(0);
    expect(document.body.textContent).toContain("No question has those words.");
  });

  it("picks a question that fits with one tap", async () => {
    await mount();
    const usual = rows().find((r) => r.querySelector("button")?.textContent?.startsWith("What is usual"))!;
    await act(async () => { usual.querySelector("button")!.click(); });
    expect(picked).toEqual(["usual"]);
  });

  it("ends with the way to write one's own method for Owners and Admins only", async () => {
    await mount(true);
    expect(document.body.querySelector('a[href="/settings/library/playground"]')?.textContent).toBe("Write your own method");
    act(() => root.unmount()); host.remove();
    await mount(false);
    expect(document.body.textContent).not.toContain("Write your own method");
  });
});
