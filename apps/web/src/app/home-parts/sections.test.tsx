import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Actor } from "@ziffr/core/actor";
import { KeyNumbersBlock } from "./sections";

vi.mock("server-only", () => ({}));
// Modules behind the section make their database client when loaded; nothing is called.
vi.hoisted(() => { process.env.SUPABASE_URL = "http://127.0.0.1:1"; process.env.SUPABASE_SERVICE_ROLE_KEY = "unused"; });
vi.mock("@ziffr/core/packs", () => ({ mayAddPack: () => true }));
const name = vi.hoisted(() => ({ value: "Sara Jones" }));
vi.mock("@/lib/data", () => ({ getProfiles: async () => [{ id: "p", name: name.value }] }));
vi.mock("@/lib/viewer", () => ({ myWorkspaces: async () => [{ id: "w", name: "Acme" }] }));
vi.mock("@/lib/auth", () => ({ signedIn: async () => ({ verifiedEmail: "sara@example.com" }) }));

const actor = { personId: "p", workspaceId: "w", role: "owner" } as Actor;
const empty = Promise.resolve({ empty: true } as never);
const draw = async (a: Actor = actor) => renderToStaticMarkup(await KeyNumbersBlock({ actor: a, numbers: empty, readOnly: false }));

describe("Home before there is any Metric", () => {
  it("greets by first name, names the Workspace and offers the next step", async () => {
    const html = await draw();
    expect(html).toContain("Hello Sara");
    expect(html).toContain("keep an eye on?");
    expect(html).toContain('href="/metrics/new"');
    expect(html).toContain("Add your first Metric");
    expect(html).toContain('href="/metrics/new?name=New%20customers"');
    expect(html).toContain("Take a ready-made set");
    expect(html).toContain(">Example</span>");
  });

  it("does without a name it cannot use", async () => {
    name.value = "sara";
    expect(await draw()).toContain(">Hello</h2>");
    name.value = "Sara Jones";
  });

  it("offers a Guest nothing to create", async () => {
    const html = await draw({ ...actor, role: "guest" });
    expect(html).toContain("No Metric is shared with you yet.");
    expect(html).not.toContain("/metrics/new");
    expect(html).not.toContain("ready-made");
  });
});
