// The Organisation's Plan page: what each kind of reader gets, and the one "not found" for a refusal.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "@ziffr/core/actor";

const view = vi.hoisted(() => ({ value: null as unknown, error: null as unknown, screens: true }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); }, usePathname: () => "/organisation/plan", useRouter: () => ({ back: () => {}, push: () => {} }) }));
vi.mock("@/lib/viewer", () => ({ currentActor: async () => ({ personId: "me", workspaceId: "w", role: "owner" }) }));
vi.mock("@ziffr/core/organisations", () => ({ organisationOfWorkspaceId: async () => ({ id: "o", name: "Acme" }) }));
vi.mock("@ziffr/core/organisation-gate", () => ({ organisationAdminScreensOn: async () => view.screens }));
vi.mock("@ziffr/core/organisation-plan", () => ({ organisationPlanView: async () => { if (view.error) throw view.error; return view.value; } }));
vi.mock("@ziffr/core/workspace-usage", () => ({ dayWords: (d: string) => d }));
import Page from "./page";

const admin = { organisation: { id: "o", name: "Acme" }, plan: { name: "Team", scheduled: null, paymentProblem: null, pool: null, workspaces: 3, people: 10, guests: null }, allowances: { workspaces: 3, people: 10, guests: null }, pool: { metrics: 100, used: 42 }, billingOwner: { id: "me", name: "Me" }, isAdmin: true, isBillingOwner: true, hosted: true, mayChangePlan: true, mayCancel: true, mayOpenBilling: true };
const html = async () => renderToStaticMarkup(await Page());

describe("Organisation Plan page", () => {
  beforeEach(() => { view.value = admin; view.error = null; view.screens = true; });
  it("shows an Admin the plan, Allowances, pool use and the three buttons, posting to the Organisation's own handover", async () => {
    const h = await html();
    expect(h).toContain("Team");
    expect(h).toContain("Metrics across all Workspaces: 42 of 100");
    expect(h).toContain("Workspaces: 3");
    for (const w of ["Change plan", "Billing and invoices", "Cancel plan"]) expect(h).toContain(w);
    expect(h).toContain('action="/organisation/plan/handover"');
    expect(h).not.toContain("/settings/size/handover");
  });
  it("shows the Billing Owner who is no Admin only the plan and billing", async () => {
    view.value = { ...admin, plan: { ...admin.plan, workspaces: null, people: null }, allowances: null, pool: null, isAdmin: false, mayChangePlan: false, mayCancel: false };
    const h = await html();
    expect(h).toContain("Billing and invoices");
    for (const w of ["Change plan", "Cancel plan", "Allowances", "Metrics across"]) expect(h).not.toContain(w);
  });
  it("is not found for a refusal and where the screens are off", async () => {
    view.error = new Forbidden("x");
    await expect(html()).rejects.toThrow("NOT_FOUND");
    view.error = null; view.screens = false;
    await expect(html()).rejects.toThrow("NOT_FOUND");
  });
});
