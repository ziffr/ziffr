// @vitest-environment happy-dom
// Fill from n8n (GLOSSARY: Feed Key): no existing Feed is picked unasked, and a repeat download makes no second key.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

const download = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock("@/app/feed-template-actions", () => ({ downloadFeedTemplate: download }));
vi.mock("@/lib/action-error", () => ({ unwrap: () => ({ fileName: "f.json", workflow: "{}", startSheet: null, feed: { id: "feed-new", name: "Sheets" }, key: null, metrics: [], next: {}, scheduleNote: null }), shown: () => "" }));
vi.mock("@/lib/save-file", () => ({ save: () => {} }));
vi.mock("@/components/template-next-steps", () => ({ TemplateNextSteps: () => null }));

import { FillFromN8n } from "./fill-from-n8n";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("FillFromN8n", () => {
  it("starts on a new Feed and does not make a second Feed or key on a repeat", async () => {
    const el = document.body.appendChild(document.createElement("div"));
    const root = createRoot(el);
    act(() => root.render(<FillFromN8n metrics={[{ id: 1, name: "Sales" }]} feeds={[{ id: "feed-payroll", name: "Payroll" }]} templates={[{ id: "sheets", label: "Sheets", reads: "", needs: "", rows: false }]} />));
    const press = async (text: string) => act(async () => { [...el.querySelectorAll("button")].find((b) => b.textContent?.includes(text))!.click(); });
    await press("Fill from n8n");
    await press("Download the workflow");
    expect(download).toHaveBeenLastCalledWith(expect.objectContaining({ feedId: null, makeKey: true }));
    await press("Done");
    await press("Fill from n8n");
    await press("Download the workflow");
    expect(download).toHaveBeenLastCalledWith(expect.objectContaining({ feedId: "feed-new", makeKey: false }));
    act(() => root.unmount());
  });
});
