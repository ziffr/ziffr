// The card of the Plan and billing page (GLOSSARY: Plan, Billing Owner): its buttons, with and without the framed plans.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { UpgradeOffer } from "@ziffr/core/upgrade-offer";

vi.mock("@ziffr/core/workspace-usage", () => ({ dayWords: (d: string) => d }));
import { PlanCard } from "./size-usage";

const card = (framed: boolean, offer: UpgradeOffer | null) => renderToStaticMarkup(<PlanCard usage={null} trial={null} offer={offer} cloud framed={framed} />);

describe("PlanCard", () => {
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
});
