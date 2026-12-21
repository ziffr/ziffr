// The Plan and billing page (GLOSSARY: Plan, Billing Owner): the framed plans, and with them the handover token, are
// there only in the plans view and only for who may buy.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const bought = vi.hoisted(() => ({ plan: null as unknown }));
const billing = vi.hoisted(() => ({ owner: "me" }));
const atOrg = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@ziffr/core/organisation-plan", () => ({ workspacePlanAtOrganisation: async () => atOrg.value }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), usePathname: () => "/settings/plan", useRouter: () => ({ back: () => {}, push: () => {} }) }));
vi.mock("@/lib/viewer", () => ({ currentActor: async () => ({ personId: "me", role: "owner", workspaceId: "w" }) }));
vi.mock("@/lib/auth", () => ({ isDemo: async () => false }));
vi.mock("@ziffr/core/workspace-usage", () => ({ sizeAndUsage: async () => null, trialMetricNumbers: vi.fn(), dayWords: (d: string) => d }));
vi.mock("@ziffr/core/billing-owner", () => ({ billingOwnerName: vi.fn(), billingScreen: async () => ({ billingOwner: { id: billing.owner }, pending: null, owners: [] }), workspacesPaidBy: async () => [] }));
vi.mock("@ziffr/core/trial-end", () => ({ trialStatus: async () => null }));
vi.mock("@ziffr/core/cloud-api", () => ({ cloudUrl: () => "https://cloud.example", handoverOffered: () => true }));
vi.mock("@ziffr/core/plan-status", () => ({ organisationBoughtPlan: async () => bought.plan, planManagedIn: async () => null }));
vi.mock("@ziffr/core/upgrade-offer", () => ({ upgradeOffer: async () => null }));
vi.mock("../workspace/billing", () => ({ BillingSection: () => null }));
vi.mock("./plan-embed", () => ({ PlanEmbed: () => <div data-frame /> }));
import PlanPage from "./page";

const page = async (view?: string) => renderToStaticMarkup(await PlanPage({ searchParams: Promise.resolve({ view }) }));

describe("Plan and billing page", () => {
  beforeEach(() => { billing.owner = "me"; bought.plan = null; atOrg.value = null; });

  it("names a bought plan, what it holds and what is coming", async () => {
    bought.plan = { name: "Team", scheduled: { size: null, on: "2027-01-31" }, pool: null, workspaces: 3, people: 10, guests: null };
    const html = await page();
    expect(html).toContain("Team");
    expect(html).not.toContain("No plan");
    expect(html).toContain("Ends on 2027-01-31");
    expect(html).toContain("up to 3 Workspaces and 10 people");
  });

  it("with billing at the Organisation only reads: names the Billing Owner, no buttons, a link for an Organisation Admin", async () => {
    atOrg.value = { organisationId: "o", billingOwnerName: "Ada Lovelace", organisationAdmin: true };
    const html = await page();
    expect(html).toContain("Ada Lovelace");
    expect(html).not.toContain("/settings/size/handover");
    expect(html).toContain('href="/organisation/plan"');
    atOrg.value = { organisationId: "o", billingOwnerName: "Ada Lovelace", organisationAdmin: false };
    expect(await page()).not.toContain("/organisation/plan");
  });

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
