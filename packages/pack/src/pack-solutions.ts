// What ziffr.pack/8 adds to a Starter Kit (GLOSSARY: Starter Kit, Kit Workspace, Kit Price, Partner Link): a price
// and trial that are only shown, links to the publisher's own services, and several Workspaces with the Offers
// between them. Fields and their checks; the Workspaces' contents are checked like a Starter Kit's own, in pack.ts.
// Security: all of it is a stranger's input. Partner Link addresses are the only new place for a web address, held to
// https, no sign-in part and no private or local host; Ziffr never fetches them.
import { itemKey, plainText } from "./file-text.js";
import type { Schema } from "./json-check.js";
import type { Pack } from "./pack.js";

/** The limits of what ziffr.pack/8 adds. */
export const PACK_SOLUTION_LIMITS = { workspaces: 10, offers: 100, links: 30, linkTitle: 80, linkDescription: 200, address: 500, priceDescription: 500, amount: 100_000_000, trialDays: 365 } as const;
/** The trial a priced Starter Kit has when it states none, in days. */
export const DEFAULT_TRIAL_DAYS = 30;
/** How often a Kit Price is paid. */
export const PRICE_PERIODS = ["once", "month", "year"] as const;
/** When a Partner Link opens: in the trial already, or only after unlock (the default). */
export const PARTNER_LINK_OPENS = ["trial", "unlock"] as const;

/** A Kit Price: an amount in the currency's cents, or only on request. A Starter Kit without one is free. */
export type PackPrice = "on_request" | { amount: number; currency: string; per: (typeof PRICE_PERIODS)[number] };
/** A link to something of the publisher's own (GLOSSARY: Partner Link). */
export type PackPartnerLink = { title: string; description: string; url: string; opens?: (typeof PARTNER_LINK_OPENS)[number] };
/** One of the Workspaces a Starter Kit sets up (GLOSSARY: Kit Workspace); its roles are its Positions. */
export type PackWorkspace = { key: string; name: string; summary?: string } & Pick<Pack, "contents" | "positions" | "repeats" | "hierarchies" | "setUp" | "feeds">;
/** An Offer the set-up makes: a Metric of one Kit Workspace offered to another. */
export type PackOffer = { from: string; metric: string; to: string };

// Stricter than a listing address: the last label starts with a letter, so no IP address in any spelling; printable
// ASCII only, so a host with other letters is written as punycode and read as what it is.
const PARTNER_ADDRESS: Schema = {
  type: "string",
  maxLength: PACK_SOLUTION_LIMITS.address,
  pattern: "^https://(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\\.)+[a-zA-Z](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?::[0-9]{1,5})?(?:[/?#][A-Za-z0-9._~%!$&'()*+,;=:@/?#\\-\\[\\]]*)?$",
  description: "an https address of a public host, without a user name, such as “https://learn.example.com/course”",
};
// Names that only resolve inside a network or on the machine itself. A name check cannot prove a host is public:
// anything that ever fetches such an address must check the IP it resolves to.
const LOCAL_HOST = /(?:^|\.)(?:fritz\.box|localhost|local|localdomain|internal|intranet|lan|home|corp|private|test|invalid|onion|home\.arpa)$/;

/** The top-level fields ziffr.pack/8 adds, except `workspaces`, whose schema is made from the Starter Kit's own. */
export const SOLUTION_FIELDS: Record<"price" | "price_description" | "trial_days" | "partner_links" | "offers", Schema> = {
  price: {
    description: "What the publisher asks: an amount in the currency's cents, or “on_request”. Absent: free. Shown to people, never charged by Ziffr.",
    oneOf: [
      { type: "string", const: "on_request" },
      {
        type: "object",
        properties: {
          amount: { type: "integer", minimum: 1, maximum: PACK_SOLUTION_LIMITS.amount, description: "whole cents (the currency's smallest unit)" },
          currency: { type: "string", pattern: "^[A-Z]{3}$", description: "an ISO 4217 code, such as “EUR”" },
          per: { enum: [...PRICE_PERIODS] },
        },
        required: ["amount", "currency", "per"],
        additionalProperties: false,
      },
    ],
  },
  price_description: { ...plainText(PACK_SOLUTION_LIMITS.priceDescription), minLength: 1 },
  trial_days: { type: "integer", minimum: 0, maximum: PACK_SOLUTION_LIMITS.trialDays, default: DEFAULT_TRIAL_DAYS, description: "Days of trial of a priced Starter Kit." },
  partner_links: {
    type: "array",
    maxItems: PACK_SOLUTION_LIMITS.links,
    items: {
      type: "object",
      properties: {
        title: { ...plainText(PACK_SOLUTION_LIMITS.linkTitle), minLength: 1 },
        description: { ...plainText(PACK_SOLUTION_LIMITS.linkDescription), minLength: 1 },
        url: PARTNER_ADDRESS,
        opens: { enum: [...PARTNER_LINK_OPENS], default: "unlock" },
      },
      required: ["title", "description", "url"],
      additionalProperties: false,
    },
  },
  offers: {
    type: "array",
    maxItems: PACK_SOLUTION_LIMITS.offers,
    description: "The Offers between the Kit Workspaces: the Metric of one that another is offered.",
    items: {
      type: "object",
      properties: { from: itemKey("the key of the Workspace whose Metric it is"), metric: itemKey("the key of a Metric Catalog entry of that Workspace"), to: itemKey("the key of the Workspace it is offered to") },
      required: ["from", "metric", "to"],
      additionalProperties: false,
    },
  },
};

/** The schema of `workspaces`, from the fields of a Starter Kit that belong to one Workspace. */
export function workspacesField(base: NonNullable<Schema["properties"]>): Schema {
  return {
    type: "array",
    minItems: 2,
    maxItems: PACK_SOLUTION_LIMITS.workspaces,
    description: "The Workspaces a Starter Kit sets up when it is more than one; the top-level “contents” is then empty. One Workspace is written as “contents” instead.",
    items: {
      type: "object",
      properties: {
        key: itemKey("a key unique among the Workspaces and kept across versions"),
        name: { ...plainText(80), minLength: 1 },
        summary: { ...plainText(300), minLength: 1 },
        contents: base.contents!,
        positions: base.positions!,
        repeats: base.repeats!,
        hierarchies: base.hierarchies!,
        setUp: base.setUp!,
        feeds: base.feeds!,
      },
      required: ["key", "name", "contents"],
      additionalProperties: false,
    },
  };
}

/** What the schema cannot say of the price, the trial and the Partner Links. */
export function checkOffer(p: Pack, at: (path: string, message: string) => void): void {
  if (typeof p.price === "object" && !Intl.supportedValuesOf("currency").includes(p.price.currency)) at("price.currency", `“${p.price.currency}” is not an ISO 4217 currency.`);
  if (p.price === undefined) {
    for (const f of ["price_description", "trial_days"] as const) if (p[f] !== undefined) at(f, "belongs to a “price”: a free Starter Kit has neither a price text nor a trial.");
  }
  (p.partner_links ?? []).forEach((l, i) => {
    const host = /^https:\/\/([^/?#:]+)/.exec(l.url)?.[1]?.toLowerCase();
    if (host && LOCAL_HOST.test(host)) at(`partner_links[${i}].url`, "names a private or local host: only public addresses are allowed.");
    else if (!URL.canParse(l.url)) at(`partner_links[${i}].url`, "is not an address a browser can open.");
  });
}

/** The Offers: between two different Kit Workspaces, of a Metric the first one holds, each once. */
export function checkOffers(p: Pack, at: (path: string, message: string) => void): void {
  const workspaces = new Map((p.workspaces ?? []).map((w) => [w.key, w]));
  const seen = new Set<string>();
  (p.offers ?? []).forEach((o, i) => {
    const here = `offers[${i}]`;
    for (const end of ["from", "to"] as const) if (!workspaces.has(o[end])) at(`${here}.${end}`, `names “${o[end]}”, which is not the key of a Workspace in “workspaces”.`);
    if (o.from === o.to) at(`${here}.to`, "is the Workspace the Metric is in already.");
    const from = workspaces.get(o.from);
    if (from && !from.contents.metrics?.some((m) => m.key === o.metric)) at(`${here}.metric`, `names “${o.metric}”, which is not a Metric Catalog entry of the Workspace “${o.from}”.`);
    if (from?.contents.metrics?.some((m) => m.key === o.metric && m.metric.hidden === true)) at(`${here}.metric`, `names “${o.metric}”, which is hidden from lists: a hidden Metric is not offered.`);
    const all = `${o.from} ${o.metric} ${o.to}`;
    if (seen.has(all)) at(here, "is listed twice.");
    seen.add(all);
  });
}
