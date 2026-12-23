// Plans block of the Sales Agent (spec 0099): reads the tiers and FAQ from the website's pricing page, which mirrors the billing
// Catalogue, so the agent quotes the public truth. Pure parsing here; the build step calls syncPlans.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { PlansBlock } from "./digest.ts";

/** The public pricing page: the fixed source of every plans answer. */
export const PRICING_URL = "https://ziffr.net/pricing";

/** Text of an HTML fragment: tags dropped, entities for the few the page uses decoded, spaces collapsed. */
function text(html: string): string {
  return html.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

/** The number of an amount like "9 €" (null if there is none). */
function amount(html: string | undefined): number | null {
  const m = html ? /(\d+(?:[.,]\d+)?)\s*€/.exec(text(html)) : null;
  return m?.[1] ? Number(m[1].replace(",", ".")) : null;
}

/** Parses the pricing page into the plans block; throws when the page no longer has the shape this reads, so the build fails loudly. */
export function parsePricingPage(source: string): PlansBlock {
  const body = source.replace(/^---[\s\S]*?---/, "");
  const tierHtml = body.split(/<div class="tier[ "]/).slice(1).map((t) => t.split(/<\/ul>/)[0] ?? "");
  const plans = tierHtml.map((t) => {
    const name = /<h2>([\s\S]*?)<\/h2>/.exec(t)?.[1];
    const monthly = /<p class="amount monthly">([\s\S]*?)<\/p>/.exec(t)?.[1];
    const yearly = /<p class="amount yearly">([\s\S]*?)<\/p>/.exec(t)?.[1];
    const flat = /<p class="amount">([\s\S]*?)<\/p>/.exec(t)?.[1];
    const limits = [...t.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => text(m[1] ?? "")).filter(Boolean);
    const month = amount(monthly ?? flat);
    const year = amount(yearly ?? flat);
    // A plan sold on request shows "Contact us" instead of amounts: no price to quote.
    const onRequest = text(flat ?? "") === "Contact us";
    if (!name || (!onRequest && (month === null || year === null)) || limits.length === 0) throw new Error(`Pricing page: a plan lacks its name, price or limits: ${text(t).slice(0, 80)}`);
    return { name: text(name), pricePerMonth: month, pricePerYear: year, currency: onRequest ? null : "EUR", limits, note: onRequest ? "Price on request: use the contact form at https://ziffr.net/pricing#contact." : "Price includes VAT." };
  });
  if (plans.length < 3) throw new Error(`Pricing page: expected at least 3 plans, found ${plans.length}; the page shape changed.`);
  const terms = [
    /<section class="w price-head">[\s\S]*?<p>([\s\S]*?)<\/p>/.exec(body)?.[1],
    /Yearly[^<]*/.exec(body)?.[0],
    /<p class="fine">([\s\S]*?)<\/p>/.exec(body)?.[1],
  ].map((t) => (t ? text(t).replace(/\s*Terms$/, "") : ""));
  if (terms.some((t) => !t)) throw new Error("Pricing page: the trial, yearly or VAT line is missing; the page shape changed.");
  const faq = [...body.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)].map((m) => ({ question: text(m[1] ?? ""), answer: text(m[2] ?? "") }));
  if (faq.length === 0) throw new Error("Pricing page: no questions found; the page shape changed.");
  return { pricingUrl: PRICING_URL, terms, plans, faq };
}

/** Rewrites the plans file from the pricing page when that file exists; returns whether it did. A missing page keeps the committed file. */
export function syncPlans(pricingPage: string, plansFile: string): boolean {
  if (!existsSync(pricingPage)) return false;
  writeFileSync(plansFile, `${JSON.stringify(parsePricingPage(readFileSync(pricingPage, "utf8")), null, 2)}\n`);
  return true;
}
