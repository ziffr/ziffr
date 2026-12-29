// A Starter Kit's page where the Marketplace refuses the file (spec 0143; GLOSSARY: Starter Kit): a kit installed here
// keeps its actions, and nothing of the refused file is shown.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const spies = vi.hoisted(() => ({ read: vi.fn(), installed: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: vi.fn(), redirect: vi.fn() }));
vi.mock("@/lib/viewer", () => ({ currentActor: async () => ({ role: "owner", personId: "me", workspaceId: "w" }) }));
vi.mock("@/lib/auth", () => ({ isDemo: async () => false }));
vi.mock("@/lib/data", () => ({ getProfileMap: async () => ({}) }));
vi.mock("@ziffr/core/packs", () => ({ listInstalledPacks: spies.installed }));
vi.mock("@ziffr/core/marketplace", () => ({
  marketplaceConfig: () => ({}), marketplaceOn: async () => true, marketplaceReportLinks: async () => [], marketplaceUpdates: async () => [],
  marketplaceWithdrawals: async () => [{ installId: 1, reason: "Key revoked." }], readMarketplacePack: spies.read,
}));
vi.mock("@ziffr/core/settings-in-effect", () => ({ settingsInEffect: async () => ({}) }));
vi.mock("@ziffr/core/workspace-settings", () => ({ numberStyleOf: async () => "1,234.5" }));
vi.mock("@ziffr/core/practice-fill", () => ({ offersMadeUpNumbers: async () => false }));
vi.mock("@ziffr/core/pack-after-card", () => ({ packCards: async () => [] }));
vi.mock("@ziffr/core/kit-favourites", () => ({ listKitFavourites: async () => [] }));
vi.mock("./listing", () => ({ findListing: async () => ({ id: "someone/forecast", name: "Forecast", version: "2.0.0" }) }));
vi.mock("./kit-page", () => ({ KitPage: () => null }));
vi.mock("./installed", () => ({ InstalledPanel: (p: { pack: { name: string }; withdrawn: string | null }) => <li>actions of {p.pack.name}: {p.withdrawn}</li> }));
vi.mock("@/components/page-trail", () => ({ TrailName: () => null }));
import StarterKitPage from "./kit/[publisher]/[slug]/page";

const page = async () => renderToStaticMarkup(await StarterKitPage({ params: Promise.resolve({ publisher: "someone", slug: "forecast" }) }));

describe("a Starter Kit's page where the Marketplace refuses the file", () => {
  it("keeps the installed kit's actions and withdrawal reason, and shows nothing of the file", async () => {
    spies.installed.mockResolvedValue([{ id: 1, packId: "someone/forecast", name: "Forecast", installedBy: null }]);
    for (const refused of [() => Promise.reject(new Error("Withdrawn words from the file")), async () => ({ ok: false, problems: [{ message: "words from the file" }] })]) {
      spies.read.mockImplementation(refused);
      const html = await page();
      expect(html).toContain("actions of Forecast: Key revoked.");
      expect(html).toContain("cannot be shown right now");
      expect(html).not.toContain("words from the file");
    }
  });

  it("fails as before where the kit is not installed", async () => {
    spies.installed.mockResolvedValue([]);
    spies.read.mockRejectedValue(new Error("refused"));
    await expect(page()).rejects.toThrow("refused");
  });
});
