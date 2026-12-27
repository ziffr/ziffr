// The app-wide trail and Back button above every page (GLOSSARY: Route Tier lists the pages). The trail comes from the address;
// pages with a name in the address (a deck, a Metric) tell it their title through the page header (`TrailName`). Back goes to the
// page the person came from, or, when they opened this page first, one step up the trail.
"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { openedFrom } from "@/lib/page-views";
import { parentOf, trailFor, type Nav } from "@/lib/trail";

type Names = { names: Record<string, string>; tell: (address: string, name: string) => void };
const NamesContext = createContext<Names>({ names: {}, tell: () => {} });

/** Holds the names pages have told the trail, by address, for the visit. */
export function TrailProvider({ children }: { children: React.ReactNode }) {
  const [names, setNames] = useState<Record<string, string>>({});
  const tell = (address: string, name: string) => setNames((n) => (n[address] === name ? n : { ...n, [address]: name }));
  return <NamesContext.Provider value={{ names, tell }}>{children}</NamesContext.Provider>;
}

/** Draws nothing: tells the trail the title of the page that is open (the page header does this for a plain-text title). */
export function TrailName({ name }: { name: string }) {
  const path = usePathname();
  const { tell } = useContext(NamesContext);
  useEffect(() => { tell(path, name); }, [path, name]); // eslint-disable-line react-hooks/exhaustive-deps -- `tell` only sets state
  return null;
}

/** Counts the pages opened inside the app during this visit, so Back knows whether there is an earlier one. */
function useOpenedHere(path: string) {
  const first = useRef(path);
  const moved = useRef(false);
  if (path !== first.current) moved.current = true;
  return moved;
}

/** The shared Back button: the page the person came from; one step up the trail when this page was the first they opened. */
function BackButton({ className, nav }: { className?: string; nav?: Nav }) {
  const path = usePathname();
  const router = useRouter();
  const moved = useOpenedHere(path);
  const goBack = () => {
    const sameSite = typeof document !== "undefined" && openedFrom(document).startsWith(window.location.origin);
    if (moved.current || sameSite) router.back();
    else router.push(parentOf(path, nav));
  };
  return (
    <Button type="button" variant="ghost" size="sm" onClick={goBack} className={`-ml-2 min-h-11 gap-1 text-muted-foreground hover:text-foreground md:min-h-8 ${className ?? ""}`}>
      <ArrowLeft aria-hidden className="size-4" /> Back
    </Button>
  );
}

/** Back, then the path from the root to this page; nothing on the root page. */
export function PageTrail({ nav }: { nav?: Nav }) {
  const path = usePathname();
  const { names } = useContext(NamesContext);
  const steps = trailFor(path, names, nav);
  if (steps.length === 0) return null;
  return (
    <div className="mb-2 flex items-center gap-x-3">
      <BackButton className="shrink-0" nav={nav} />
      {/* A rule between them: Back is a button, not the first step of the path. */}
      <Breadcrumb className="min-w-0 border-l border-border pl-3">
        <BreadcrumbList>
          {steps.map((s, i) => (
            <Fragment2 key={`${i}-${s.label}`} first={i === 0}>
              {s.href ? <BreadcrumbItem><BreadcrumbLink render={<Link href={s.href} />}>{s.label}</BreadcrumbLink></BreadcrumbItem>
                : i === steps.length - 1 ? <BreadcrumbItem><BreadcrumbPage>{s.label}</BreadcrumbPage></BreadcrumbItem>
                : <BreadcrumbItem><span>{s.label}</span></BreadcrumbItem>}
            </Fragment2>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
    </div>
  );
}

/** A step with the mark before it (not before the first). */
function Fragment2({ first, children }: { first: boolean; children: React.ReactNode }) {
  return <>{!first && <BreadcrumbSeparator />}{children}</>;
}
