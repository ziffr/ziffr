// Widget Templates (GLOSSARY: Widget Template, Pack) as the places that offer them list them: the team's own, then each
// installed Pack's under the Pack's name.
import type { WidgetTemplate } from "@ziffr/core/types";

/** Parts the team's own Widget Templates from those installed Packs brought, one group to a Pack name, by name. */
export function widgetTemplatesByPack(templates: WidgetTemplate[]) {
  const names = [...new Set(templates.flatMap((t) => t.pack ?? []))].sort((a, b) => a.localeCompare(b));
  return {
    own: templates.filter((t) => !t.pack),
    packs: names.map((name) => ({ pack: name, title: `From the Starter Kit “${name}”`, items: templates.filter((t) => t.pack === name) })),
  };
}
