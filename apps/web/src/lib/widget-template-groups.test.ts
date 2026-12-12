import { expect, test } from "vitest";
import type { WidgetTemplate } from "@ziffr/core/types";
import { widgetTemplatesByPack } from "./widget-template-groups";

const t = (id: number, pack?: string) => ({ id, ...(pack ? { pack } : {}) }) as WidgetTemplate;

test("a Pack's Widget Templates are listed under its name, apart from the team's", () => {
  const { own, packs } = widgetTemplatesByPack([t(1), t(2, "Sales"), t(3, "Finance"), t(4, "Sales")]);
  expect(own.map((x) => x.id)).toEqual([1]);
  expect(packs.map((p) => [p.title, p.items.map((x) => x.id)])).toEqual([["From the Starter Kit “Finance”", [3]], ["From the Starter Kit “Sales”", [2, 4]]]);
});
