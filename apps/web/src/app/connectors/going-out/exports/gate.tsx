// Who sees the Scheduled Export pages (GLOSSARY: Scheduled Export; spec 0132). Security: Owners and Admins outside the demo;
// everyone else gets a sentence and nothing is read for them. The core checks again on every read.
import { exportScreenRules } from "@ziffr/core/export-choices";
import { SubPage } from "../../rows";
import { goingOut } from "../data";

/** A page that only says why there is nothing here. */
export const note = (text: string, tab: "going-out" | "exports" = "going-out") => (
  <SubPage tab={tab}>
    <p className="text-sm text-muted-foreground">{text}</p>
  </SubPage>
);

/** The person and the screen's rules, or the page to show instead. */
export async function exportsGate() {
  const { actor, demo, admin } = await goingOut();
  if (demo) return { refused: note("The demo has no Scheduled Exports: they send a Workspace's data outside Ziffr, and the demo is shared by everyone.") };
  if (!admin) return { refused: note("Owners and Admins set up Scheduled Exports. Ask one of them.") };
  return { refused: null, actor, rules: await exportScreenRules(actor) };
}
