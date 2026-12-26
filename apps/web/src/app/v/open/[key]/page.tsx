import type { Metadata } from "next";
import { snapshotTitle } from "@ziffr/core/snapshot-periods";
import { cookies } from "next/headers";
import { openViewLink } from "@/lib/view-links";
import { isNotAnOpen } from "@/lib/count-view";
import { PresentDashboard } from "@/components/present-dashboard";
import { oldDeckWords, oldSlidesFor } from "@ziffr/core/old-deck";
import { OldDeckWords } from "@/decks/old-deck-words";
import { DashboardReader } from "@/components/dashboard-reader";
import { formatDate } from "@ziffr/core/format";
import { themeLook } from "@ziffr/core/theme-look";
import { publicLook } from "@ziffr/core/brand-logo";
import { themeFor } from "@ziffr/core/themes";
import { workspaceToday } from "@ziffr/core/workspace-clock";
import { BrandBar } from "@/components/brand-bar";
import { NO_LINK, tokenFor, viewCookie } from "@/lib/view-address";
import { isDescribed } from "@ziffr/core/deck-form";
import { drawLinkDeck } from "@/decks/slides/made-drawing";
import { Presenter } from "@/app/decks/[id]/present/presenter";

// A View Link (GLOSSARY: View Link): no login, no viewer, nothing to act on. Never cached or indexed. The link leads
// here by way of /v/<token>; what lets this page show anything is the cookie set there, for this link alone.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ziffr", robots: { index: false, follow: false } };

/** What the page says instead of a link's numbers. */
function Words({ title, text }: { title: string; text: string }) {
  return (
    <div className="layout-public mt-24 p-6 text-center text-sm">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-muted-foreground">{text}</p>
    </div>
  );
}

/** The line above a link's numbers while its Workspace holds Demo Data. */
const demoLine = (
  <p role="status" className="shrink-0 border-b border-[var(--border)] bg-[var(--muted)] px-4 py-2 text-center text-sm font-semibold text-[var(--foreground)]">Demo data: some numbers here are made up, not real.</p>
);

const gone = <Words title="This link does not work any more" text="It may have expired or been revoked. Ask whoever sent it for a new one." />;

/** What an opened View Link shows. Expiry and revocation are asked on every load. */
export default async function ViewLinkPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (key === NO_LINK) return gone;
  const token = tokenFor(key, (await cookies()).get(viewCookie(key))?.value);
  if (!token) return <Words title="Open the link again" text="This page opens from the link you were sent, not from its own address. Open that link again; your browser needs to allow cookies." />;
  const view = await openViewLink(token, { count: !(await isNotAnOpen()) });
  if (!view) return gone;
  const banner = view.demoData ? demoLine : null;
  // A Snapshot says which period it keeps (spec 0013); anything else when its numbers are from.
  // The frame says whose numbers these are, in the dashboard's own Theme (ticket #542): its logo and accent, and the Workspace's name.
  // The logo goes as an address on this site, not inline, so the page stays light and the picture is cached.
  const look = view.workspaceId ? publicLook(view.workspaceId, themeLook(themeFor(view.data.themes, view.themeId), view.workspaceName ?? "")) : themeLook(undefined, view.workspaceName ?? "");
  // A dashboard draws no logo of its own; only a deck's slides do. Its Themes go without the inline picture.
  if (view.type === "dashboard") view.data = { ...view.data, themes: view.data.themes.map((t) => ({ ...t, slides: { ...t.slides, logo: null } })) };
  const note = view.snapshot ? `Snapshot of ${snapshotTitle({ ...view.snapshot, interim: view.snapshot.interim ?? false }, formatDate)}` : view.asOf ? `Numbers as of ${formatDate(view.asOf)}` : "";
  // A dashboard with an introduction was written to be read, and so is a Snapshot: they open in the Read view, top to
  // bottom, with only the cards and their numbers (spec 0013). Frozen links from when stories were their own thing keep theirs.
  const intro = view.intro || view.story?.intro || "";
  if (view.type === "dashboard" && (intro || view.snapshot)) return <>{banner}<div className="px-4 py-10"><BrandBar look={look} footer className="mx-auto mb-8 max-w-3xl" /><DashboardReader dashboard={{ id: view.id, name: view.name, intro, theme_id: view.themeId }} widgets={view.widgets ?? []} data={view.data} readOnly />{note && <p className="mx-auto mt-10 max-w-3xl text-xs text-muted-foreground">{note}</p>}</div></>;
  // A deck Ziffr made is drawn here, on the server (spec 0069): the browser gets the drawing of the slides the link
  // shows, not their data, and nothing to download.
  if (view.type === "deck" && isDescribed(view.document)) {
    const drawing = drawLinkDeck(view, await workspaceToday(view.workspaceId ?? "", new Date(view.asOf)));
    return drawing ? <Presenter name={view.name} drawing={drawing} start={0} note={note} banner={banner} /> : gone;
  }
  // A deck made with the old editor: the link lists its typed words. The core cut the document to what the link shows;
  // a frozen copy is cut again by the Metrics it carries. Only the words go to the browser.
  if (view.type === "deck") {
    const shows = new Set(view.data.metrics.map((m) => m.id));
    const slides = oldDeckWords(oldSlidesFor(view.document, (m) => shows.has(m), false).document);
    return <>{banner}<div className="mx-auto max-w-2xl px-4 py-10"><BrandBar look={look} footer className="mb-8" /><OldDeckWords name={view.name} slides={slides} />{note && <p className="mt-10 text-xs text-muted-foreground">{note}</p>}</div></>;
  }
  return (
    <PresentDashboard
      dashboard={{ id: view.id, name: view.name, theme_id: view.themeId }}
      data={view.data}
      widgets={view.widgets ?? []}
      start={0}
      publicNote={note}
      brand={look}
      banner={banner}
    />
  );
}
