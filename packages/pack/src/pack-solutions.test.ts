// ziffr.pack/8 (GLOSSARY: Starter Kit, Kit Workspace, Kit Price, Partner Link): what it takes and what it refuses.
import { checkKit } from "./kit-check.js";
import { checkPackValue, PACK_LIMITS, type Pack } from "./pack.js";

const entry = (key: string, name: string) => ({ key, metric: { format: "ziffr.metric/1", name, period: "month", aggregation: "sum", polarity: "higher" } });
const manifest = { format: "ziffr.pack/8", id: "acme/revenue", name: "Revenue kit", version: "1.0.0", summary: "Numbers for a revenue team.", author: { name: "Acme" }, license: "Ziffr-Pack-1.0", ziffr: ">=0.53" };
const one = { ...manifest, contents: { metrics: [entry("leads", "Leads")] } };
const several = {
  ...manifest,
  contents: {},
  workspaces: [
    { key: "leads", name: "Leads", contents: { metrics: [entry("leads", "Leads")] }, positions: [{ key: "cmo", name: "CMO", people: "one" }] },
    { key: "sales", name: "Sales", contents: { metrics: [entry("leads", "Sales leads")] } },
  ],
  offers: [{ from: "leads", metric: "leads", to: "sales" }],
};
const link = { title: "The course", description: "Twelve lessons.", url: "https://learn.acme.io/course?lang=en#start" };
const paid = { price: { amount: 49000, currency: "EUR", per: "year" }, price_description: "Per company, VAT on top.", trial_days: 14, partner_links: [link, { ...link, title: "Office hours", opens: "trial" }] };

const paths = (value: unknown) => {
  const res = checkPackValue(value);
  return res.ok ? [] : res.problems.map((p) => p.path);
};

describe("ziffr.pack/8", () => {
  it("takes a price, a trial and Partner Links on a Starter Kit of one Workspace, and several Workspaces", () => {
    expect(paths({ ...one, ...paid })).toEqual([]);
    expect(paths({ ...one, price: "on_request" })).toEqual([]);
    const res = checkPackValue({ ...several, ...paid });
    expect(res.ok && res.items).toBe(2);
  });

  it("needs its Ziffr minimum, and an older format takes none of the new fields", () => {
    expect(paths({ ...one, ziffr: ">=0.52" })).toEqual(["ziffr"]);
    expect(paths({ ...one, format: "ziffr.pack/7", price: "on_request" })).toEqual(["price"]);
  });

  it.each([
    ["no amount", { price: { currency: "EUR", per: "year" } }, "price"],
    ["a price of nothing", { price: { amount: 0, currency: "EUR", per: "year" } }, "price.amount"],
    ["part of a cent", { price: { amount: 1.5, currency: "EUR", per: "year" } }, "price.amount"],
    ["no currency of ISO 4217", { price: { amount: 100, currency: "ZZZ", per: "year" } }, "price.currency"],
    ["another period", { price: { amount: 100, currency: "EUR", per: "week" } }, "price.per"],
    ["a link in the price text", { price: "on_request", price_description: "See acme.io/prices" }, "price_description"],
    ["a long price text", { price: "on_request", price_description: "a".repeat(501) }, "price_description"],
    ["a long trial", { price: "on_request", trial_days: 366 }, "trial_days"],
    ["a trial of a free Starter Kit", { trial_days: 30 }, "trial_days"],
    ["31 links", { partner_links: Array.from({ length: 31 }, () => link) }, "partner_links"],
    ["a description of two lines", { partner_links: [{ ...link, description: "One\ntwo" }] }, "partner_links[0].description"],
  ])("refuses %s", (_what, extra, path) => expect(paths({ ...one, ...extra })).toContain(path));

  it.each([
    "http://learn.acme.io", "https://user:pw@learn.acme.io", "https://user@learn.acme.io", "https://localhost/x", "https://intranet/x",
    "https://10.0.0.1/x", "https://127.1/x", "https://0x7f.0.0.0x1/x", "https://[::1]/x", "https://printer.local/x", "https://api.acme.internal",
    "https://nas.home.arpa", "https://learn.acme.io.local./x", "https://learn.acme.io\\@evil.io", "https://lеarn.acme.io", "javascript:alert(1)",
  ])("refuses the Partner Link %s", (url) => expect(paths({ ...one, partner_links: [{ ...link, url }] })).toEqual(["partner_links[0].url"]));

  it.each([
    ["things beside the Workspaces", { contents: { metrics: [entry("mrr", "MRR")] } }, "contents"],
    ["Positions beside the Workspaces", { positions: [{ key: "cso", name: "CSO", people: "one" }] }, "positions"],
    ["one Workspace in the list", { workspaces: [several.workspaces[0]], offers: [] }, "workspaces"],
    ["one key twice", { workspaces: [several.workspaces[0], several.workspaces[0]], offers: [] }, "workspaces[1].key"],
    ["an empty Workspace", { workspaces: [several.workspaces[0], { key: "sales", name: "Sales", contents: {} }] }, "workspaces[1].contents"],
    ["a bad item, at its place", { workspaces: [several.workspaces[0], { key: "sales", name: "Sales", contents: { metrics: [{ key: "x", metric: {} }] } }] }, "workspaces[1].contents.metrics[0].metric"],
    ["an Offer to nowhere", { offers: [{ from: "leads", metric: "leads", to: "finance" }] }, "offers[0].to"],
    ["an Offer to itself", { offers: [{ from: "leads", metric: "leads", to: "leads" }] }, "offers[0].to"],
    ["an Offer of no Metric", { offers: [{ from: "leads", metric: "mrr", to: "sales" }] }, "offers[0].metric"],
    ["an Offer twice", { offers: [several.offers[0], several.offers[0]] }, "offers[1]"],
  ])("refuses %s", (_what, extra, path) => expect(paths({ ...several, ...extra })).toContain(path));

  it("refuses Offers without Workspaces", () => expect(paths({ ...one, offers: several.offers })).toEqual(["offers"]));
});

describe("the kit check of ziffr.pack/8", () => {
  const found = (pack: object) => {
    const res = checkKit({ "pack.json": JSON.stringify(pack as Pack) });
    return res.ok ? [] : res.problems.map((p) => p.path);
  };

  it("takes web addresses in Partner Link addresses and nowhere else new", () => {
    expect(found({ ...several, ...paid })).toEqual([]);
    expect(found({ ...one, partner_links: [{ ...link, description: "Also at www.acme.io" }] })).not.toEqual([]);
  });

  it("still refuses secrets and personal data in the new fields", () => {
    // Made up, and joined at run time so that no file holds anything shaped like a key.
    const madeUpKey = ["sk", "live", "4eC39HqLyj".repeat(2)].join("_");
    expect(found({ ...one, partner_links: [{ ...link, url: `https://learn.acme.io/x?api_key=${madeUpKey}` }] })).toContain("partner_links[0].url");
    expect(found({ ...one, partner_links: [{ ...link, url: "https://learn.acme.io/u/jane.doe@acme.io" }] })).toContain("partner_links[0].url");
    expect(found({ ...one, price: "on_request", price_description: "Ask jane.doe@acme.io" })).toContain("price_description");
    expect(found({ ...several, workspaces: [several.workspaces[0], { ...several.workspaces[1], summary: "Ring +49 170 1234567" }] })).toContain("workspaces[1].summary");
  });
});

describe("ziffr.pack/8 addresses a later page could not use", () => {
  it.each(["https://home.arpa/", "https://fritz.box/", "https://learn.acme.io:99999/"])("refuses %s", (url) =>
    expect(paths({ ...one, partner_links: [{ ...link, url }] })).toContain("partner_links[0].url"));
});

describe("ziffr.pack/8 limits over all Workspaces", () => {
  const problems = (value: unknown) => {
    const res = checkPackValue(value);
    return res.ok ? [] : res.problems.map((p) => p.path);
  };
  const workspaces = (extra: (i: number) => object) => ({ ...several, offers: [], workspaces: several.workspaces.map((w, i) => ({ ...w, ...extra(i) })) });
  // A chain: each Item is below the one before.
  const chain = (n: number) => [{ key: "org", name: "Org", numbers: [], items: Array.from({ length: n }, (_, j) => ({ name: `Item ${j} ${"x".repeat(60)}`, ...(j ? { parent: `Item ${j - 1} ${"x".repeat(60)}` } : {}) })) }];

  it("refuses Hierarchies that are too large together, before any Workspace is checked", () => {
    expect(problems(workspaces(() => ({ hierarchies: chain(300) })))).toEqual([]);
    expect(problems(workspaces(() => ({ hierarchies: chain(500), positions: [{ key: "a", name: "A", people: "one" }, { key: "a", name: "A", people: "one" }] })))).toEqual(["workspaces"]);
  });

  it("refuses too many items together, before any Workspace is checked", () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ key: `w${i}`, name: `W ${i}`, contents: { metrics: Array.from({ length: PACK_LIMITS.items / 5 + 1 }, (_, j) => entry(`m${j}`, `M ${j}`)) } }));
    expect(problems({ ...several, offers: [], workspaces: many })).toEqual(["contents"]);
  });

  it("still finds a circle below a chain already walked", () => {
    const items = [{ name: "Top" }, { name: "Under", parent: "Top" }, { name: "A", parent: "B" }, { name: "B", parent: "A" }];
    expect(problems({ ...one, hierarchies: [{ key: "org", name: "Org", numbers: [], items }] })).toEqual(["hierarchies[0].items[2].parent", "hierarchies[0].items[3].parent"]);
  });
});
