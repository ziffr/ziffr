"use client";
// The buttons "Set up Ziffr operations" and "Set up Workspace usage" (#2348; GLOSSARY: Usage Feed, Starter Kit): one
// press makes the Metrics and the dashboard and fills them; once done it shows the dashboard instead.
import Link from "next/link";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import type { UsageCard } from "@ziffr/core/usage-set-up";
import { setUpUsageFigures } from "./actions";

const WORDS = {
  operations: { title: "Ziffr operations", button: "Set up Ziffr operations", about: "Metrics and a dashboard about this whole Installation: counts of Workspaces, people and use, never what a Workspace holds." },
  workspace: { title: "Workspace usage", button: "Set up Workspace usage", about: "Metrics and a dashboard about this Workspace: the counts of what you can see in it." },
} as const;

/** One of the two, as set up or with its button. */
export function UsageSetUp({ card }: { card: UsageCard }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const words = WORDS[card.kind];
  const press = () => start(async () => {
    const r = await setUpUsageFigures(card.kind);
    if ("error" in r) { toast.error("Not set up", { description: r.error }); return; }
    if (!card.done) toast.success(`${words.title} is set up.`);
    if (r.dashboardId) router.push(`/dashboards/${r.dashboardId}`); else router.refresh();
  });
  return (
    <SettingsSection title={words.title} description={words.about}>
      {card.done ? (
        <div className="text-sm">
          <p>Set up in {card.workspaceName ?? "another Installation Admin\u2019s Workspace"} and filled every night.</p>
          {card.done.dashboardId !== null && (card.elsewhere
            // In another Workspace: the press sets nothing up, it opens that Workspace and its dashboard.
            ? <Button type="button" variant="outline" className="mt-2 min-h-11 md:min-h-0" disabled={pending} onClick={press}>Open the dashboard</Button>
            : <Link href={`/dashboards/${card.done.dashboardId}`} className="inline-flex min-h-11 items-center font-medium underline underline-offset-2">Open the dashboard</Link>)}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="max-w-[62ch] text-sm text-muted-foreground">It goes into {card.kind === "operations" ? "your own Workspace Your Ziffr, made for it and not counted in your Workspace limit" : card.workspaceName}, with the last 30 days where counted, and is filled every night after that. Only you see it until you share it. Nothing is sent to anyone.</p>
          <Button type="button" className="min-h-11 md:min-h-0" disabled={pending} onClick={press}>{pending ? "Setting up…" : words.button}</Button>
        </div>
      )}
    </SettingsSection>
  );
}
