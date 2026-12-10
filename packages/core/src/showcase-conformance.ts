// What a browser should show for a built Showcase (GLOSSARY: Showcase, Showcase File, Theme, Offer; spec 0098 ticket 13): the file
// is compiled exactly as the Runner compiles it, and from that this works out, for each Workspace and each made-up person, the
// Metrics they see (their own, their Shares, and what other Workspaces of the Showcase offered them), the values of each, and the
// look the frame wears (the colours the app derives from the Theme, the fonts, the logo's address and its bytes). The conformance
// script (scripts/showcase-conformance.mjs) compares this with what Playwright reads in the app; showcase-conformance-compare.ts
// does the comparing. Server only: it reads the Workspaces' ids and nothing else; it writes nothing.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { checkShowcaseText, type ExpandedShowcase } from "@ziffr/showcase";
import { db } from "./db";
import { folderReader } from "./showcase-cli";
import { hashOf } from "./brand-logo";
import { withFontSet } from "./font-sets";
import type { ShowcaseLook, WantedMetric, WantedPerson, WantedWorkspace } from "./showcase-conformance-compare";
import { expectedOf } from "./showcase-verify";
import type { CompileContext } from "./showcase-compile";
import { makeShowcaseLink } from "./showcase-visit";
import { cleanLogo } from "./theme-look";
import { numberStyleOf } from "./workspace-settings";
import { cleanSlides, cleanTokens } from "./theme-tokens";
import { frameBrandOf } from "./workspace-brand";
import type { ThemeSlides, ThemeTokens } from "./types";

const sha = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");

/** The look the frame wears for a Theme of the file, as the app derives it (accent made readable, fonts, logo address). */
export function lookOf(workspaceId: string, name: string, theme: { tokens: Record<string, unknown>; logo: string | null; fontSet: string | null }): ShowcaseLook {
  const tokens = cleanTokens(theme.tokens as unknown as ThemeTokens);
  if (!tokens) throw new Error("The Theme of the file has tokens the app would refuse.");
  const slides = cleanSlides({ logo: theme.logo } as unknown as ThemeSlides);
  const logo = cleanLogo(slides.logo);
  // The address is the app's own (a keyed hash of the Workspace and the picture); the bytes are what the logo's `cleanLogo` returns.
  let address: string | null = null;
  try { address = logo ? `/api/brand/logo/${workspaceId}/${hashOf(workspaceId, logo)}` : null; } catch { address = null; }
  const brand = frameBrandOf({ tokens: withFontSet(tokens, null, theme.fontSet), slides }, name, address);
  const bytes = logo ? Buffer.from(logo.slice(logo.indexOf(",") + 1), "base64") : null;
  return { vars: brand?.vars ?? {}, fonts: brand?.fonts ?? [], logoAddress: brand?.logo ?? null, logoSha256: bytes ? sha(bytes) : null, logoType: logo ? logo.slice(5, logo.indexOf(";")) : null, tokens: tokens as unknown as Record<string, unknown> };
}

/** What a browser should show, for every Workspace of the file: from the file alone, plus the Workspaces' ids. */
export async function wantedOf(showcase: string, file: ExpandedShowcase, ctx: CompileContext): Promise<WantedWorkspace[]> {
  const { compiled, sides, offers } = expectedOf(showcase, file, ctx);
  const { data, error } = await db().from("workspaces").select("id, showcase_slug").eq("showcase_id", showcase);
  if (error) throw new Error("The Showcase's Workspaces could not be read.");
  const idOf = new Map((data ?? []).map((r) => [String(r.showcase_slug), String(r.id)]));
  // The Runner's own person is the Workspace's real Owner: the People tab shows them though the file never made them.
  const { data: owners } = await db().from("memberships").select("workspace_id, user_id").eq("role", "owner").in("workspace_id", [...idOf.values()]);
  const { data: ownerProfiles } = await db().from("profiles").select("id, name").in("id", [...new Set((owners ?? []).map((o) => String(o.user_id)))]);
  const ownerName = new Map((ownerProfiles ?? []).map((p) => [String(p.id), String(p.name)]));
  const styles = new Map(await Promise.all([...idOf].map(async ([slug, id]) => [slug, await numberStyleOf(id)] as const)));
  return sides.map((side, i) => {
    const c = compiled[i]!;
    const id = idOf.get(side.slug);
    if (!id) throw new Error(`Workspace “${side.slug}” of the file is not built: run showcase apply first.`);
    // A Total has no values of its own: its newest value is the add-up of its parts' newest values (the parts share one period and aggregation).
    const totalLatestOf = (name: string): number | null | undefined => {
      const t = c.metrics.find((x) => x.name === name);
      if (!t?.totalOf) return undefined;
      const parts = c.metrics.filter((x) => t.totalOf!.includes(x.id)).map((x) => x.values.at(-1));
      return t.aggregation === "sum" && parts.length === t.totalOf.length && parts.every((v) => v && v.period === parts[0]!.period) ? parts.reduce((a, v) => a + v!.value, 0) : null;
    };
    const toWanted = (m: (typeof side.metrics)[number], from: string | null): WantedMetric => ({
      name: m.name, unit: m.unit, format: m.format, decimals: m.decimals, unitPosition: m.unitPosition, period: m.period, polarity: m.polarity, aggregation: m.aggregation, values: m.values,
      sources: m.sources ?? {}, targets: m.targets ?? {}, offeredBy: from, derived: Boolean(m.formula), totalLatest: totalLatestOf(m.name),
    });
    // An Offer makes the Metric a person of the receiving Workspace's may see (the Metric of another Workspace, marked as that Workspace's).
    const offered = offers.filter((o) => o.target === side.slug).flatMap((o) => {
      const from = sides.find((s) => s.slug === o.source);
      const m = from?.metrics.find((x) => x.name === o.metric);
      return m && from ? [{ from: from.slug, metric: toWanted(m, from.name) }] : [];
    });
    const people: WantedPerson[] = c.people.map((p) => {
      const email = side.people.find((x) => x.name === p.name)!.email;
      const own = new Set(side.seen[email]?.metrics ?? []);
      return {
        id: p.id, name: p.name, email, role: side.people.find((x) => x.email === email)!.role,
        metrics: side.metrics.filter((m) => own.has(m.name)).map((m) => toWanted(m, null)),
        offered: offered.map((o) => o.metric),
        dashboards: side.seen[email]?.dashboards ?? [],
      };
    });
    return {
      slug: side.slug, id, name: side.name, people, extraPeople: (owners ?? []).filter((o) => o.workspace_id === id).map((o) => ({ name: ownerName.get(String(o.user_id)) ?? "", role: "owner" })), numberStyle: styles.get(side.slug), metrics: side.metrics.map((m) => toWanted(m, null)), dashboards: side.dashboards.map((d) => {
        // An offered Metric is named "<workspace slug>/<its name>" by the expected side; its widget is checked by the tile's own words.
        const source = (ref: string) => { const at = ref.indexOf("/"); const from = at > 0 ? sides.find((s) => s.slug === ref.slice(0, at)) : undefined; const m = from?.metrics.find((x) => x.name === ref.slice(at + 1)); return from && m ? toWanted(m, from.name) : null; };
        return {
          name: d.name,
          widgets: d.widgets.map((w) => ({ view: w.view, metrics: w.metrics.filter((m) => !source(m)) })),
          offered: d.widgets.flatMap((w) => { const metrics = w.metrics.flatMap((m) => source(m) ?? []); return metrics.length ? [{ view: w.view, metrics }] : []; }),
        };
      }), groups: side.groups,
      look: lookOf(id, side.name, { tokens: side.theme.tokens, logo: side.theme.logo, fontSet: c.theme.fontSet }),
    };
  });
}

/** The file of a folder, checked and expanded as `pnpm showcase` reads it, with the Showcase id (default: the folder's name) and the
 * context the Runner compiles with. Throws in words when the file has mistakes. */
export function readShowcaseFolder(folder: string, id?: string, today?: string): { showcase: string; file: ExpandedShowcase; ctx: CompileContext } {
  const root = resolve(folder);
  if (!existsSync(join(root, "showcase.json"))) throw new Error(`${folder} has no showcase.json.`);
  const readFile = folderReader(root);
  const checked = checkShowcaseText(readFileSync(join(root, "showcase.json"), "utf8"), { readFile });
  if (!checked.ok || !checked.expanded) throw new Error(`${folder}/showcase.json has mistakes: run showcase check ${folder}.`);
  const showcase = id ?? basename(root).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^[^a-z]+/, "").slice(0, 40);
  return { showcase, file: checked.expanded, ctx: { now: today ? new Date(`${today}T12:00:00Z`) : new Date(), readFile } };
}

/** A one-time sign-in link for one made-up person, made as the Installation Admin with this address (the same link `showcase signin` prints); the address is the stored one, as `wantedOf` gives it. */
export async function linkFor(adminEmail: string, showcase: string, workspaceSlug: string, email: string): Promise<string> {
  const { data: me } = await db().from("profiles").select("id").eq("email", adminEmail.trim().toLowerCase()).limit(1).maybeSingle();
  if (!me) throw new Error(`No person has the address ${adminEmail}.`);
  const link = await makeShowcaseLink({ personId: me.id as string }, { showcase, workspaceSlug, email });
  return `${(process.env.ZIFFR_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "")}/showcase/enter?t=${link.token}`;
}
