// @vitest-environment happy-dom
// A Starter Kit's page (spec 0143; GLOSSARY: Starter Kit): what its button asks the server for.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { MarketplaceListing } from "@ziffr/core/marketplace";

const spies = vi.hoisted(() => ({ install: vi.fn(), view: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/settings/starter-kits/kit/ziffr/sales", useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/app/pack-actions", () => ({ installFromTheMarketplace: spies.install, installSolutionFromTheMarketplace: vi.fn(), favouriteStarterKit: vi.fn() }));
vi.mock("./marketplace-pack", () => ({ MarketplacePackView: (props: unknown) => { spies.view(props); return null; } }));
vi.mock("./after-install", () => ({ useAfterInstall: () => vi.fn() }));
vi.mock("./installed", () => ({ InstalledPanel: () => null }));
vi.mock("./marketplace-card", () => ({ ListedPicture: () => null }));
import { KitPage } from "./kit-page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("a Starter Kit's page", () => {
  it("opens the set-up at its first question for a kit that sets something up, installing nothing itself", async () => {
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    const listing = { id: "ziffr/sales", name: "Sales", version: "1.0.0" } as unknown as MarketplaceListing;
    await act(async () => root.render(<KitPage listing={listing} read={{ preview: { items: [{ kind: "dashboard" }] } as never }} installs={[]} viewer="me" numberStyle="1,234.5" practice={false} favourite={null} />));
    await act(async () => spies.view.mock.calls[0]![0].install({ assistantTexts: false }));
    expect(assign).toHaveBeenCalledWith("/use-pack/ziffr~sales~1.0.0?from=preview");
    expect(spies.install).not.toHaveBeenCalled();
    await act(async () => root.unmount());
    assign.mockRestore();
  });
});
