// The usual layout's "Pick a question" list (kept from v0.37.0, ticket #3180): it ends with a way to write your own method for those who may.
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("server-only", () => ({}));
vi.mock("@/app/paste-actions", () => ({ pasteTemplateFile: vi.fn() }));
vi.mock("@/app/picker-actions", () => ({ pickerList: async () => ({ canvas: [], groups: [] }), pickerRun: async () => ({ ok: false, message: "" }) }));
vi.mock("@/app/canvas-actions", () => ({ saveToPool: vi.fn() }));
import { MethodPicker } from "./method-picker";

const PLAYGROUND = "/settings/library/playground";

describe("Pick a question", () => {
  it("ends with 'Write your own method' for Owners and Admins, and shows nothing of the kind to others", () => {
    expect(renderToStaticMarkup(<MethodPicker ids={[]} writes onResult={() => {}} />)).toContain(`href="${PLAYGROUND}"`);
    expect(renderToStaticMarkup(<MethodPicker ids={[]} writes onResult={() => {}} />)).toContain("Write your own method");
    const other = renderToStaticMarkup(<MethodPicker ids={[]} onResult={() => {}} />);
    expect(other).not.toContain("Write your own method");
    expect(other).not.toContain("playground");
  });
});
