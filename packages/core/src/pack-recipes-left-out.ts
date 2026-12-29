// What a Starter Kit brings that needs Analysis Recipes, and is left out where the plan has none (GLOSSARY: Starter Kit, Analysis Recipe,
// Feature Access, plan; spec 0116, "The gate": a Pack's Recipes are not installed without `analysis_recipes`). A Recipe is stored as a View
// Design with an `analysis`, and a Widget, Dashboard or Deck Template can carry one in its design, so all three are looked at, not only the
// keys the file lists under `analyses`.
import type { Actor } from "./actor";
import { RECIPES_NOT_INCLUDED } from "./analyses-list";
import { featureAccess } from "./feature-access";

type Named = { key: string; name: string; body: unknown };

/** Whether a stored body holds a View Design that draws an Analysis Recipe (any depth: a template keeps its designs inside its widgets). */
export function embedsRecipe(body: unknown, depth = 0): boolean {
  if (depth > 12 || typeof body !== "object" || body === null) return false;
  if (Array.isArray(body)) return body.some((b) => embedsRecipe(b, depth + 1));
  const o = body as Record<string, unknown>;
  const design = o.design;
  const inner = typeof design === "object" && design !== null ? (design as { body?: unknown }).body ?? design : null;
  if (typeof inner === "object" && inner !== null && (inner as { analysis?: unknown }).analysis !== undefined) return true;
  return Object.values(o).some((v) => embedsRecipe(v, depth + 1));
}

/** The items of a Starter Kit without those that draw an Analysis Recipe, and their names, when the plan has no Recipes; unchanged otherwise. */
export async function withoutRecipesWhereNotIncluded<S extends { views: (Named & Record<string, unknown>)[]; templates: (Named & Record<string, unknown>)[] }>(actor: Actor, whole: S): Promise<{ stored: S; leftOut: string[]; leftOutKeys: Set<string> }> {
  const on = await featureAccess(actor, "analysis_recipes").then((a) => a.value !== false && a.value !== 0);
  if (on) return { stored: whole, leftOut: [], leftOutKeys: new Set() };
  const viewOut = whole.views.filter((v) => embedsRecipe({ design: v.body }));
  const outKeys = new Set(viewOut.map((v) => v.key));
  const templateOut = whole.templates.filter((t) => embedsRecipe(t.body));
  const templateKeys = new Set(templateOut.map((t) => t.key));
  // A template that names a left-out design by key already carries it written out, so it is found by what it holds.
  return {
    stored: { ...whole, views: whole.views.filter((v) => !outKeys.has(v.key)), templates: whole.templates.filter((t) => !templateKeys.has(t.key)) },
    leftOut: [...viewOut.map((v) => v.name), ...templateOut.map((t) => t.name)],
    // The keys too: an update must not read an installed copy of one of them as "removed from the Pack".
    leftOutKeys: new Set([...outKeys, ...templateKeys]),
  };
}

/** Why this Workspace's plan leaves Analysis Recipes out, naming the plans that hold them; null where it has them. */
export async function recipesLeftOutWords(actor: Actor): Promise<string | null> {
  const on = await featureAccess(actor, "analysis_recipes").then((a) => a.value !== false && a.value !== 0);
  return on ? null : RECIPES_NOT_INCLUDED;
}
