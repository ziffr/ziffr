// KPI suggestions for a Showcase interview (GLOSSARY: Showcase File, Showcase Key, Showcase Partner). The list itself is NOT in this
// repository: the operator puts a JSON file in the app container and names it in the Installation setting ZIFFR_SHOWCASE_KPI_FILE (the
// environment variable of the same name is the fallback). The server only reads it, filters it and answers; nothing writes to it.
// File: {"version": 1, "entries": [{industry, useType, function, name, unit, goodDirection, calculated, formula, source, agreed,
// accepted, changed}]}, best suggestion first. `source` is "seed" (written ahead) or "interviews" (summed from interviews).
// SECURITY: only a standard Showcase Key of a Partner gets entries; anyone else, and a server with no usable file, gets an empty list
// with no reason, so the answer says nothing about the file. Only the fields above leave the server, each checked and cut to size, and
// an "interviews" entry agreed fewer than 3 times is dropped even if the file holds it. The file is read fresh on every call.
import { lstatSync, readFileSync } from "node:fs";
import { vocabulary } from "@ziffr/showcase";
import { db } from "./db";
import { auditWords, recordInstallationEvent } from "./installation-admins";
import type { ShowcaseKeyAuth } from "./showcase-keys";

/** The Installation setting that names the file with the suggestions. */
export const KPI_FILE_SETTING = "ZIFFR_SHOWCASE_KPI_FILE";
/** The most bytes of the file the server reads. */
export const KPI_FILE_MAX_BYTES = 2_000_000;
/** The most suggestions of one answer. */
export const KPI_ANSWER_MAX = 50;
/** The fewest interviews that must have agreed on a suggestion summed from interviews. */
export const KPI_MIN_INTERVIEWS = 3;
/** What a Showcase is for. */
export const KPI_USE_TYPES = ["company-dashboard", "team-monitoring", "project", "personal", "portfolio", "other"] as const;
/** The business functions that may own a number. */
export const KPI_FUNCTIONS = ["finance", "sales", "marketing", "customer-success", "operations", "supply-chain", "people", "product", "engineering", "quality-safety", "compliance", "programme-management", "household", "health-fitness", "other"] as const;

/** One suggested number. The counts are rounded down by whoever built the file; 0 means fewer than 3. */
export type KpiSuggestion = { name: string; function: string; unit: string; goodDirection: "up" | "down" | "range" | ""; calculated: boolean; formula: string; source: "seed" | "interviews"; agreed: number; accepted: number; changed: number };
/** What is asked for. */
export type KpiQuery = { industry: string; useType: string; function?: string };

/** The query of a request, or the sentence that says what is wrong with it. */
export function readKpiQuery(params: URLSearchParams): { query: KpiQuery } | { problem: string } {
  const industry = params.get("industry") ?? "";
  const useType = params.get("useType") ?? "";
  const fn = params.get("function");
  const industries: readonly string[] = vocabulary().industries ?? [];
  if (!industries.includes(industry)) return { problem: `industry is one of: ${industries.join(", ")}.` };
  if (!(KPI_USE_TYPES as readonly string[]).includes(useType)) return { problem: `useType is one of: ${KPI_USE_TYPES.join(", ")}.` };
  if (fn !== null && !(KPI_FUNCTIONS as readonly string[]).includes(fn)) return { problem: `function is one of: ${KPI_FUNCTIONS.join(", ")}.` };
  return { query: { industry, useType, ...(fn === null ? {} : { function: fn }) } };
}

/** A line of at most `max` characters without control characters, or null. */
function line(v: unknown, max: number): string | null {
  return typeof v === "string" && v.length <= max && !/[\u0000-\u001f\u007f-\u009f]/.test(v) ? v : null;
}
const count = (v: unknown): number | null => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 1_000_000 ? (v as number) : null);

/** One entry of the file as it may be served, with what it is filed under; null when anything about it is not as it should be. */
/** A count too small to serve (it could point at one interview) goes out as 0, whatever the file says. */
const floored = (n: number) => (n < KPI_MIN_INTERVIEWS ? 0 : n);

function readEntry(raw: unknown): { industry: unknown; useType: unknown; suggestion: KpiSuggestion } | null {
  if (typeof raw !== "object" || raw === null) return null;
  const e = raw as Record<string, unknown>;
  const [name, fn, unit, formula] = [line(e.name, 120), line(e.function, 40), line(e.unit, 40), line(e.formula, 300)];
  const [agreed, accepted, changed] = [count(e.agreed), count(e.accepted), count(e.changed)];
  const { goodDirection, source, calculated } = e;
  if (!name || fn === null || unit === null || formula === null || agreed === null || accepted === null || changed === null || typeof calculated !== "boolean") return null;
  if (goodDirection !== "up" && goodDirection !== "down" && goodDirection !== "range" && goodDirection !== "") return null;
  if (source !== "seed" && source !== "interviews") return null;
  if (source === "interviews" && agreed < KPI_MIN_INTERVIEWS) return null;
  return { industry: e.industry, useType: e.useType, suggestion: { name, function: fn, unit, goodDirection, calculated, formula, source, agreed: floored(agreed), accepted: floored(accepted), changed: floored(changed) } };
}

/** The suggestions of the file at `path` that fit, in the file's order; empty when the file cannot be used. Pure of the database. */
export function readKpiFile(path: string | null | undefined, query: KpiQuery): KpiSuggestion[] {
  if (!path || path.length > 500) return [];
  try {
    // A link is refused: the file must be a plain file the operator put there, not a pointer to somewhere else.
    const st = lstatSync(path);
    if (!st.isFile() || st.size > KPI_FILE_MAX_BYTES) return [];
    const body = JSON.parse(readFileSync(path, "utf8")) as { version?: unknown; entries?: unknown };
    if (body?.version !== 1 || !Array.isArray(body.entries)) return [];
    const out: KpiSuggestion[] = [];
    for (const raw of body.entries) {
      const e = readEntry(raw);
      if (!e || e.industry !== query.industry || e.useType !== query.useType) continue;
      if (query.function !== undefined && e.suggestion.function !== query.function) continue;
      out.push(e.suggestion);
      if (out.length === KPI_ANSWER_MAX) break;
    }
    return out;
  } catch {
    return [];
  }
}

async function kpiFilePath(): Promise<string | null> {
  const { data } = await db().from("installation_settings").select("value").eq("name", KPI_FILE_SETTING).maybeSingle();
  const v = String(data?.value ?? process.env[KPI_FILE_SETTING] ?? "").trim();
  return v === "" ? null : v;
}

/** The suggestions this key gets, and a line in the Installation audit. Called once the key is right and within its limit. */
export async function showcaseKpisFor(auth: Pick<ShowcaseKeyAuth, "prefix" | "partnerSlug" | "personId" | "kind">, query: KpiQuery): Promise<{ kpis: KpiSuggestion[] }> {
  let kpis: KpiSuggestion[] = [];
  if (auth.kind === "standard") {
    try { kpis = readKpiFile(await kpiFilePath(), query); } catch { kpis = []; }
  }
  await recordInstallationEvent(auth.personId, "showcase.kpis_read", auditWords(`${auth.partnerSlug}/${auth.prefix} ${query.industry} ${query.useType} ${kpis.length}`));
  return { kpis };
}
