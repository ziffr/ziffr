// How a Workspace stands, in the words the Workspaces table and the Workspace's own page share (spec 0084 ticket B6;
// GLOSSARY: Workspace, Trial Workspace): its kind as badges and its trial in a few words.
import type { InstallationWorkspace } from "@ziffr/core/installation-workspaces";
import { PanelBadge, PanelDay, WORKSPACE_KIND } from "../panel-list";

/** The kind of a Workspace as badges: a plan shows its name. */
export function KindBadges({ workspace: w }: { workspace: InstallationWorkspace }) {
  return (
    <>
      <PanelBadge tone={w.kind === "closed" || w.kind === "trial_ended" ? "alert" : "neutral"}>{w.kind === "size" && w.label ? `${w.label} plan` : WORKSPACE_KIND[w.kind]}</PanelBadge>
      {w.closedByAdmin && <PanelBadge tone="alert">Closed by an Installation Admin</PanelBadge>}
    </>
  );
}

/** Where a trial stands in a few words, or "None". */
export function TrialWords({ workspace: w }: { workspace: InstallationWorkspace }) {
  if (w.kind === "trial" && w.trialEndsAt) return <>{w.daysLeft === 1 ? "1 day left" : `${w.daysLeft} days left`}, ends <PanelDay iso={w.trialEndsAt} /></>;
  if (w.kind === "trial_ended" && w.trialEndsAt) return <>Ended <PanelDay iso={w.trialEndsAt} /></>;
  return <>None</>;
}
