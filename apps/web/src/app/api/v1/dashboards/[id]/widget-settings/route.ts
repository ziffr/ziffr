// /api/v1/dashboards/{id}/widget-settings (spec 0142; GLOSSARY: Widget). GET ?widget=: one widget's settings (scope
// dashboards:read). POST: add a widget with its settings, or change one (scope dashboards:write).
import { getWidgetSettingsWithKey, saveWidgetSettingsWithKey } from "@ziffr/core/api-widgets";
import { json, jsonBody, keyRoute, wordedRoute } from "@/lib/api";
import { build } from "@/lib/api-build";
import { calledFromMcp } from "@/lib/mcp-context";
import { ApiWidgetSettings, idParam, PutWidgetSettings } from "../../../schemas";

type Ctx = { params: Promise<{ id: string }> };

/** One widget's settings. */
export const GET = wordedRoute("dashboards:read", async (actor, req, ctx: Ctx) => {
  const id = idParam.parse((await ctx.params).id);
  const widget = idParam.parse(new URL(req.url).searchParams.get("widget"));
  return json(ApiWidgetSettings.parse(await getWidgetSettingsWithKey(actor, id, widget)));
});

/** Adds or changes one, within the key's daily limit of changes. */
export const POST = keyRoute("dashboards:write", async (actor, req, ctx: Ctx) => {
  const id = idParam.parse((await ctx.params).id);
  const input = PutWidgetSettings.parse(await jsonBody(req));
  const assistant = calledFromMcp();
  return build(actor, req, "change", "save_widget_settings", input, async () => ({ status: 200, body: ApiWidgetSettings.parse(await saveWidgetSettingsWithKey(actor, id, input, { assistant })) }));
});
