"use client";
// The sidebar of the Starter Kits list (GLOSSARY: Starter Kit): there the sidebar's usual menu gives way to the search,
// the views and the filters of the page. The page draws them itself and they are portalled into these places, so their
// state stays with the page. A sidebar shrunk to icons, and a phone (no sidebar), leave them on the page.
import { createContext, useContext, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

/** The places of the sidebar the page fills. */
export type KitPlace = "search" | "views" | "filters";
type Places = { at: Record<KitPlace, HTMLElement | null>; set: Record<KitPlace, (el: HTMLElement | null) => void> };
const Context = createContext<Places | null>(null);

/** Whether what stands here is the view on screen: a view kept mounted but hidden puts nothing outside itself. */
export const KitPane = createContext(true);

/** Holds the places, for the sidebar that draws them and the page that fills them. */
export function KitSidebarProvider({ children }: { children: React.ReactNode }) {
  const [search, setSearch] = useState<HTMLElement | null>(null);
  const [views, setViews] = useState<HTMLElement | null>(null);
  const [filters, setFilters] = useState<HTMLElement | null>(null);
  return <Context.Provider value={{ at: { search, views, filters }, set: { search: setSearch, views: setViews, filters: setFilters } }}>{children}</Context.Provider>;
}

/** The sidebar's content on the Starter Kits list: the way back, and the places the page fills. */
export function KitSidebarMenu({ back, label }: { back: string; label: string }) {
  const set = useContext(Context)?.set;
  return (
    <div className="flex flex-col gap-3">
      <Link href={back} className="flex min-h-9 items-center gap-1 self-start rounded-md px-1 text-[13px] underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring pointer-coarse:min-h-11">
        <ChevronLeft aria-hidden className="size-4" /> {label}
      </Link>
      <div ref={set?.search} />
      <div ref={set?.views} />
      <div ref={set?.filters} />
    </div>
  );
}

/** The sidebar's place of that name, or null where the sidebar has none. */
export function useKitPlace(place: KitPlace): HTMLElement | null {
  return useContext(Context)?.at[place] ?? null;
}

/** Puts its children into the sidebar's place, for the view on screen. */
export function InSidebar({ place, children }: { place: KitPlace; children: React.ReactNode }) {
  const el = useKitPlace(place);
  const active = useContext(KitPane);
  return el && active ? createPortal(children, el) : null;
}
