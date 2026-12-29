// GET and PATCH (#3809): what a Total adds up, and changing that (scopes metrics:read and metrics:edit).
import { MetricChangeRefused } from "@ziffr/core/api-metrics";
import { changeTotalWithKey, getTotalWithKey } from "@ziffr/core/api-totals";
import { apiError, json, jsonBody, wordedRoute } from "@/lib/api";
import { calledFromMcp } from "@/lib/mcp-context";
import { ChangeTotal, Total } from "../../../schemas";

type Ctx = { params: Promise<{ slug: string }> };

/** A Total's definition. */
export const GET = wordedRoute<Ctx>("metrics:read", async (actor, _req, ctx) => json(Total.parse(await getTotalWithKey(actor, (await ctx.params).slug))));

/** Adds, ends and takes out Metrics of a Total, or chooses where its target comes from. */
export const PATCH = wordedRoute<Ctx>("metrics:edit", async (actor, req, ctx) => {
  const change = ChangeTotal.parse(await jsonBody(req));
  try {
    return json(Total.parse(await changeTotalWithKey(actor, (await ctx.params).slug, change, { assistant: calledFromMcp() })));
  } catch (e) {
    if (e instanceof MetricChangeRefused) return apiError("unprocessable", e.message);
    throw e;
  }
});
