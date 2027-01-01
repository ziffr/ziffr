// The card of the Plan and billing page (GLOSSARY: Plan, Billing Owner): its buttons, with and without the framed plans.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BoughtPlan } from "@ziffr/core/plan-status";
import type { UpgradeOffer } from "@ziffr/core/upgrade-offer";

vi.mock("@ziffr/core/workspace-usage", () => ({ dayWords: (d: string) => d }));
import { PlanCard } from "./size-usage";

const card = (framed: boolean, offer: UpgradeOffer | null) => renderToStaticMarkup(<PlanCard usage={null} trial={null} offer={offer} cloud framed={framed} />);

describe("PlanCard", () => {
  it("names the Analyses a plan includes, and that Takeaways and Heads-ups are always free", () => {
    const plan = (name: string): BoughtPlan => ({ name, scheduled: null, paymentProblem: null, pool: null, workspaces: null, people: null, guests: null });
    const html = (p: BoughtPlan | null, offer: UpgradeOffer | null = null) => renderToStaticMarkup(<PlanCard usage={null} plan={p} trial={null} offer={offer} />);
    expect(html(plan("Founder"))).toContain("Not included: analysis questions");
    expect(html(null, { kind: "free" } as UpgradeOffer)).toContain("Not included: analysis questions");
    expect(html(plan("Team"))).toContain("4 everyday questions: heading, Target, usual, moves with");
    expect(html(plan("Business"))).toContain("All 16 questions");
    expect(html(null, { kind: "trial", daysLeft: 5 } as UpgradeOffer)).toContain("All 16 questions");
    expect(html(plan("Team"))).toContain("Takeaways and Heads-ups are always free.");
  });

  it("says Promotions are in Business and the trial, and nothing on a plan name it does not know", () => {
    const plan = (name: string): BoughtPlan => ({ name, scheduled: null, paymentProblem: null, pool: null, workspaces: null, people: null, guests: null });
    const html = (p: BoughtPlan | null, offer: UpgradeOffer | null = null) => renderToStaticMarkup(<PlanCard usage={null} plan={p} trial={null} offer={offer} />);
    expect(html(plan("Business"))).toContain("Included: try a change");
    expect(html(null, { kind: "trial", daysLeft: 5 } as UpgradeOffer)).toContain("Included: try a change");
    expect(html(plan("Team"))).toContain("Included in the Business plan");
    expect(html(null, { kind: "free" } as UpgradeOffer)).toContain("Included in the Business plan");
    expect(html(null)).not.toContain("Promotions");
  });

  it("opens the plans on the page when it can, else hands over", () => {
    expect(card(true, null)).toContain('href="/settings/plan?view=plans"');
    expect(card(true, null)).toContain("Change plan");
    expect(card(true, null)).not.toContain('value="size"');
    expect(card(false, null)).toContain('value="size"');
    expect(card(false, null)).not.toContain("view=plans");
    expect(card(true, null)).toContain("Billing and invoices");
  });

  it("offers a trial only Upgrade", () => {
    const html = card(true, { kind: "trial", daysLeft: 5 } as UpgradeOffer);
    expect(html).toContain("Upgrade</a>");
    expect(html).not.toContain("<form");
  });

  it("says a payment did not go through, with one button for the Billing Owner and none for others", () => {
    const plan: BoughtPlan = { name: "Team", scheduled: null, paymentProblem: { endsOn: "2027-01-31" }, pool: null, workspaces: null, people: null, guests: null };
    const html = (cloud: boolean) => renderToStaticMarkup(<PlanCard usage={null} plan={plan} trial={null} offer={null} cloud={cloud} framed />);
    expect(html(true)).toContain("The last payment did not go through. Update your card before 2027-01-31 to keep your plan.");
    expect(html(true).split("Billing and invoices")).toHaveLength(2);
    expect(html(false)).toContain("Ask the Billing Owner to update the card before 2027-01-31");
    expect(html(false)).not.toContain("Billing and invoices");
  });

  it("lets the Billing Owner cancel a bought plan, or keep one whose end is booked", () => {
    const plan: BoughtPlan = { name: "Team", scheduled: null, paymentProblem: null, pool: null, workspaces: null, people: null, guests: null };
    const html = (p: BoughtPlan | null, cloud = true) => renderToStaticMarkup(<PlanCard usage={null} plan={p} trial={null} offer={null} cloud={cloud} framed />);
    expect(html(plan)).toContain('value="cancel"');
    expect(html(plan)).toContain("Cancel plan");
    expect(html({ ...plan, scheduled: { size: "Founder", on: "2027-01-31" } })).toContain("Cancel plan");
    const ending = html({ ...plan, scheduled: { size: null, on: "2027-01-31" } });
    expect(ending).toContain("Keep my plan");
    expect(ending).not.toContain('value="cancel"');
    expect(html(null)).not.toContain("Cancel plan");
    expect(html(plan, false)).not.toContain("Cancel plan");
  });

  it("says both days in one line when a payment failed and an end is booked", () => {
    const plan: BoughtPlan = { name: "Team", scheduled: { size: null, on: "2027-03-31" }, paymentProblem: { endsOn: "2027-01-31" }, pool: null, workspaces: null, people: null, guests: null };
    const html = (p: BoughtPlan) => renderToStaticMarkup(<PlanCard usage={null} plan={p} trial={null} offer={null} cloud framed />);
    expect(html(plan)).toContain("The plan ends on 2027-01-31 unless the open payment goes through, in which case it runs until 2027-03-31.");
    expect(html(plan)).not.toContain("Ends on");
    // A booked end that comes first keeps its own line.
    expect(html({ ...plan, scheduled: { size: null, on: "2027-01-15" } })).toContain("Ends on 2027-01-15.");
  });

  it("says how often a coming plan is paid", () => {
    const plan: BoughtPlan = { name: "Team", scheduled: null, paymentProblem: null, pool: null, workspaces: null, people: null, guests: null };
    const html = (size: string, interval: "month" | "year") => renderToStaticMarkup(<PlanCard usage={null} plan={{ ...plan, scheduled: { size, on: "2027-01-31", interval } }} trial={null} offer={null} />);
    expect(html("Team", "month")).toContain("Changes to monthly payment on 2027-01-31.");
    expect(html("Team", "year")).toContain("Changes to yearly payment on 2027-01-31.");
    expect(html("Founder", "month")).toContain("Changes to Founder, paid monthly, on 2027-01-31.");
  });

  it("says where a plan bought in another Workspace is managed", () => {
    const plan: BoughtPlan = { name: "Team", scheduled: null, paymentProblem: { endsOn: "2027-01-31" }, pool: null, workspaces: null, people: null, guests: null };
    const html = renderToStaticMarkup(<PlanCard usage={null} plan={plan} trial={null} offer={null} managedIn="Acme" />);
    expect(html).toContain("This plan is managed in Acme.");
    expect(html).toContain("Ask the Billing Owner of Acme to update the card");
    expect(html).not.toContain("<form");
  });
});
