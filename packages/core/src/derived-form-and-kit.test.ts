// Spec 0108 rule 8: the new-Metric form (checkFormula) and the starter kit check (checkPackFormula) must never
// disagree: what one refuses the other refuses, in the same words (the noun aside). prev and change are not
// listed: a starter kit cannot write them at all, so it is stricter than the form there, never looser.
import { checkPackFormula, type FormulaEntry } from "@ziffr/pack/formula-check";
import { describe, expect, it } from "vitest";
import { checkFormula, type FormulaInput } from "./formula";

type Spec = { period: string; aggregation: string };
const cases: { name: string; formula: string; own: string; a: Spec; b?: Spec }[] = [
  { name: "same period", formula: "{a} / {b}", own: "day", a: { period: "day", aggregation: "sum" }, b: { period: "day", aggregation: "sum" } },
  { name: "longer, sum", formula: "{a}", own: "week", a: { period: "day", aggregation: "sum" } },
  { name: "longer, average, year", formula: "{a}", own: "year", a: { period: "month", aggregation: "average" } },
  { name: "longer, last", formula: "{a} - {b}", own: "quarter", a: { period: "month", aggregation: "last" }, b: { period: "month", aggregation: "last" } },
  { name: "shorter than inputs", formula: "{a}", own: "day", a: { period: "week", aggregation: "sum" } },
  { name: "mixed periods", formula: "{a} / {b}", own: "month", a: { period: "day", aggregation: "sum" }, b: { period: "week", aggregation: "sum" } },
  { name: "longer, none", formula: "{a}", own: "week", a: { period: "day", aggregation: "none" } },
  { name: "same period, none", formula: "{a}", own: "day", a: { period: "day", aggregation: "none" } },
];

describe("the form and the starter kit check", () => {
  for (const c of cases) it(c.name, () => {
    const specs: Record<string, Spec> = { a: c.a, ...(c.b ? { b: c.b } : {}) };
    const metrics = Object.entries(specs).map(([slug, s]) => ({ slug, name: slug.toUpperCase(), formula: null, total: false, ...s }) as unknown as FormulaInput);
    const entries: FormulaEntry[] = Object.entries(specs).map(([key, s]) => ({ key, name: key.toUpperCase(), derived: false, ...s }));
    const form = checkFormula(c.formula, metrics, { slug: "x", period: c.own as never });
    const kit = checkPackFormula(c.formula, entries, { key: "x", period: c.own });
    expect(kit === null).toBe(form === null);
    // The same words, only the noun differs ("Metric" in the app, "entry" in a starter kit).
    expect(kit?.replace(/An entry/g, "A Metric").replace(/entry/g, "Metric") ?? null).toBe(form);
  });
});
