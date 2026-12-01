// @vitest-environment happy-dom
// The offer of a Pack (spec 0072; GLOSSARY: Pack): a link to Packs for those who may add one, nothing for anyone else.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { FromAPack, FromAPackCard, PackOffers } from "./from-a-pack";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement; let root: Root;
async function show(node: React.ReactNode) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(node); });
}
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

const all = <><FromAPack start /><FromAPack /><FromAPackCard /></>;

describe("From a Pack", () => {
  it("leads to Packs, as Start from a Pack on an empty page and From a Pack where something new is made; New metric to its picking page", async () => {
    await show(<PackOffers may>{all}</PackOffers>);
    const links = [...host.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/settings/packs", "/settings/packs", "/metrics/new/from-pack"]);
    expect(links.map((a) => a.textContent!.trim().replace(/Ready-made.*/, ""))).toEqual(["Start from a Pack", "From a Pack", "From a Pack…"]);
  });

  it("is not there for someone who may not add a Pack", async () => {
    await show(<PackOffers may={false}>{all}</PackOffers>);
    expect(host.innerHTML).toBe("");
  });

  it("is not there where nothing says who is looking", async () => {
    await show(all);
    expect(host.innerHTML).toBe("");
  });
});
