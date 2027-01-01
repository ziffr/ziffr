import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Actor } from "@ziffr/core/actor";
import { KeyNumbersBlock } from "./sections";

vi.mock("server-only", () => ({}));
// Modules behind the section make their database client when loaded; nothing is called.
vi.hoisted(() => { process.env.SUPABASE_URL = "http://127.0.0.1:1"; process.env.SUPABASE_SERVICE_ROLE_KEY = "unused"; });
vi.mock("@ziffr/core/packs", () => ({ mayAddPack: () => true }));

const actor = { personId: "p", workspaceId: "w", role: "owner" } as Actor;
const empty = Promise.resolve({ empty: true } as never);

describe("Home before there is any Metric", () => {
  it("says what a Metric is and offers the first one", async () => {
    const html = renderToStaticMarkup(await KeyNumbersBlock({ actor, numbers: empty, readOnly: false }));
    expect(html).toContain("No Metrics yet.");
    expect(html).toContain('href="/metrics/new"');
    expect(html).toContain("Add your first Metric");
  });
});
