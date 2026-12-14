"use client";
// Home's "Worth a look" (GLOSSARY: Home, Alert, Heads-up, Target Range): an icon, a sentence, Look, and Dismiss ("Not
// useful" for a Heads-up). It is not counted. It draws only what the core's `worthALook` returned; Dismiss and Not useful
// call the core through server actions that check everything again, and are left out for a visitor of the read-only demo.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bell, Lightbulb, Target } from "lucide-react";
import { toast } from "sonner";
import type { WorthItem } from "@ziffr/core/home-worth-a-look";
import { shown, unwrap } from "@/lib/action-error";
import { dismissWorthALook } from "@/app/worth-a-look-actions";
import { markHeadsUpNotUseful } from "@/app/heads-up-actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HeadsUpLook } from "@/components/heads-up-look";
import { JudgementLine } from "@/components/judgement-line";
import { cn } from "@/lib/utils";

const ICON = { target: Target, alert: Bell, "heads-up": Lightbulb } as const;

function Row({ item, readOnly, hide }: { item: WorthItem; readOnly: boolean; hide: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // The list keeps what it was given when it loaded, so a row that was said not wanted leaves at once.
  const [gone, setGone] = useState(false);
  const Icon = ICON[item.kind];
  const headsUp = item.kind === "heads-up";
  const dismiss = () => start(async () => {
    try {
      unwrap(await (headsUp ? markHeadsUpNotUseful(item.key) : dismissWorthALook(item.key)));
      setGone(true);
      router.refresh();
    } catch (e) { toast.error("Not saved", { description: shown(e) }); }
  });
  if (gone) return null;
  return (
    <li className={cn("flex flex-col gap-3 border-b px-4 py-3 last:border-0 sm:flex-row sm:items-center sm:gap-4", hide && "max-sm:hidden")}>
      <div className="flex min-w-0 flex-1 gap-3">
        <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 space-y-0.5">
          {item.title && <p className="line-clamp-2 font-medium [overflow-wrap:anywhere]">{item.title}</p>}
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{item.words}</p>
        </div>
      </div>
      <div className="flex gap-2 max-sm:[&>*]:flex-1">
        <HeadsUpLook href={item.look} phoneHref={item.phoneLook} className={cn(buttonVariants({ variant: "outline" }), "max-sm:h-11")}>
          Look<span className="sr-only">: {item.title || "this Heads-up"}</span>
        </HeadsUpLook>
        {!readOnly && (
          <Button type="button" variant="ghost" className="max-sm:h-11" disabled={pending} onClick={dismiss}>
            {headsUp ? "Not useful" : "Dismiss"}<span className="sr-only">: {item.title || "this Heads-up"}</span>
          </Button>
        )}
      </div>
    </li>
  );
}

/** The section: nothing is drawn when there is nothing worth a look. */
export function WorthALookSection({ items, readOnly }: { items: WorthItem[]; readOnly: boolean }) {
  // On a phone one item shows and the rest wait behind "more"; a wider screen shows them all.
  const [more, setMore] = useState(false);
  if (!items.length) return null;
  return (
    <section aria-labelledby="worth-a-look-heading" className="space-y-2 max-sm:order-4">
      <h2 id="worth-a-look-heading" className="text-base font-semibold">Worth a look</h2>
      <Card className="gap-0 py-0">
        <ul>{items.map((i, n) => <Row key={i.key} item={i} readOnly={readOnly} hide={n > 0 && !more} />)}</ul>
      </Card>
      {items.some((i) => i.kind === "heads-up") && <JudgementLine />}
      {items.length > 1 && !more && (
        <Button type="button" variant="ghost" className="h-11 sm:hidden" onClick={() => setMore(true)}>{items.length - 1} more</Button>
      )}
    </section>
  );
}
