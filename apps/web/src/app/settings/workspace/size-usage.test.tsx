// The card of the Plan and billing page (GLOSSARY: Plan, Billing Owner): which buttons it keeps with the plans framed.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { UpgradeOffer } from "@ziffr/core/upgrade-offer";

vi.mock("@ziffr/core/workspace-usage", () => ({ dayWords: (d: string) => d }));
import { PlanCard } from "./size-usage";

const card = (framed: boolean, offer: UpgradeOffer | null) => renderToStaticMarkup(<PlanCard usage={null} trial={null} offer={offer} cloud framed={framed} />);

describe("PlanCard", () => {
  it("offers the way to the plans only when they are not on the page", () => {
    expect(card(false, null)).toContain("Change plan");
    expect(card(true, null)).not.toContain("Change plan");
    expect(card(true, null)).toContain("Billing and invoices");
  });

  it("has no handover button on a trial with the plans framed", () => {
    expect(card(true, { kind: "trial", daysLeft: 5 } as UpgradeOffer)).not.toContain("<form");
  });
});
