"use client";
// The toolbar of a Metric's page (GLOSSARY: Metric, Submitter, Alert, Archived Metric): Record a value is the one main
// button for someone who submits it, Edit (for who may change it) and Share sit beside it, and everything else is in
// the ⋯ menu, so the page does not show eight equal buttons (ticket #521). On a phone Edit is in the menu too. The dialogs and slide-overs the menu opens live here, so they outlive it.
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePhoneMenu } from "@/components/phone-menu";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Bell, ChartColumn, Copy, History, LayoutDashboard, PencilLine, Pin, PinOff, Rocket, Send, Trash2 } from "lucide-react";
import { createDashboardNamed } from "@/app/canvas-actions";
import { placeWidgetAsking } from "@/lib/place-consenting";
import { told } from "@/lib/action-toast";
import { AlertMe, type WebhookChoice } from "@/components/alerts";
import { DeleteMetrics } from "@/components/delete-metrics";
import { usePanel } from "@/lib/panel-param";
import { useMedia } from "@/lib/use-media";
import { Button, buttonVariants } from "@/components/ui/button";
import { EDIT_HREF } from "./edit-panel";
import { ObjectToolbar, type ObjectToolbarProps, type MenuEntry } from "@/components/object-toolbar";
import { askNow } from "./ask-now";
import { AssistantPrompt } from "./assistant-prompt";
import { ArchiveMetric, useBringBack, type CountingTotal } from "./archive-metric";
import { OPEN_METRIC_DIALOG } from "./settings-danger";
import { FillPast } from "./fill-past";
import { RecordSheet, RecordValue, type ByHand, type RecordOffer } from "./record-value";
import { UploadNewFile } from "./fed";
import { pinMetric, unpinMetric } from "@/app/metric-pin-actions";
import type { AlertChoices, MyAlert } from "@ziffr/core/alerts";
import type { Period } from "@ziffr/core/types";

/** What the menu offers this person, decided on the server from what they may do. */
export type MetricToolbarProps = Pick<ObjectToolbarProps, "id" | "people" | "share"> & {
  metric: { id: number; name: string; slug: string; description: string; calculationNote?: string | null; unit: string; period: Period };
  /** This Installation's MCP address, or null where it serves none: named in the text for an assistant. */
  mcp: string | null;
  /** Whether it is pinned to their Home; null where they have no pin to set (a Guest, the demo, an archived Metric, or a Rating where the plan has no Goals). */
  pinned?: boolean | null;
  /** Set when they submit the Metric: the form behind Record a value. */
  record: RecordOffer | null;
  /** Set instead of `record` where the values normally come from a file or a system: correcting one by hand is in the menu. */
  byHand?: { offer: RecordOffer; words: ByHand } | null;
  /** Where a system's numbers are looked at: set for an Owner or Admin of a Metric a Feed sends. */
  feed?: string | null;
  /** Where the next file is taken, for a Metric fed by a spreadsheet file. */
  upload?: string | null;
  askable: boolean;
  /** Their Workspace Role: "Who can see this" is offered to the Metric Owner (who alone gets `share`) and the Workspace Owners; the core decides again when asked. */
  role: string | undefined;
  /** Whether they may change its description: its owner and Editors. The core checks again on saving. */
  canEdit: boolean;
  alert: { mine: MyAlert[]; choices: AlertChoices; webhooks: WebhookChoice[] } | null;
  canDuplicate: boolean;
  /** Whether they may paste or upload values for it: it takes the web form and they submit it. */
  canPaste: boolean;
  /** The demo has no Feeds. */
  demo: boolean;
  dashboards: { id: number; name: string }[];
  /** Whether they may make a dashboard (not a Guest): then "Add to dashboard" also offers a new one. */
  canCreateDashboard: boolean;
  /** `totals` are the Totals that count it from now on and that they may change: archiving asks up to when. */
  archive: { allowed: boolean; archived: boolean; totals?: CountingTotal[] };
  canDelete: boolean;
  /** Where Promote leads, for an Owner with another Workspace to promote to. */
  promote?: string | null;
};

/** The Analysis Canvas with this Metric on it as the one to explain (the canvas checks that the person sees it). */
const ANALYZE_HREF = (slug: string) => `/analyze?metric=${encodeURIComponent(slug)}`;

/** Owners and Admins set up Feeds, never in the demo: only they are offered the way to another system. */
function setsUpFeeds(p: { role: string | undefined; demo: boolean }): boolean {
  return !p.demo && (p.role === "owner" || p.role === "admin");
}

/** The Metric page's toolbar: Record a value, Share and a ⋯ menu with the rest. */
export function MetricToolbar(p: MetricToolbarProps) {
  const router = useRouter();
  const [open, setOpen] = useState<"archive" | "delete" | "assistant" | "fill" | "hand" | null>(null);
  const [, setAlertOpen] = usePanel("alert");
  const bringBack = useBringBack(p.metric.id, p.metric.name);
  // A phone's header has no room for another button, so Edit is a menu entry there.
  const phone = useMedia("(max-width: 639px)");
  // Analyze and Duplicate lead to Desktop-first pages, which a phone is not offered (#1937).
  const { hides } = usePhoneMenu();
  // Opened from a menu item: wait until the menu has closed and returned focus.
  // The Settings tab asks for the same dialogs: Archive, Delete and "Correct a value".
  useEffect(() => {
    const on = (e: Event) => { const which = (e as CustomEvent<string>).detail; if (which === "archive" || which === "delete" || which === "hand") setOpen(which); };
    window.addEventListener(OPEN_METRIC_DIALOG, on);
    return () => window.removeEventListener(OPEN_METRIC_DIALOG, on);
  }, []);
  const pinned = p.pinned ?? null;
  // An assistant or a system sends without naming for whom, so they are offered only to someone recording for themself (or one person).
  const may = p.record ?? p.byHand?.offer ?? null;
  const ownRecord = Boolean(may) && !may?.forWhom;
  const [pinning, setPinning] = useState(false);
  async function flipPin() {
    setPinning(true);
    if (!told(await (pinned ? unpinMetric : pinMetric)(p.metric.id), pinned ? "Not unpinned" : "Not pinned")) {
      toast.success(pinned ? "Unpinned from Home" : "Pinned to Home");
      router.refresh();
    }
    setPinning(false);
  }
  const show = (o: "archive" | "delete" | "assistant" | "fill") => () => { setTimeout(() => setOpen(o), 0); };
  const promote = p.promote;
  const menu: MenuEntry[] = [
    ...(p.byHand ? [{ label: "Correct a value by hand", icon: <PencilLine aria-hidden />, onSelect: () => { setTimeout(() => setOpen("hand"), 0); } }] : []),
    ...(promote ? [{ label: "Promote…", icon: <Rocket aria-hidden />, onSelect: () => router.push(promote) }] : []),
    ...(p.canEdit && phone ? [{ label: "Edit", icon: <PencilLine aria-hidden />, onSelect: () => router.push(EDIT_HREF, { scroll: false }) }] : []),
    // On a computer Analyze is a button of its own; the menu has it for the phone only.
    ...(phone && !hides("/analyze") ? [{ label: "Analyze", icon: <ChartColumn aria-hidden />, onSelect: () => router.push(ANALYZE_HREF(p.metric.slug)) }] : []),
    ...(pinned !== null && phone ? [{ label: pinned ? "Unpin from Home" : "Pin to Home", icon: pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />, onSelect: () => { void flipPin(); } }] : []),
    ...(p.askable ? [{ label: "Ask me now", icon: <Send aria-hidden />, onSelect: () => { void askNow(p.metric.id); } }] : []),
    ...(p.alert ? [{ label: "Alert me…", icon: <Bell aria-hidden />, onSelect: () => { setTimeout(() => setAlertOpen(true), 0); } }] : []),
    // For someone who submits the Metric: every way to bring its past values in, in one place (paste, template, assistant, system).
    ...(ownRecord || p.canPaste ? [{ label: "Fill past periods…", icon: <History aria-hidden />, onSelect: show("fill") }] : []),
    // Duplicating creates a Metric, which Guests may not; a Derived Metric's formula does not carry over.
    ...(p.canDuplicate ? [{ label: "Duplicate", icon: <Copy aria-hidden />, onSelect: () => router.push(`/metrics/new?copy=${p.metric.id}`) }] : []),
    ...(p.dashboards.length || p.canCreateDashboard ? [{ label: "Add to dashboard", icon: <LayoutDashboard aria-hidden />, sub: [
      ...p.dashboards.map((d) => ({ key: d.id, label: d.name, onSelect: () => { void addTo(d); } })),
      ...(p.canCreateDashboard ? [{ key: "new", label: "New dashboard with this Metric", separated: p.dashboards.length > 0, onSelect: () => { void addToNew(); } }] : []),
    ] }] : []),
    ...(p.archive.allowed ? [p.archive.archived
      ? { label: "Bring back", icon: <ArchiveRestore aria-hidden />, onSelect: bringBack, separated: true }
      : { label: "Archive…", icon: <Archive aria-hidden />, onSelect: show("archive"), separated: true }] : []),
    ...(p.canDelete ? [{ label: "Delete…", icon: <Trash2 aria-hidden />, onSelect: show("delete"), danger: true }] : []),
  ];
  async function addTo(d: { id: number; name: string }) {
    if (told(await placeWidgetAsking(d.id, { type: "metric", id: p.metric.id }), "Not added")) return;
    toast.success(`Added to ${d.name}`);
  }
  /** Makes a dashboard named for the Metric, puts the Metric on it and opens it (its name and widgets can be changed there). */
  async function addToNew() {
    const made = await createDashboardNamed(p.metric.name);
    if (told(made, "No dashboard was made")) return;
    const id = made as number;
    // If only the adding failed the dashboard exists: open it, so it is not lost.
    if (told(await placeWidgetAsking(id, { type: "metric", id: p.metric.id }), "The dashboard was made, but the Metric was not added")) { router.push(`/dashboards/${id}`); return; }
    toast.success(`Made the dashboard “${p.metric.name}”`);
    router.push(`/dashboards/${id}`);
  }
  return (
    <>
      <ObjectToolbar type="metric" hideWho={!p.share && p.role !== "owner"} id={p.id} people={p.people} share={p.share} menu={menu} lead={p.upload ? <span className="max-md:hidden"><UploadNewFile href={p.upload} /></span> : p.feed ? <Link href={p.feed} className={buttonVariants({ className: "max-md:hidden" })}>See the Feed</Link> : p.record ? <span className="max-md:hidden"><RecordValue offer={p.record} /></span> : undefined}>
        {pinned !== null && <Button type="button" variant="outline" className="max-sm:hidden" disabled={pinning} onClick={() => { void flipPin(); }}>{pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />} {pinned ? "Unpin from Home" : "Pin to Home"}</Button>}
        <Link href={ANALYZE_HREF(p.metric.slug)} className={buttonVariants({ variant: "outline", className: "max-sm:hidden" })}><ChartColumn aria-hidden /> Analyze</Link>
        {p.canEdit && <Link href={EDIT_HREF} scroll={false} className={buttonVariants({ variant: "outline", className: "max-sm:hidden" })}><PencilLine aria-hidden /> Edit</Link>}
      </ObjectToolbar>
      {(ownRecord || p.canPaste) && <FillPast metric={p.metric} ways={{ paste: p.canPaste, assistant: ownRecord, system: ownRecord && setsUpFeeds(p) }} open={open === "fill"} onOpenChange={(o) => setOpen(o ? "fill" : null)} onAssistant={show("assistant")} />}
      {ownRecord && <AssistantPrompt metric={{ ...p.metric, mcpUrl: p.mcp }} open={open === "assistant"} onOpenChange={(o) => setOpen(o ? "assistant" : null)} />}
      {p.byHand && <RecordSheet offer={p.byHand.offer} hand={p.byHand.words} open={open === "hand"} onOpenChange={(o) => setOpen(o ? "hand" : null)} />}
      {p.alert && <AlertMe metric={p.metric} mine={p.alert.mine} choices={p.alert.choices} webhooks={p.alert.webhooks} controlled />}
      {p.archive.allowed && !p.archive.archived && <ArchiveMetric metricId={p.metric.id} slug={p.metric.slug} name={p.metric.name} totals={p.archive.totals} open={open === "archive"} onOpenChange={(o) => setOpen(o ? "archive" : null)} />}
      {p.canDelete && (
        <DeleteMetrics ids={[p.metric.id]} open={open === "delete"} onOpenChange={(o) => setOpen((was) => (o ? "delete" : was === "delete" ? null : was))} onDeleted={() => router.push("/metrics")}
          onArchive={p.archive.allowed && !p.archive.archived ? show("archive") : undefined} />
      )}
    </>
  );
}
