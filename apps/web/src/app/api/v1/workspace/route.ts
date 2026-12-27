// GET /api/v1/workspace (spec 0017; GLOSSARY: Workspace, Fiscal Year, Number Style): which Workspace the key belongs to (id and
// name, as the app shows every member), the month its year starts in and how it writes numbers, so a program knows where its quarters and years begin and can show values as the app does. Scope
// metrics:read; every member may read it. Besides the year start and Number Style: the time zone, the hour Workflows ask
// at, the first day of the week and the ways the key's creator can be reached (ticket #614), so an assistant can set a
// schedule in their time without guessing. No account details.
// PATCH (#3710; scope workspace:write) changes the settings, for Owners and Admins, all or nothing.
import { Forbidden, Refused, type KeyActor } from "@ziffr/core/actor";
import { once, type StoredAnswer } from "@ziffr/core/api-submissions";
import { changeWorkspaceSettingsWithKey, ConfirmSendingNeeded, PartlySaved } from "@ziffr/core/api-workspace-write";
import { LimitRefused } from "@ziffr/core/limits";
import { TrialRefused } from "@ziffr/core/trials";
import { workspaceYearStart } from "@ziffr/core/fiscal-year";
import { workspaceNumberStyle } from "@ziffr/core/workspace-settings";
import { workspaceSettings, workspaceReach } from "@ziffr/core/api-workspace";
import { errorBody, json, jsonBody, keyRoute } from "@/lib/api";
import { idempotencyKey, idempotentAnswer } from "@/lib/api-idempotency";
import { calledFromMcp } from "@/lib/mcp-context";
import { ApiWorkspace, ChangeWorkspace } from "../schemas";

async function describe(actor: KeyActor) {
  const [own, yearStart, numberStyle, clock] = await Promise.all([workspaceSettings(actor), workspaceYearStart(actor), workspaceNumberStyle(actor), workspaceReach(actor)]);
  return ApiWorkspace.parse({ ...own, year_start_month: yearStart, number_style: numberStyle.style, ...clock });
}

/** The Workspace's id and name, year start, Number Style and clock, and the settings the key's creator sees. */
export const GET = keyRoute("metrics:read", async (actor) => json(await describe(actor)));

/** Changes settings of the key's Workspace, several at once and all or nothing; answers the Workspace as GET does.
 * 403 when the creator's role may not, 422 in the core's words, 409 for a reused Idempotency-Key. */
export const PATCH = keyRoute("workspace:write", async (actor, req) => {
  // Asked again before an Idempotency-Key is looked at: a repeat must not answer for a creator who is no longer allowed.
  if (actor.role !== "owner" && actor.role !== "admin") {
    const no = errorBody("forbidden", "Only Owners and Admins change the Workspace's settings.");
    return json(no.body, no.status);
  }
  const idem = idempotencyKey(req);
  const input = ChangeWorkspace.parse(await jsonBody(req));
  const answer = async (): Promise<StoredAnswer> => {
    try {
      await changeWorkspaceSettingsWithKey(actor, input, { assistant: calledFromMcp() });
    } catch (e) {
      if (e instanceof ConfirmSendingNeeded) {
        const no = errorBody("unprocessable", e.message);
        // Not kept: a repeat under the same Idempotency-Key gets a fresh token, never an expired one.
        return { status: no.status, body: { error: { ...no.body.error, would_be_sent: e.wouldBeSent, confirm_token: e.token } }, keep: false };
      }
      // Not kept: a repeat must try again, not replay the failure.
      if (e instanceof PartlySaved) return { ...errorBody("internal", e.message), keep: false };
      if (e instanceof Forbidden) return errorBody("forbidden", e.message);
      // Exactly Error: the core's own words for what a person can act on, never a provider's or a programming error.
      if (e instanceof Refused || e instanceof LimitRefused || e instanceof TrialRefused || (e instanceof Error && Object.getPrototypeOf(e) === Error.prototype && e.message)) return errorBody("unprocessable", (e as Error).message);
      throw e;
    }
    // Only this marker is kept under an Idempotency-Key, which GET /idempotency/{key} shows: never a setting.
    return { status: 200, body: { saved: true } };
  };
  const result = idem === null ? await answer() : await once(actor, idem, { workspace: input }, answer, { items: 1 });
  // Answered after `once`, so also a repeat shows the Workspace as the creator sees it now: their role may have changed.
  return idempotentAnswer("status" in result && result.status === 200 ? { ...result, body: await describe(actor) } : result, "change", null);
});
