"use client";
// The two tabs of Appearance: App and Content. The tab is in the address (`?tab=`), so a link and a reload keep it.
// Every panel stays mounted, so switching tabs loses no unsaved change.
import { Fragment, useEffect, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type AppearanceTab = "app" | "content";
const LABELS: Record<AppearanceTab, string> = { app: "App", content: "Content" };

/** The tab bar and its panels. `panels` holds what this person may see; a tab without a panel is not offered. `own` is what
 * a tab changes for this person alone, drawn above the line saying what the rest changes. */
export function AppearanceTabs({ initial, panels }: { initial: AppearanceTab; panels: Partial<Record<AppearanceTab, { own?: React.ReactNode; changes: string; body: React.ReactNode }>> }) {
  const has = (t: AppearanceTab) => (panels[t] ? t : "content");
  const [tab, setTab] = useState<AppearanceTab>(has(initial));
  // A link to another App Content, or to another tab, arrives as a new `initial`.
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) { setSeen(initial); setTab(has(initial)); }
  // Older links name the section with a fragment, which the server never sees.
  const hasContent = Boolean(panels.content);
  useEffect(() => { if (window.location.hash === "#app-content" && hasContent) setTab("content"); }, [hasContent]);
  const pick = (next: AppearanceTab) => {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    url.searchParams.delete("edit-look");
    url.hash = "";
    window.history.replaceState(window.history.state, "", url);
  };
  const ids = (Object.keys(LABELS) as AppearanceTab[]).filter((t) => panels[t]);
  return (
    <Tabs value={tab} onValueChange={(v) => pick(v as AppearanceTab)} className="min-w-0 gap-3">
      <TabsList variant="line" aria-label="Appearance" className="w-full justify-start border-b border-border pb-1">
        {ids.map((t) => <TabsTrigger key={t} value={t} className="flex-none px-4 max-md:min-h-11">{LABELS[t]}</TabsTrigger>)}
      </TabsList>
      {ids.map((t) => (
        <TabsContent key={t} value={t} keepMounted className="flex min-w-0 flex-col gap-3 data-[hidden]:hidden [&[hidden]]:hidden">
          <Fragment key="own">{panels[t]!.own}</Fragment>
          <p className="text-sm text-muted-foreground">This changes: {panels[t]!.changes}</p>
          {/* A key of its own: React asks one of an element that the server hands over beside another child. */}
          <Fragment key="body">{panels[t]!.body}</Fragment>
        </TabsContent>
      ))}
    </Tabs>
  );
}
