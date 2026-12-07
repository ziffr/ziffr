// The upgrade box (GLOSSARY: Billing Owner, Trial Workspace, Workspace Limit, Size): at the foot of the sidebar, and on
// a phone a row at the top of More. The layout gives it only to the person who may buy (core upgradeOffer); the button
// posts the same handover as "Change Size" in the Workspace's settings, which checks the person again.
import { CircleArrowUp } from "lucide-react";
import type { UpgradeOffer } from "@ziffr/core/upgrade-offer";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const words = (offer: UpgradeOffer) =>
  offer.kind === "trial"
    ? { title: "Free trial", line: offer.daysLeft === 0 ? "Ended" : `${offer.daysLeft} ${offer.daysLeft === 1 ? "day" : "days"} left`, filled: offer.used }
    : { title: "Free", line: `${offer.metrics} of ${offer.limit} ${offer.limit === 1 ? "Metric" : "Metrics"}`, filled: offer.limit > 0 ? Math.min(1, offer.metrics / offer.limit) : 1 };

/** The bar under the words: how much of the trial or of the limit is used; the words beside it say the same. */
function Bar({ filled, track = "bg-primary/20", fill = "bg-primary" }: { filled: number; track?: string; fill?: string }) {
  return <span aria-hidden className={cn("block h-1.5 overflow-hidden rounded-full", track)}><span className={cn("block h-full rounded-full", fill)} style={{ width: `${Math.round(filled * 100)}%` }} /></span>;
}

/** The form of "Change Size", with the box's own button. */
function Handover({ children }: { children: React.ReactNode }) {
  return (
    <form method="post" action="/settings/size/handover">
      <input type="hidden" name="to" value="size" />
      {children}
    </form>
  );
}

/** The box in the sidebar; shrunk to icons it is one button named Upgrade. */
export function SidebarUpgrade({ offer, collapsed }: { offer: UpgradeOffer; collapsed: boolean }) {
  const { title, line, filled } = words(offer);
  if (collapsed) {
    return (
      <Handover>
        <Button type="submit" variant="ghost" size="icon-sm" className="w-full hover:bg-sidebar-accent hover:text-sidebar-accent-foreground dark:hover:bg-sidebar-accent" aria-label={`Upgrade: ${title}, ${line}`} title={`Upgrade: ${title}, ${line}`}><CircleArrowUp aria-hidden /></Button>
      </Handover>
    );
  }
  return (
    // The sidebar is dark in both themes, where the page's primary is nearly its own colour: take the sidebar's pair.
    <div className="mb-1 flex flex-col gap-2 rounded-lg border border-sidebar-border bg-sidebar-accent p-2.5">
      <p className="leading-tight"><span className="block text-[13px] font-semibold">{title}</span><span className="block text-xs text-muted-foreground">{line}</span></p>
      <Bar filled={filled} track="bg-sidebar-foreground/20" fill="bg-sidebar-foreground" />
      <Handover><Button type="submit" size="sm" className="w-full bg-sidebar-foreground text-sidebar hover:bg-sidebar-foreground/90">Upgrade</Button></Handover>
    </div>
  );
}

/** The phone's row at the top of More: the words and a button of 44 px. */
export function PhoneUpgrade({ offer, className }: { offer: UpgradeOffer; className?: string }) {
  const { title, line, filled } = words(offer);
  return (
    <div className={cn("flex items-center gap-3 rounded-lg border border-primary/20 bg-primary/10 p-3", className)}>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="text-sm"><span className="font-semibold">{title}</span> <span className="text-muted-foreground">{line}</span></p>
        <Bar filled={filled} />
      </div>
      <Handover><Button type="submit" className="min-h-11">Upgrade</Button></Handover>
    </div>
  );
}
