"use client";
// Asking before a Metric is put where more people will see it (GLOSSARY: Dashboard, Deck, Guest; #2949). One dialog for the
// whole app: `askReveal` opens it and answers whether the person said Add; `RevealHost` is mounted once in the layout.
// The core decides who would newly see the Metric and refuses without a confirmation; this only says it in plain words.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { RevealAsk } from "@ziffr/core/reveal-consent";

type Pending = { ask: RevealAsk; resolve: (ok: boolean) => void };
let open: ((p: Pending) => void) | null = null;

/** Opens the question and answers true when the person says Add. Without a mounted host nothing is added. */
export function askReveal(ask: RevealAsk): Promise<boolean> {
  return new Promise((resolve) => (open ? open({ ask, resolve }) : resolve(false)));
}

/** The words of the question: how many people, who the editor may see, the owner, a Guest among them. Pure, for the test. */
export function revealWords(a: RevealAsk): string {
  const what = a.metrics === 1 ? "this Metric" : "these Metrics";
  const named = [...a.names];
  const others = a.count - named.length - (a.owner ? 1 : 0);
  const list = [...named, ...(others > 0 && (named.length > 0 || a.owner) ? [`${others} more`] : [])].join(", ");
  const owner = a.owner ? `including ${a.owner}, the owner` : "";
  const guest = a.guests > 0 ? (a.guests === 1 ? "One of them is a Guest." : `${a.guests} of them are Guests.`) : "";
  const who = [list, owner].filter(Boolean).join(", ");
  return `${a.count} ${a.count === 1 ? "person" : "people"} will also see ${what}${who ? `: ${who}` : ""}. ${guest} Add it?`.replace("  ", " ").replace(". . ", ". ");
}

/** Mounted once: shows the question asked by `askReveal`. */
export function RevealHost() {
  const [req, setReq] = useState<Pending | null>(null);
  useEffect(() => { open = setReq; return () => { open = null; }; }, []);
  const answer = (ok: boolean) => { req?.resolve(ok); setReq(null); };
  if (!req) return null;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) answer(false); }}>
      <DialogContent role="alertdialog" showCloseButton={false} className="sm:max-w-md">
        <DialogHeader className="min-w-0 break-words">
          <DialogTitle>Show this to more people?</DialogTitle>
          <DialogDescription>{revealWords(req.ask)}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" autoFocus className="max-sm:h-11" onClick={() => answer(false)}>Cancel</Button>
          <Button type="button" className="max-sm:h-11" onClick={() => answer(true)}>Add</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
