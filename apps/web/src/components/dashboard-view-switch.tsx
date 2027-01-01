"use client";
// The switch above the Dashboards list (GLOSSARY: Dashboard): cards or a compact list. The choice is a cookie of this
// browser, not a setting of the person, and the server draws the page again with it.
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { LayoutGrid, List } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DASHBOARDS_VIEW_COOKIE, dashboardsViewOf, type DashboardsView } from "@/lib/layout-cookie";

const OPTIONS = [{ view: "cards", label: "Cards", Icon: LayoutGrid }, { view: "list", label: "List", Icon: List }] as const;

/** Cards or List; the one shown stays pressed, and pressing it again changes nothing. */
export function DashboardViewSwitch({ view }: { view: DashboardsView }) {
  const router = useRouter();
  const [shown, setShown] = useOptimistic(view);
  const [, start] = useTransition();
  const choose = (next: DashboardsView) => start(() => {
    try { document.cookie = `${DASHBOARDS_VIEW_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`; } catch { /* a blocked cookie only forgets it */ }
    setShown(next);
    router.refresh();
  });
  return (
    <ToggleGroup aria-label="View" value={[shown]} onValueChange={(v) => { if (v[0]) choose(dashboardsViewOf(v[0])); }} variant="outline" spacing={0}>
      {OPTIONS.map(({ view: v, label, Icon }) => (
        <ToggleGroupItem key={v} value={v} aria-label={label} title={label} className="max-md:size-11 pointer-coarse:size-11">
          <Icon aria-hidden />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
