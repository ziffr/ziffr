import { redirect } from "next/navigation";
import { currentActor, viewerId } from "@/lib/viewer";
import { workspaceName } from "@ziffr/core/workspace-settings";
import { getCanvasData } from "@/lib/access";
import { PageHeader } from "@/components/page-header";
import { standardTheme } from "@ziffr/core/standard-themes";
import { ThemesScreen } from "./screen";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import Link from "next/link";

export default async function ThemesPage({ searchParams }: { searchParams: Promise<{ id?: string; standard?: string; flavour?: string }> }) {
  const sp = await searchParams;
  const actor = await currentActor();
  // A Guest sees only what is shared with them: the menus offer them no Workspace pages, so the page refuses them too.
  if (actor.role === "guest") redirect("/metrics");
  // Two flavours of the editor: the Theme (content) and the App Look (Ziffr's own screens), chosen separately (spec 0121).
  const appLookFlavour = sp.flavour === "app-look";
  const tab = (on: boolean) => cn("inline-flex min-h-11 items-center rounded-[var(--radius-control)] border px-3 text-sm font-medium md:min-h-9", on ? "border-foreground bg-card" : "border-border text-muted-foreground");
  const flavours = (
    <nav aria-label="What to edit" className="mb-3 flex flex-wrap gap-2">
      <Link href="/themes" aria-current={appLookFlavour ? undefined : "page"} className={tab(!appLookFlavour)}>App Content</Link>
      <Link href="/themes?flavour=app-look" aria-current={appLookFlavour ? "page" : undefined} className={tab(appLookFlavour)}>App Look</Link>
    </nav>
  );
  if (appLookFlavour) {
    return (
      <>
        <PageHeader title="Look" sub="The App Look dresses Ziffr's own screens for everyone in the Workspace who has not chosen Ziffr's look. App Content dresses what Ziffr draws for others." />
        {flavours}
        <div className="layout-reading flex flex-col gap-3">
          <p className="text-sm">Pick a screen to start from. The look opens in a panel over it, and the whole page wears every change as you make it.</p>
          {!actor.key && (actor.role === "owner" || actor.role === "admin")
            ? <div className="flex flex-wrap gap-2">{[["/metrics", "Metrics"], ["/dashboards", "Dashboards"], ["/settings/appearance", "Appearance"]].map(([href, label]) => <Link key={href} href={`${href}?edit-look=1`} className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}>Start on {label}</Link>)}</div>
            : <p className="text-sm text-muted-foreground">Only Owners and Admins change the Workspace&apos;s look.</p>}
        </div>
      </>
    );
  }
  // The preview draws the first three Metrics only.
  const data = await getCanvasData(await viewerId(), (visible) => visible.slice(0, 3).map((m) => m.id));
  // A standard Theme is looked at before it is added: it is drawn from Ziffr's own list, never from a row.
  const std = standardTheme(sp.standard);
  const current = std
    ? { id: 0, owner_id: "", name: std.name, tokens: std.tokens, slides: std.slides, is_default: false, updated_at: "" }
    : data.themes.find((t) => t.id === Number(sp.id)) ?? data.themes.find((t) => t.is_default) ?? data.themes[0];
  return (
    <>
      <PageHeader title="App Content" sub="The look of every dashboard and deck: colours, fonts and cards. The team default applies everywhere a dashboard or deck has not picked another, and dresses the emails, the form link and View Links." />
      {flavours}
      {current ? <ThemesScreen key={`${std?.key ?? current.id}-${current.updated_at}`} data={data} current={current} standardKey={std?.key ?? null} workspaceName={await workspaceName(actor)} /> : <p className="text-sm text-muted-foreground">No App Content yet.</p>}
    </>
  );
}
