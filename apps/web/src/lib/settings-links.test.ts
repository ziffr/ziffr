import { describe, expect, it } from "vitest";
import { inSettings, onPage, packsInSidebar, settingsGroups, workspaceLinks, workspaceTree } from "./settings-links";

const hrefs = (role: Parameters<typeof settingsGroups>[0]) => settingsGroups(role).flatMap((g) => g.links.map((l) => l.href));

describe("the sidebar's Workspace tree and Settings list", () => {
  it("gives Guests no Workspace group and no Settings", () => {
    expect(workspaceTree("guest")).toEqual([]);
    expect(settingsGroups("guest")).toEqual([]);
  });
  it("shows Owners and Admins everything, Members only what they can use", () => {
    for (const role of ["owner", "admin"] as const) expect(hrefs(role)).toEqual(expect.arrayContaining(["/settings/usage", "/audit"]));
    // What connects the Workspace to other systems is under Connections (spec 0095); search still finds it, for these roles only.
    const connecting = ["/connectors/coming-in/feeds", "/connectors/going-out/webhooks", "/connectors/going-out/keys"];
    for (const role of ["owner", "admin"] as const) expect(workspaceLinks(role).map((l) => l.href)).toEqual(expect.arrayContaining(connecting));
    for (const role of ["member", "guest"] as const) for (const href of connecting) expect(workspaceLinks(role).map((l) => l.href)).not.toContain(href);
    for (const role of ["owner", "admin", "member"] as const) {
      expect(settingsGroups(role).map((g) => g.label)).toEqual(["Workspace", "Design and content", "Records"]);
      for (const href of ["/settings/keys", "/settings/workspace#retention"]) expect(hrefs(role)).not.toContain(href);
    }
    for (const role of ["owner", "admin"] as const) {
      expect(hrefs(role)).not.toContain("/settings/plan");
      expect(workspaceLinks(role).map((l) => l.href)).toContain("/settings/plan");
    }
    for (const href of ["/settings/usage", "/audit", "/settings/plan"]) expect(hrefs("member")).not.toContain(href);
    expect(hrefs("member")).toEqual(expect.arrayContaining(["/settings/workspace", "/settings/appearance#app-content", "/settings/starter-kits", "/changes"]));
    expect(workspaceTree("member").map((l) => l.label)).toEqual(["Members and Groups", "My content", "Workflows", "Connections", "Settings"]);
  });
  it("lists the Library, next to Packs, for everyone but Guests", () => {
    for (const role of ["owner", "admin", "member"] as const) {
      expect(hrefs(role)).toContain("/settings/library");
      expect(workspaceLinks(role).map((l) => l.href)).toContain("/settings/library");
      expect(settingsGroups(role)[1].links.map((l) => l.href)).toEqual(["/settings/appearance#app-content", "/settings/library", "/settings/tags", "/settings/starter-kits"]);
    }
    expect(workspaceLinks("guest").map((l) => l.href)).not.toContain("/settings/library");
    expect(hrefs("guest")).toEqual([]);
  });
  it("puts Packs in the sidebar for Owners and Admins, and for Members with My Packs; never in the demo", () => {
    const real = { demo: false, packDrafts: false };
    for (const role of ["owner", "admin"] as const) expect(packsInSidebar(role, real)).toBe(true);
    expect(packsInSidebar("member", real)).toBe(false);
    expect(packsInSidebar("member", { demo: false, packDrafts: true })).toBe(true);
    expect(packsInSidebar("guest", { demo: false, packDrafts: true })).toBe(false);
    for (const role of ["owner", "admin", "member", "guest"] as const) expect(packsInSidebar(role, { demo: true, packDrafts: true })).toBe(false);
  });
  it("puts Packs in the Workspace group before Settings, and keeps exactly one way to it for each role, My Packs on or off, and the demo", () => {
    const cases: [string, "owner" | "admin" | "member" | "guest", { demo: boolean; packDrafts: boolean }][] = [
      ["owner", "owner", { demo: false, packDrafts: false }], ["admin", "admin", { demo: false, packDrafts: false }],
      ["member, My Packs on", "member", { demo: false, packDrafts: true }], ["member, My Packs off", "member", { demo: false, packDrafts: false }],
      ["guest", "guest", { demo: false, packDrafts: true }], ["owner in the demo", "owner", { demo: true, packDrafts: false }], ["member in the demo", "member", { demo: true, packDrafts: true }],
    ];
    for (const [name, role, flags] of cases) {
      const inSidebar = packsInSidebar(role, flags);
      const tree = workspaceTree(role, inSidebar).map((l) => l.label);
      const settings = settingsGroups(role, inSidebar).flatMap((g) => g.links.map((l) => l.href));
      expect(tree.includes("Starter Kits"), `${name}: Workspace group`).toBe(inSidebar);
      // Plan and billing is under the person's name, not in the Workspace's trees.
      expect(tree.join(), `${name}: no Plan row`).not.toContain("Plan");
      if (inSidebar) expect(tree.slice(-2), name).toEqual(["Starter Kits", "Settings"]);
      // Nobody loses a way in: the sidebar row or the Settings entry, never both, never neither (Guests have neither).
      expect(settings.includes("/settings/starter-kits"), `${name}: Settings list`).toBe(role !== "guest" && !inSidebar);
    }
  });
  it("leaves Packs out of the Settings list, and the page out of Settings, for whoever has it in the sidebar", () => {
    const moved = settingsGroups("owner", true);
    expect(moved.flatMap((g) => g.links.map((l) => l.href))).not.toContain("/settings/starter-kits");
    expect(inSettings("/settings/starter-kits", moved)).toBe(false);
    expect(inSettings("/settings/starter-kits/drafts", moved)).toBe(false);
    expect(inSettings("/settings/library", moved)).toBe(true);
    expect(inSettings("/settings/starter-kits", settingsGroups("member"))).toBe(true);
    // Search finds it either way.
    expect(workspaceLinks("owner").map((l) => l.href)).toContain("/settings/starter-kits");
  });
  it("lists Tags for everyone but Guests", () => {
    for (const role of ["owner", "admin", "member"] as const) expect(hrefs(role)).toContain("/settings/tags");
    expect(workspaceLinks("guest").map((l) => l.href)).not.toContain("/settings/tags");
  });
  it("offers the Import beside the Export, to the Owner, where it is offered", () => {
    const h = (r: "owner" | "admin", on?: boolean) => settingsGroups(r, false, false, on).flatMap((g) => g.links).map((l) => l.href);
    expect(h("owner", true)).toContain("/welcome/import");
    expect(h("admin", true)).not.toContain("/welcome/import");
    expect(h("owner")).not.toContain("/welcome/import");
  });
  it("offers the Workspace Export to the Owner only", () => {
    expect(hrefs("owner")).toContain("/settings/export");
    for (const role of ["admin", "member", "guest"] as const) expect(hrefs(role)).not.toContain("/settings/export");
    expect(workspaceLinks("owner").map((l) => l.href)).toContain("/settings/export");
    expect(workspaceLinks("admin").map((l) => l.href)).not.toContain("/settings/export");
  });
  it("matches pages ignoring a hash, and finds Settings pages", () => {
    expect(onPage("/settings/workspace", "/settings/workspace#retention")).toBe(true);
    expect(onPage("/audit/x", "/audit")).toBe(true);
    expect(onPage("/auditor", "/audit")).toBe(false);
    expect(inSettings("/settings/appearance", settingsGroups("owner"))).toBe(true);
    expect(inSettings("/settings/profile", settingsGroups("owner"))).toBe(false);
    expect(inSettings("/settings/appearance", settingsGroups("guest"))).toBe(false);
  });
});

describe("the Organisation Requests row", () => {
  const rows = (role: Parameters<typeof settingsGroups>[0], on: boolean) => settingsGroups(role, false, on).flatMap((g) => g.links.map((l) => l.href));
  it("is only for Owners and Admins, and only where the Organisation screens are on", () => {
    for (const role of ["owner", "admin"] as const) { expect(rows(role, true)).toContain("/settings/organisation-requests"); expect(rows(role, false)).not.toContain("/settings/organisation-requests"); }
    for (const role of ["member", "guest"] as const) expect(rows(role, true)).not.toContain("/settings/organisation-requests");
  });
});
