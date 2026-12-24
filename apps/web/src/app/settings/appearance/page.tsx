// One page for everything about appearance (GLOSSARY: Appearance, App Look, App Content), in three tabs: User (your own
// light or dark and which colours your screens wear), App (the Workspace's App Look and logo) and Content (dashboards, decks,
// Snapshots, emails, View Links). App and Content are the Workspace's, so a Guest sees only User; the core checks who may save.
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
import { AppEditor } from "./app-editor";
import { AppearanceTabs } from "./tabs";

export default async function AppearancePage({ searchParams }: { searchParams: Promise<{ tab?: string; id?: string; standard?: string; "edit-look"?: string }> }) {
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
  // A Workspace with no App Content of its own is shown Ziffr's standard one, ready to be added.
  const std = standardTheme(sp.standard) ?? (data && !data.themes.length ? standardTheme("ziffr-light") : undefined);
  const shown = data && (std
    ? { id: 0, owner_id: "", name: std.name, tokens: std.tokens, slides: std.slides, is_default: false, updated_at: "" }
    : data.themes.find((t) => t.id === Number(sp.id)) ?? data.themes.find((t) => t.is_default) ?? data.themes[0]);
  const name = data ? await workspaceName(actor) : "";
  const asked = sp.tab === "user" || sp.tab === "app" || sp.tab === "content" ? sp.tab : sp["edit-look"] ? "app" : sp.id || sp.standard ? "content" : "user";
  return (
    <FormPage wide title="Appearance">
      <AppearanceTabs
        initial={asked}
        panels={{
          user: {
            changes: "how Ziffr's screens look to you, for you alone.",
            body: <>
              <AppearanceForm current={current} demo={demo} />
              {offers && <AppLookChoiceSection workspace={offers.workspace} looks={offers.looks} choice={offers.choice} demo={demo} />}
            </>,
          },
          app: offers && data ? {
            changes: `the menu, colours, fonts, corners and logo of Ziffr's screens, for everyone in ${name}.`,
            body: <AppEditor looks={offers.looks} mayEdit={offers.mayEditWorkspace} demo={demo} theme={data.themes.find((t) => t.is_default) ?? null} mayEditTheme={data.canEditThemes} workspaceName={name} />,
          } : undefined,
          content: data ? {
            changes: "dashboards, decks, Snapshots, mails and View Links, for everyone who sees them.",
            body: shown
              ? <div id="app-content"><ThemesScreen key={std?.key ?? shown.id} data={data} current={shown} standardKey={std?.key ?? null} workspaceName={name} /></div>
              : <p className="text-sm text-muted-foreground">No App Content yet.</p>,
          } : undefined,
        }}
      />
    </FormPage>
  );
}
