// @vitest-environment happy-dom
// Check my setup on a Feed (spec 0130, decision 4; GLOSSARY: Feed Check): the sheet opens with the answer, a pasted Feed Key is checked for
// its shape before anything is sent, the field is emptied as soon as the answer is back (also on a refusal), the key is in no text on
// the page, and a phone gets 44 px taps and a 16 px field.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const check = vi.fn();
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(searchNow) }));
let searchNow = "";
vi.mock("@/app/feed-check-actions", () => ({ checkFeedSetupAction: (...a: unknown[]) => check(...a) }));
const { FeedCheckPanel } = await import("./feed-check-panel");

const KEY = `zk_${"a1b2c3d4e5f6"}_${"X".repeat(43)}`;
const base = { feed: { id: "f", name: "CRM", updateMode: "events" }, keys: [{ name: "Nightly", prefix: "a1b2c3d4e5f6", expiresOn: "2027-01-01", state: "active", lastUsedAt: null, lastStatus: null }], pastedKey: null, lastCall: null, metrics: [{ id: 1, name: "Revenue", slug: "revenue", period: "month", figure: null, state: "not_linked", fix: "Open “Revenue”, then Who submits, and add CRM." }], more: 0, notes: [{ level: "todo", text: "Key last used: never. n8n has not reached Ziffr yet. Check the credential and the Ziffr address." }] };

let host: HTMLElement; let root: Root;
beforeEach(() => { searchNow = ""; check.mockReset(); host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); document.body.innerHTML = ""; });
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const button = (name: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === name) as HTMLButtonElement | undefined;
const field = () => document.body.querySelector("input[type=password]") as HTMLInputElement;
const type = (el: HTMLInputElement, v: string) => act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
async function open() { act(() => root.render(<FeedCheckPanel feedId="f" feedName="CRM" />)); await act(async () => { button("Check my setup")!.click(); }); await flush(); }

describe("FeedCheckPanel", () => {
  it("opens at once for the link of the steps (?check=<this Feed's id>), and only for this Feed", async () => {
    check.mockResolvedValue(base);
    searchNow = "check=other";
    act(() => root.render(<FeedCheckPanel feedId="f" feedName="CRM" />)); await flush();
    expect(check).not.toHaveBeenCalled();
    searchNow = "check=f";
    act(() => root.render(<FeedCheckPanel feedId="f" feedName="CRM" />)); await flush();
    expect(check).toHaveBeenCalledWith("f", undefined);
    expect(document.body.textContent).toContain("Open “Revenue”, then Who submits");
  });

  it("opens with the answer: what to do for each Metric and the never-used note", async () => {
    check.mockResolvedValue(base);
    await open();
    expect(check).toHaveBeenCalledWith("f", undefined);
    expect(document.body.textContent).toContain("Key last used: never. n8n has not reached Ziffr yet.");
    expect(document.body.textContent).toContain("Open “Revenue”, then Who submits, and add CRM.");
  });

  it("refuses a pasted text that is not shaped like a Feed Key before sending it", async () => {
    check.mockResolvedValue(base);
    await open();
    type(field(), "not a key");
    expect(document.body.textContent).toContain("does not look like a Feed Key");
    expect(button("Check this key")!.disabled).toBe(true);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("sends a well-shaped key once, empties the field once the answer is back, and shows no key on the page", async () => {
    check.mockResolvedValueOnce(base).mockResolvedValueOnce({ ...base, pastedKey: { answer: "matches", name: "Nightly", expiresOn: "2027-01-01" } });
    await open();
    type(field(), KEY);
    expect(field().value).toBe(KEY);
    await act(async () => { button("Check this key")!.click(); });
    await flush();
    expect(check).toHaveBeenLastCalledWith("f", KEY);
    expect(field().value).toBe("");
    expect(document.body.textContent).toContain("This is the key “Nightly”, valid until");
    expect(document.body.innerHTML).not.toContain(KEY);
  });

  it("accepts the whole header value, 'Bearer zk_...', as copied from n8n, and sends the key alone (#3576)", async () => {
    check.mockResolvedValueOnce(base).mockResolvedValueOnce(base);
    await open();
    type(field(), `Bearer ${KEY}`);
    await act(async () => { button("Check this key")!.click(); });
    await flush();
    expect(check).toHaveBeenLastCalledWith("f", KEY);
    expect(document.body.textContent).not.toContain("does not look like a Feed Key");
  });
  it("empties the field also when the check is refused, and says why in the server's words", async () => {
    check.mockResolvedValueOnce(base).mockResolvedValueOnce({ error: "That is too many checks for now. Try again in 20 seconds." });
    await open();
    type(field(), KEY);
    await act(async () => { button("Check this key")!.click(); });
    await flush();
    expect(field().value).toBe("");
    expect(document.body.textContent).toContain("too many checks for now");
    expect(document.body.innerHTML).not.toContain(KEY);
  });

  it("is made for a phone: a password field of 16 px, taps of 44 px, autofill off", async () => {
    check.mockResolvedValue(base);
    await open();
    expect(field().className).toContain("text-base");
    expect(field().getAttribute("autocomplete")).toBe("off");
    expect(button("Check this key")!.className).toContain("max-md:h-11");
    expect(button("Check again")!.className).toContain("max-md:h-11");
    expect(button("Check my setup")!.className).toContain("max-md:h-11");
  });
});
