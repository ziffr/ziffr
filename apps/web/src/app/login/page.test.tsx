// The sign-in page (GLOSSARY: Admin Address, Tip): what it says, and that nothing about Tips is noted or said at the Admin Address.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

let atAdmin = false;
const noteTipsDefault = vi.fn(async () => true);

vi.mock("next/navigation", () => ({ redirect: () => {}, useRouter: () => ({}) }));
vi.mock("@/lib/installation", () => ({ atAdminAddress: async () => atAdmin }));
vi.mock("@/lib/auth", () => ({ demoOnly: () => false, isDemo: async () => false, sessionUser: async () => null }));
vi.mock("@/lib/sign-in", () => ({ enabledProviders: () => [], PROVIDER_LABEL: {} }));
vi.mock("@/app/auth-actions", () => ({}));
vi.mock("@/lib/turnstile", () => ({ turnstileSiteKey: () => null }));
vi.mock("@/lib/partner-words", () => ({ partnerWords: () => "" }));
vi.mock("@/lib/announcements", () => ({ signInAnnouncements: async () => [] }));
vi.mock("@/app/use-pack/forget", () => ({ ForgetSetUpAnswers: () => null }));
vi.mock("@/components/sign-in-panel", () => ({ SignInSplit: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@ziffr/core/what-works-here", () => ({ whatThisZiffrOffers: async () => ({ trial: true, demo: true }) }));
vi.mock("@ziffr/core/trials", () => ({ trialsOpen: async () => true }));
vi.mock("@ziffr/core/auth-email", () => ({ authHookSecrets: () => [] }));
vi.mock("@ziffr/core/organisations", () => ({ installationIsHosted: async () => true }));
vi.mock("@ziffr/core/settings-in-effect", () => ({ settingsInEffect: async () => ({}) }));
vi.mock("@ziffr/core/installation-announcements", () => ({ publicAnnouncements: async () => [] }));
vi.mock("@ziffr/core/tips-default-since", () => ({ noteTipsDefault }));

const render = async (query: { failed?: string } = {}) => renderToStaticMarkup(await (await import("./page")).default({ searchParams: Promise.resolve(query) }));

beforeEach(() => { atAdmin = false; noteTipsDefault.mockClear(); });

describe("the sign-in page", () => {
  it("asks for the address, and says that Tips are sent before anyone submits", async () => {
    const html = await render();
    expect(html).toContain("Email me a link");
    expect(html).toContain("you can stop them at any time");
    expect(html).toContain("Or try the demo first");
  });

  it("after a link that failed, says what to do", async () => {
    const html = await render({ failed: "1" });
    expect(html).toContain("only in the browser that asked for it");
    expect(html).toContain("Ask for a new email here, then open its link in this browser.");
    // No code is offered where the emails carry none.
    expect(html).not.toContain("6-digit");
  });

  it("is for the people who run this Ziffr at the Admin Address: no account, demo or Tips", async () => {
    atAdmin = true;
    const html = await render();
    expect(html).toContain("Admin sign-in");
    expect(html).toContain("For the people who run this Ziffr.");
    expect(html).not.toMatch(/creates your account|try the demo|short tips/i);
    expect(noteTipsDefault).not.toHaveBeenCalled();
  });
});
