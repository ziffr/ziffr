"use client";
// The phone sees only phone pages (spec 0055, #1919 part 4; GLOSSARY: Route Tier): one place that says whether the
// menus, the search and the command palette leave out Desktop-first pages for this viewer. The server decides first from
// the request's User-Agent (so the first paint is right and nothing flashes); the browser only adds a narrow touch
// screen, which is a phone asking for the desktop site. Usability, not access control: a list is shorter, nobody sees more
// or less data, and a computer lists everything.
import Link from "next/link";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { phoneByScreen, phoneHidesRoute, phoneMenu } from "@/lib/phone-block";

type Phone = { on: boolean; phone: boolean };
const PhoneContext = createContext<Phone>({ on: false, phone: false });

/** Provides the decision to everything below: `on` is the block's switch, `serverPhone` what the server made of the request. */
export function PhoneMenuProvider({ on, serverPhone, children }: { on: boolean; serverPhone: boolean; children: React.ReactNode }) {
  const [byScreen, setByScreen] = useState(false);
  useEffect(() => {
    if (!on) return;
    const coarse = window.matchMedia("(pointer: coarse)");
    const update = () => setByScreen(phoneByScreen(window.innerWidth, coarse.matches));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [on]);
  const value = useMemo(() => ({ on, phone: serverPhone || byScreen }), [on, serverPhone, byScreen]);
  return <PhoneContext.Provider value={value}>{children}</PhoneContext.Provider>;
}

/** The viewer's menu rules: `list` drops Desktop-first entries and puts phone-first ones ahead; `hides` tests one path. */
export function usePhoneMenu(): { active: boolean; hides: (path: string) => boolean; list: <T extends { href: string }>(items: readonly T[]) => T[] } {
  const { on, phone } = useContext(PhoneContext);
  return { active: on && phone, hides: (path) => phoneHidesRoute(path, phone, on), list: (items) => phoneMenu(items, phone, on) };
}

/** A link that a phone is not given when it leads to a Desktop-first page (spec 0055, #1937): with the block off, on a computer
 * or for any other page it is the plain link. Otherwise it is `instead` (default: nothing), or with `plain` the sentence "Open
 * this on a computer." so an explanation is never left pointing at nothing, and never a dead button. This changes what is
 * shown, never who may see anything: the same person reaches the same page on a computer. `full` makes it a plain anchor. */
export function PhoneAwareLink({ href, instead = null, plain = false, full = false, children, ...rest }: Omit<React.ComponentProps<typeof Link>, "href"> & { href: string; instead?: React.ReactNode; plain?: boolean; full?: boolean }) {
  const { hides } = usePhoneMenu();
  if (hides(href)) return plain ? <span className="text-sm text-muted-foreground">Open this on a computer.</span> : instead;
  if (full) {
    const { className, onClick } = rest;
     
    return <a href={href} className={className} onClick={onClick as React.MouseEventHandler<HTMLAnchorElement> | undefined}>{children}</a>;
  }
  return <Link href={href} {...rest}>{children}</Link>;
}
