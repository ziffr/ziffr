// @vitest-environment happy-dom
// The Packs page's views (spec 0072, #1469; GLOSSARY: Pack, Pack Draft): which views each person gets, and that an
// installed Pack and a Pack Draft show one main action with every other action under the row's menu.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PackDraftSummary } from "@ziffr/core/pack-drafts";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/slide-over-host", () => ({ useSlideOver: () => ({ open: vi.fn(), close: vi.fn() }) }));
vi.mock("@/components/preview", () => ({ DashboardTemplatePreview: () => null, Preview: () => null }));
vi.mock("@/components/slide-preview", () => ({ SlidesPreview: () => null }));
vi.mock("@/components/fill-from-zapier", () => ({ FillFromZapier: () => null }));
vi.mock("@/components/fill-from-n8n", () => ({ FillFromN8n: () => null }));
vi.mock("./find", () => ({ FindPacks: () => <p>The Marketplace search</p> }));
vi.mock("./marketplace", () => ({ MarketplaceUpdate: ({ version }: { version: string }) => <button>Version {version} on the Marketplace…</button> }));
vi.mock("./included", () => ({ IncludedPacks: () => <p>Ziffr&rsquo;s own Packs</p>, IncludedUpdate: () => null, place: () => 0 }));
vi.mock("./export", () => ({ ExportPack: () => <button>Export as Pack…</button> }));
const actions = vi.hoisted(() => ({ favouriteStarterKit: vi.fn(), removePackDraft: vi.fn(), checkDraftStatuses: vi.fn(), checkDraftStatus: vi.fn(), readPack: vi.fn(), readSolutionFile: vi.fn(async () => null) }));
vi.mock("@/app/pack-actions", () => ({ favouriteStarterKit: actions.favouriteStarterKit, removePackDraft: actions.removePackDraft, readPack: actions.readPack, readSolutionFile: actions.readSolutionFile, installPack: vi.fn() }));
vi.mock("@/app/pack-draft-actions", () => ({ checkDraftStatuses: actions.checkDraftStatuses, checkDraftStatus: actions.checkDraftStatus }));
vi.mock("@/app/pack-guide-actions", () => ({}));
vi.mock("@/app/pack-setup-actions", () => ({}));
vi.mock("@/app/use-pack/actions", () => ({}));
import { stepPath } from "./draft-steps";
import { ImportFromFile } from "./import-file";
import type { ShownPack } from "./installed";
import { MyPacks } from "./my-packs";
import { PacksScreen } from "./screen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const pack: ShownPack = {
  id: 7, packId: "northwind/club", name: "Sports club", version: "1.5.0", author: "Northwind", license: "MIT", summary: "The club's numbers.",
  about: { author: "community", priced: false, worksWith: [], contains: ["metrics"] }, listing: { homepage: "https://example.org/club" }, logo: null, signed: true, source: "marketplace", reviewed: false, help: "guide", people: null,
  addable: [{ repeat: "team", name: "team" }], installedAt: "2026-11-01T10:00:00.000Z", installedBy: "Ada",
  added: [{ kind: "metric", name: "Members" }, { kind: "metric", name: "Fees" }, { kind: "dashboard", name: "Club board" }],
} as unknown as ShownPack;
const draft: PackDraftSummary = { id: "d1", name: "Bakery", version: "1.0.0", fromGithub: true, updatedAt: "2026-11-01T10:00:00.000Z", published: false, publish: { state: "waiting-for-person", version: "1.0.0" } as PackDraftSummary["publish"] };
const card = { installId: 7, setUp: true, finish: null, dashboard: 3, providers: 2, numbers: null, approver: false, invite: 0, check: false };
const owner = { manages: true, demo: false, guest: false };
const member = { manages: false, demo: false, guest: false };

let host: HTMLElement; let root: Root;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const show = async (props: Partial<Parameters<typeof PacksScreen>[0]> & typeof owner) => {
  await act(async () => root.render(<PacksScreen installed={[pack]} viewer="me" numberStyle="1,234.5" {...props} />));
  await tick();
};
const mine = async (drafts: PackDraftSummary[], publishing = false) => { await act(async () => root.render(<MyPacks drafts={drafts} publishing={publishing} />)); await tick(); };
const draftsLink = () => host.querySelector('a[href="/developer-tools/packs"]')?.textContent;
const tabs = () => [...host.querySelectorAll('[role="tab"]')].map((t) => t.textContent);
const selected = () => host.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
/** What is on the page and not hidden: buttons and links, by their words or their name. */
const offered = (within: Element = host) => [...within.querySelectorAll("button, a[href]")].filter((e) => !e.closest('[hidden], [type="file"]'))
  .map((e) => e.getAttribute("aria-label") ?? e.textContent!.trim());
const control = (name: string) => [...document.querySelectorAll<HTMLElement>("button, a[href]")].find((e) => (e.getAttribute("aria-label") ?? e.textContent!.trim()) === name)!;
const press = async (name: string) => { await act(async () => control(name).click()); await tick(); };

beforeEach(() => {
  vi.clearAllMocks();
  actions.checkDraftStatuses.mockResolvedValue({ ok: true });
  actions.removePackDraft.mockResolvedValue({ ok: true });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; window.history.replaceState(null, "", "/settings/starter-kits"); });

describe("the views each person gets", () => {
  it("opens All for an Owner, with Installed counted and what needs a look said", async () => {
    await show({ ...owner, drafts: [draft], marketplace: { reachable: true, packs: [], full: false, suggested: [] }, updates: [{ installId: 7, version: "1.6.0" }], withdrawn: [{ installId: 7, reason: "Broken." }] });
    expect(tabs()).toEqual(["All", "Installed (1)", "Made by us"]);
    expect(selected()).toBe("All");
    expect(host.textContent).toContain("The Marketplace search");
    expect(host.textContent).toContain("Sports club was withdrawn from the Marketplace: Broken.");
    expect(host.textContent).toContain("Sports club: version 1.6.0 is on the Marketplace.");
    await press("See Installed");
    expect(selected()).toBe("Installed (1)");
    expect(window.location.search).toBe("?view=installed");
    expect(host.textContent).toContain("Withdrawn from the Marketplace:");
    expect(offered()).toContain("Version 1.6.0 on the Marketplace…");
  });

  it("keeps a Member's Favourites of installed kits, saved on the server and taken back when refused", async () => {
    actions.favouriteStarterKit.mockResolvedValueOnce({ ok: true });
    await show({ ...member, favourites: [] });
    expect(tabs()).toEqual(["Favourites", "Installed (1)"]);
    expect(selected()).toBe("Installed (1)");
    await press("Favourite: Sports club");
    expect(actions.favouriteStarterKit).toHaveBeenLastCalledWith("northwind/club", true);
    expect(control("Favourite: Sports club").getAttribute("aria-pressed")).toBe("true");
    actions.favouriteStarterKit.mockResolvedValueOnce({ ok: false, error: "No." });
    await press("Favourite: Sports club");
    expect(control("Favourite: Sports club").getAttribute("aria-pressed")).toBe("true");
  });

  it("leaves My Starter Kits out where it is not switched on", async () => {
    await show(owner);
    expect(tabs()).toEqual(["All", "Installed (1)"]);
  });

  it("gives a Member with Starter Kit Drafts Installed and My Starter Kits, and never All", async () => {
    await show({ ...member, drafts: [], view: "find" });
    expect(tabs()).toEqual(["Installed (1)", "Made by us"]);
    expect(selected()).toBe("Installed (1)");
    expect(host.textContent).not.toContain("The Marketplace search");
  });

  it("opens the view the address names, with the way to the drafts under Developer", async () => {
    await show({ ...owner, drafts: [draft], view: "made" });
    expect(selected()).toBe("Made by us");
    expect(draftsLink()).toBe("My Starter Kits (1)");
  });

  it.each([
    ["a Member without Starter Kit Drafts", member, [pack], "Sports club"],
    ["the demo", { ...member, demo: true }, [pack], "The demo installs no Starter Kits"],
    ["a Guest", { ...member, guest: true }, [], "Guests do not see the Workspace’s Starter Kits."],
  ])("shows %s the installed Starter Kits only", async (_who, who, installed, words) => {
    await show({ ...who, installed });
    expect(tabs()).toEqual([]);
    expect(host.textContent).toContain(words);
    expect(host.textContent).not.toContain("Import from file");
  });
});

describe("an installed Starter Kit's row", () => {
  const row = () => host.querySelector('ul[aria-label="Installed in this Workspace"] > li')!;

  it("shows an Owner one main action and keeps the rest under its menu", async () => {
    await show({ ...owner, view: "installed", after: [card], practice: true, reports: [{ installId: 7, address: "https://marketplace.example/report" }] });
    expect(offered(row())).toEqual(["Open dashboard: Sports club", "More for Sports club"]);
    expect(row().textContent).toContain("2 Metrics, 1 dashboard");
    expect(row().textContent).toContain("Nobody provides 2 of its numbers yet.");
    const more = control("More for Sports club");
    expect(more.getAttribute("aria-expanded")).toBe("false");
    await press("More for Sports club");
    expect(more.getAttribute("aria-expanded")).toBe("true");
    for (const name of ["What it added: Sports club", "Read its guide: Sports club", "Choose who provides them: Sports club", "Choose parts yourself", "Add a team",
      "Fill with made-up numbers", "Its page", "Update Sports club from a file…", "Report this Starter Kit, Sports club, on the Marketplace (opens a new tab)", "Uninstall Sports club…"]) expect(offered(row())).toContain(name);
    await press("What it added: Sports club");
    expect(row().textContent).toContain("Installed 1 Nov 2026 by Ada. License: MIT.");
    expect(row().textContent).toContain("Club board");
    await act(async () => { control("Uninstall Sports club…").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(more);
  });

  it("gives a Member the guide as the main action and nothing that changes the Workspace", async () => {
    await show({ ...member, after: [card] });
    expect(offered(row())).toEqual(["Read its guide: Sports club", "More for Sports club"]);
    await press("More for Sports club");
    expect(offered(row())).toEqual(["Read its guide: Sports club", "More for Sports club", "What it added: Sports club", "Its page"]);
  });

  it("has no menu where What it added is all there is", async () => {
    await show({ ...member, installed: [{ ...pack, help: null, listing: {} } as unknown as ShownPack] });
    expect(offered(row())).toEqual(["What it added: Sports club"]);
  });
});

describe("My Starter Kits", () => {
  it("finishes publishing as the main action and keeps the rest under the menu", async () => {
    await mine([draft], true);
    const row = host.querySelector('section[aria-label="My Starter Kits"] li')!;
    expect(row.textContent).toContain("Waiting for you");
    expect(offered(row)).toEqual(["Finish publishing Bakery", "Test Bakery", "More for Bakery"]);
    expect(control("Finish publishing Bakery").getAttribute("href")).toBe(stepPath("d1", 5));
    await press("More for Bakery");
    expect(offered(row).slice(3)).toEqual(["Download JSON of Bakery", "Upload changed JSON for Bakery", "Check GitHub for changes to Bakery", "Continue Bakery", "Check the status of Bakery", "Delete Bakery"]);
    await press("Delete Bakery");
    expect(actions.removePackDraft).not.toHaveBeenCalled();
    await press("Delete draft");
    expect(actions.removePackDraft).toHaveBeenCalledWith("d1");
    expect(host.textContent).toContain("No Starter Kit Draft yet.");
  });

  it("updates a published draft, and offers Create a Starter Kit and Import together", async () => {
    await mine([{ ...draft, published: true, publish: null, fromGithub: false }]);
    expect(offered()).toEqual(expect.arrayContaining(["Import", "Create a Starter Kit", "Update Bakery", "More for Bakery"]));
    expect(offered()).not.toContain("From a JSON file");
    await press("Import");
    expect(offered()).toEqual(expect.arrayContaining(["From a JSON file", "From GitHub"]));
    await press("From GitHub");
    expect(host.querySelector("#pack-github-address")).not.toBeNull();
    await press("Import");
    expect(host.querySelector("#pack-github-address")).toBeNull();
  });
});

describe("Import from file", () => {
  it("lists what is wrong with a file under the button, and adds nothing", async () => {
    actions.readPack.mockResolvedValue({ ok: false, problems: [{ path: "id", line: 3, message: "is missing" }] });
    await act(async () => root.render(<ImportFromFile viewer="me" numberStyle="1,234.5" />));
    expect(offered()).toContain("Import from file");
    const field = host.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(field, "files", { value: [new File(["{}"], "a.pack.json")] });
    await act(async () => { field.dispatchEvent(new Event("change", { bubbles: true })); });
    await tick();
    expect(host.querySelector('[role="alert"]')!.textContent).toContain("Line 3: id is missing");
  });
});
