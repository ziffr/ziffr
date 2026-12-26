// Content (GLOSSARY: Content, Dashboard, Deck, Deck Template, Finding, Snapshot, View Link). How a row says its kind: one
// plain line icon and the kind's name as a small coloured label (the Dashboards cards use the icon too). Both show the kind only, never a value or a name.
import { Camera, LayoutDashboard, LayoutTemplate, Lightbulb, Link2, Presentation, type LucideIcon } from "lucide-react";
import type { ContentKind } from "@ziffr/core/content-list";
import { KIND_ONE } from "./params";

/** The icon of each kind. */
const ICONS: Record<ContentKind, LucideIcon> = { dashboard: LayoutDashboard, deck: Presentation, deck_template: LayoutTemplate, finding: Lightbulb, snapshot: Camera, view_link: Link2 };
/** The colour of each kind's label (appearance.css); never red or green, which mean on or off target. */
const COLOURS: Record<ContentKind, string> = {
  dashboard: "text-[var(--kind-dashboard)]", deck: "text-[var(--kind-deck)]", deck_template: "text-[var(--kind-deck-template)]",
  finding: "text-[var(--kind-finding)]", snapshot: "text-[var(--kind-snapshot)]", view_link: "text-[var(--kind-view-link)]",
};

/** The kind's icon, grey in a Content row (the label beside it has the colour) or in the kind's colour where no label
 * follows (`coloured`, the Dashboards cards). Decoration only: the words beside it or the page say the kind. */
export function KindIcon({ kind, coloured }: { kind: ContentKind; coloured?: boolean }) {
  const Icon = ICONS[kind];
  return <Icon aria-hidden focusable="false" strokeWidth={1.75} className={`size-5 shrink-0 ${coloured ? `mt-0.5 ${COLOURS[kind]}` : "text-muted-foreground"}`} />;
}

/** The kind's name in its colour, with a thin border of the same colour, on a ground of its own so any Theme reads. */
export function KindLabel({ kind }: { kind: ContentKind }) {
  return <span className={`inline-block rounded-md border border-current/40 bg-[var(--kind-ground)] px-1.5 font-medium leading-4 ${COLOURS[kind]}`}>{KIND_ONE[kind]}</span>;
}
