// GET, POST and DELETE /api/v1/away (GLOSSARY: Away, Stand-in): the key creator's own Away dates, read, set and cleared.
// Self only: nothing here takes a person. Reading needs actions:read, changing away:write, a scope of its own (never ticked by default),
// because Away decides who is asked. The core (away.ts) checks the dates and the Workspace; this only shapes the answer.
import { AwayRefused, clearMyAway, myAway, setMyAway, type AwayChange, type AwayRange } from "@ziffr/core/away";
import { workspaceToday } from "@ziffr/core/workspace-clock";
import { ApiError, json, keyRoute, jsonBody } from "@/lib/api";
import { AwayAnswer, AwayChanged, SetAway } from "../schemas";

const range = (r: AwayRange) => (r ? { start: r.starts, end: r.ends } : null);
const changed = (c: AwayChange) => json(AwayChanged.parse({ away: range(c.away), previous: range(c.previous), with_stand_in: c.covered, without_stand_in: c.uncovered }));

/** The key creator's Away dates, and today in the workspace's time zone. */
export const GET = keyRoute("actions:read", async (actor) => json(AwayAnswer.parse({ away: range(await myAway(actor)), today: await workspaceToday(actor.workspaceId) })));

/** Sets the key creator's Away dates, replacing any set before. */
export const POST = keyRoute("away:write", async (actor, req) => {
  const { start, end } = SetAway.parse(await jsonBody(req));
  try {
    return changed(await setMyAway(actor, start, end));
  } catch (e) {
    if (e instanceof AwayRefused) throw new ApiError("invalid_request", e.message);
    throw e;
  }
});

/** Clears the key creator's Away dates. */
export const DELETE = keyRoute("away:write", async (actor) => changed(await clearMyAway(actor)));
