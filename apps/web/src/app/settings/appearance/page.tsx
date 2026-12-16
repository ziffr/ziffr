// Your Appearance (#505; GLOSSARY: Appearance): light, dark, system or high contrast for Ziffr's own screens. Yours
// alone; Themes of dashboards and decks are a different thing and are not changed here. App Look (Ziffr's own colours) is chosen below.
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { appearanceFor } from "@/lib/appearance";
import { FormPage } from "@/components/page-templates";
import { appLookOffers } from "@ziffr/core/app-look-choice";
import { AppearanceForm } from "./form";
import { AppLookChoiceSection } from "./look-choice";

export default async function AppearancePage() {
  const demo = await isDemo();
  const actor = await currentActor();
  const current = await appearanceFor(actor, demo);
  // A Guest wears the Workspace's look and has no choice to make; Owners and Admins may edit the Workspace's.
  const offers = actor.role === "guest" || actor.key ? null : await appLookOffers(actor);
  return (
    <FormPage title="Appearance" sub="How Ziffr's own screens look to you.">
      <AppearanceForm current={current} demo={demo} />
      {offers && <AppLookChoiceSection workspace={offers.workspace} choice={offers.choice} mayEdit={offers.mayEditWorkspace} demo={demo} />}
    </FormPage>
  );
}
