// @vitest-environment happy-dom
// The Workspace list of the switcher (GLOSSARY: Practice Workspace, Organisation, Workspace): Organisation names only for a
// person in more than one Organisation with a real Workspace, the Practice Workspace last without a name, no row for the demo.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/auth-actions", () => ({ signOut: async () => {}, switchWorkspace: async () => {} }));
vi.mock("@/app/showcase/actions", () => ({ switchShowcaseViewer: async () => {} }));
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { WorkspaceChoices, type Account } from "./nav-parts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
if (!window.matchMedia) window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as never;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

let host: HTMLElement; let root: Root;
afterEach(async () => { await act(async () => root.unmount()); host.remove(); document.body.innerHTML = ""; });

async function open(workspaces: Account["workspaces"], extra: Partial<Account> = {}) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  const account: Account = { name: "Ann", workspaces, current: workspaces[0]!.id, ...extra };
  await act(async () => { root.render(<DropdownMenu open><DropdownMenuTrigger>t</DropdownMenuTrigger><DropdownMenuContent><WorkspaceChoices account={account} start={() => {}} /></DropdownMenuContent></DropdownMenu>); });
  return (document.body.textContent ?? "");
}

describe("the Workspace list", () => {
  it("shows no Organisation name for one Organisation, the Practice Workspace last, and no demo row", async () => {
    const text = await open([{ id: "a", name: "Acme" }, { id: "b", name: "Beta" }, { id: "p", name: "Nordwind Demo", practice: true }], { demo: true });
    expect(text).toContain("Workspace");
    expect(text.indexOf("Acme")).toBeLessThan(text.indexOf("Beta"));
    expect(text.indexOf("Beta")).toBeLessThan(text.indexOf("Nordwind Demo"));
    expect(text).not.toContain("Organisation");
    expect(text).not.toContain("The demo");
    expect(text).not.toContain("read-only, shared");
  });
  it("names each Organisation above its Workspaces when there are two, the Practice Workspace after them with no name", async () => {
    const text = await open([
      { id: "a", name: "Acme web", organisation: "Acme Co" }, { id: "b", name: "Beta web", organisation: "Beta Ltd" }, { id: "p", name: "Nordwind Demo", practice: true },
    ], { demo: true });
    expect(text).toContain("Acme Co");
    expect(text).toContain("Beta Ltd");
    expect(text.indexOf("Beta web")).toBeLessThan(text.indexOf("Nordwind Demo"));
    expect(text).not.toContain("The demo");
    expect(document.querySelectorAll('[role="separator"]').length).toBeGreaterThanOrEqual(2);
  });
  it("keeps a real Workspace named Demo, as any other", async () => {
    const text = await open([{ id: "a", name: "Demo" }, { id: "b", name: "Beta" }]);
    expect(text).toContain("Demo");
  });
});
