// The setting columns of a Workspace, and of a person's membership and profile, read in one query each
// (GLOSSARY: Workspace). A page and its layout used to ask for these one column at a time, dozens of round trips for
// one screen; the small readers (year start, Number Style, time zone, look, Home...) now derive from these rows.
// Per request only: the web app registers React's `cache` (apps/web/src/lib/request-memo.ts), so a row is read once
// per render and never kept across requests or people. Without it (jobs, tests) every call reads the database. A batch
// of values keeps its rows for a short while on top (batch-reads.ts).
import { batchRead } from "./batch-reads";
import { db } from "./db";

type Row = Record<string, unknown>;
type Memo = <A extends unknown[], R>(fn: (...args: A) => Promise<R>) => (...args: A) => Promise<R>;

let wrap: Memo | null = null;
let epoch = 0;
const built = new Map<string, (...args: never[]) => Promise<unknown>>();

/** Registers the per-request memo (React `cache`); called once by the web app. */
export function registerRequestMemo(memo: Memo): void {
  wrap = memo;
  built.clear();
}

/** Called by whatever changes one of these rows: a read kept for the rest of the same request is then read again. */
export function settingsChanged(): void {
  epoch++;
}

/** A read kept for one request where the web app registered a memo (see the header); elsewhere it runs every time. */
export function memoised<A extends string[], R>(name: string, read: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  // Inside a batch of values React's `cache` does not apply (no page is rendering), so the batch keeps the row itself.
  const batched = (...args: A) => batchRead(`memo:${epoch}:${name}:${JSON.stringify(args)}`, () => read(...args));
  return (...args: A) => {
    if (!wrap) return batched(...args);
    let fn = built.get(name) as ((e: number, ...a: A) => Promise<R>) | undefined;
    if (!fn) {
      fn = wrap((_e: number, ...a: A) => batched(...a)) as (e: number, ...a: A) => Promise<R>;
      built.set(name, fn as never);
    }
    return fn(epoch, ...args);
  };
}

const WORKSPACE_COLUMNS = "name, time_zone, run_hour, week_start, year_start_month, number_style, country, answer_languages, attainment_method, quick_add, app_look, font_set, spreadsheet_links_off, stage, provisional_values(id)";

/** The setting columns of a Workspace (null when it does not exist), for code that has already checked who may see it.
 * `provisional_values` holds one id when the Workspace has any Provisional value (spec 0149), else nothing: asked here
 * so that no page asks on its own. */
export const workspaceSettingsOf = memoised("workspace", async (workspaceId: string): Promise<Row | null> => {
  const { data } = await db().from("workspaces").select(WORKSPACE_COLUMNS).eq("id", workspaceId).limit(1, { referencedTable: "provisional_values" }).maybeSingle();
  return (data as Row | null) ?? null;
});

/** One person's role, chosen Home and choice of App Look in a Workspace (null when not a member). Only their own row is asked for. */
export const membershipOf = memoised("membership", async (workspaceId: string, personId: string): Promise<Row | null> => {
  const { data } = await db().from("memberships").select("role, home_dashboard_id, app_look_choice").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle();
  return (data as Row | null) ?? null;
});

/** One person's own display choices (null when there is no such person). Only their own row is asked for. */
export const profileSettingsOf = memoised("profile", async (personId: string): Promise<Row | null> => {
  const { data } = await db().from("profiles").select("appearance, developer_tools").eq("id", personId).maybeSingle();
  return (data as Row | null) ?? null;
});
