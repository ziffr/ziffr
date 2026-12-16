// One page for everything about appearance (GLOSSARY: Appearance, App Look, App Content): your own Look, the Workspace's
// App Look (Ziffr's own screens) and App Content (dashboards, decks, Snapshots, emails, View Links), in that order.
// Look is yours alone; the other two are the Workspace's, so a Guest sees only the first.
import { currentActor, viewerId } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { appearanceFor } from "@/lib/appearance";
import { getCanvasData } from "@/lib/access";
import { FormPage } from "@/components/page-templates";
import { appLookOffers } from "@ziffr/core/app-look-choice";
import { workspaceName } from "@ziffr/core/workspace-settings";
import { standardTheme } from "@ziffr/core/standard-themes";
import { AppearanceForm } from "./form";
import { AppLookChoiceSection } from "./look-choice";
import { ThemesScreen } from "@/app/themes/screen";

export default async function AppearancePage({ searchParams }: { searchParams: Promise<{ id?: string; standard?: string }> }) {
  const sp = await searchParams;
  const demo = await isDemo();
  const actor = await currentActor();
  const current = await appearanceFor(actor, demo);
  // A Guest wears the Workspace's look and has no choice to make; Owners and Admins may edit the Workspace's.
  const guest = actor.role === "guest";
  const offers = guest || actor.key ? null : await appLookOffers(actor);
  // App Content is the Workspace's: a Guest sees only what is shared with them, so they get none of it. The preview draws the first three Metrics only.
  const data = guest ? null : await getCanvasData(await viewerId(), (visible) => visible.slice(0, 3).map((m) => m.id));
  // A standard App Content is looked at before it is added: it is drawn from Ziffr's own list, never from a row.
  const std = standardTheme(sp.standard);
  const shown = data && (std
    ? { id: 0, owner_id: "", name: std.name, tokens: std.tokens, slides: std.slides, is_default: false, updated_at: "" }
    : data.themes.find((t) => t.id === Number(sp.id)) ?? data.themes.find((t) => t.is_default) ?? data.themes[0]);
  return (
    <FormPage wide title="Appearance" sub="How Ziffr's own screens look to you, to your Workspace, and how what Ziffr draws for others looks.">
      <AppearanceForm current={current} demo={demo} />
      {offers && <AppLookChoiceSection workspace={offers.workspace} choice={offers.choice} mayEdit={offers.mayEditWorkspace} demo={demo} />}
      {data && (
        <section id="app-content" aria-labelledby="app-content-title" className="min-w-0 scroll-mt-4 space-y-3">
          <div>
            <h2 id="app-content-title" className="text-base leading-snug font-semibold">App Content</h2>
            <p className="text-sm text-muted-foreground">The look of every dashboard, deck, Snapshot, email and View Link: colours, fonts and cards. The team default applies everywhere a dashboard or deck has not picked another, and dresses the emails, the form link and View Links.</p>
          </div>
          {shown ? <ThemesScreen key={`${std?.key ?? shown.id}-${shown.updated_at}`} data={data} current={shown} standardKey={std?.key ?? null} workspaceName={await workspaceName(actor)} /> : <p className="text-sm text-muted-foreground">No App Content yet.</p>}
        </section>
      )}
    </FormPage>
  );
}
