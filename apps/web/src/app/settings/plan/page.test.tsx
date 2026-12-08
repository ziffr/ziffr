// The Plan and billing page (GLOSSARY: Plan, Billing Owner): the framed plans, and with them the handover token, are
// there only in the plans view and only for who may buy.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const billing = vi.hoisted(() => ({ owner: "me" }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/viewer", () => ({ currentActor: async () => ({ personId: "me", role: "owner", workspaceId: "w" }) }));
vi.mock("@/lib/auth", () => ({ isDemo: async () => false }));
vi.mock("@ziffr/core/workspace-usage", () => ({ sizeAndUsage: async () => null, trialMetricNumbers: vi.fn(), dayWords: (d: string) => d }));
vi.mock("@ziffr/core/billing-owner", () => ({ billingOwnerName: vi.fn(), billingScreen: async () => ({ billingOwner: { id: billing.owner }, pending: null, owners: [] }), workspacesPaidBy: async () => [] }));
vi.mock("@ziffr/core/trial-end", () => ({ trialStatus: async () => null }));
vi.mock("@ziffr/core/cloud-api", () => ({ cloudUrl: () => "https://cloud.example", handoverOffered: () => true }));
vi.mock("@ziffr/core/upgrade-offer", () => ({ upgradeOffer: async () => null }));
vi.mock("../workspace/billing", () => ({ BillingSection: () => null }));
vi.mock("./plan-embed", () => ({ PlanEmbed: () => <div data-frame /> }));
import PlanPage from "./page";

const page = async (view?: string) => renderToStaticMarkup(await PlanPage({ searchParams: Promise.resolve({ view }) }));

describe("Plan and billing page", () => {
  beforeEach(() => { billing.owner = "me"; });

  it("opens on the card, without the frame", async () => {
    const html = await page();
    expect(html).toContain("Current plan");
    expect(html).not.toContain("data-frame");
  });

  it("shows the plans in place of the card, with a way back", async () => {
    const html = await page("plans");
    expect(html).toContain("data-frame");
    expect(html).toContain("Back to your plan");
    expect(html).not.toContain("Current plan");
  });

  it("gives who is not the Billing Owner the card, whatever the address asks", async () => {
    billing.owner = "someone-else";
    const html = await page("plans");
    expect(html).toContain("Current plan");
    expect(html).not.toContain("data-frame");
  });
});
