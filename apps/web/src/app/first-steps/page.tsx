// First Steps (spec 0067, 0093; GLOSSARY: First Steps): the four steps that make a person's Workspace, and where its Owner comes
// back to. It is for someone signed in who has no Workspace or asked for another (`?another=1`), and for the Owner of
// a Workspace it made and has not finished. Anyone else goes Home. The browser gets that person's own id, their Workspace's answers, the name of its first Metric, a few entries
// of the Metric Catalog to suggest, their own Business Function, the Workspace's industry, its trial's limits and last day, where the plans are compared, what they may ask to join and whether one more Workspace may be made, nothing more.
import { invitedStart, startingName } from "@ziffr/core/onboarding";
import { firstName, FIRST_STEPS_PATH } from "@ziffr/core/first-steps-screens";
import { NewMetric, type NewMetricQuery } from "@/app/metrics/new/new-metric";
import { DashboardChapter } from "./dashboard-chapter";
import { FirstSuggestions } from "./first-suggestions";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { myOrganisationsNeedingAdmin } from "@ziffr/core/organisation-people";
import { listMyFirstConnections } from "@ziffr/core/assistant-first-workspace";
import { firstStepsState } from "@ziffr/core/first-steps";
import { joinableWorkspaces } from "@ziffr/core/invitations";
import { cleanPartnerCode } from "@ziffr/core/partner-code-shape";
import { newWorkspacePlacement, type NewWorkspacePlacement } from "@ziffr/core/new-workspace-placement";
import { partnerCodeStillOpen } from "@ziffr/core/partner-code";
import { hostedByCloud } from "@ziffr/core/installation-days";
import { noteTipsDefault } from "@ziffr/core/tips-default-since";
import { newWorkspaceOffer, trialEnded, trialEndsAt } from "@ziffr/core/trials";
import { trialWelcome } from "@ziffr/core/trial-welcome";
import { trialDay } from "@ziffr/core/trial-words";
import { upgradeOffer } from "@ziffr/core/upgrade-offer";
import { importOffered } from "@ziffr/core/workspace-import";
import { demoOnly, isDemo, personFor, sessionUser, signedIn } from "@/lib/auth";
import { showcaseOnly } from "@ziffr/core/showcase-switch";
import { currentActor, myPracticeStatus, myRealWorkspaces } from "@/lib/viewer";
import { cleanSlate } from "./clean";
import { InvitedFlow } from "./invited";
import { FirstStepsFlow } from "./flow";
import { WaitingAssistants } from "./waiting-assistants";
import type { FirstStepsContext } from "./screens/types";

export const metadata: Metadata = { title: "First steps" };

const AFTER_NUMBERS = ["value", "sender", "done", "finish"];

/** The sign-up link's Partner Code, shown only where the new Workspace's Organisation can still carry it. */
async function shownPartnerCode(personId: string, placement: NewWorkspacePlacement | null, raw: unknown): Promise<string | null> {
  const code = cleanPartnerCode(raw);
  if (!code || !placement) return null;
  if (placement.kind === "new") return code;
  return placement.kind === "one" && (await partnerCodeStillOpen({ personId }, placement.organisation.id)) ? code : null;
}

export default async function FirstStepsPage({ searchParams }: { searchParams: Promise<NewMetricQuery & { another?: string; step?: string; partner?: string; unsaved?: string }> }) {
  if (demoOnly() || showcaseOnly()) redirect("/login");
  if (await isDemo()) redirect("/");
  const user = await sessionUser();
  if (!user) redirect("/login");
  const personId = await personFor(user);
  const query = await searchParams;

  let workspace: FirstStepsContext["workspace"] = null;
  let clean: FirstStepsContext["clean"] = null;
  if (query.another !== "1" && (await myRealWorkspaces(personId)).length) {
    const actor = await currentActor();
    // An ended trial has only the screen that says so.
    if (await trialEnded(actor.workspaceId)) redirect("/");
    // Someone invited has a shorter start of their own; after that, First Steps is the Owner's.
    const invited = await invitedStart(actor);
    if (invited) {
      const next = `${FIRST_STEPS_PATH}?step=dashboard`;
      return <InvitedFlow workspaceId={actor.workspaceId} invited={invited}
        wizard={invited.mayCreate && !invited.asked.length ? <NewMetric sp={query} onboarding={{ workspaceId: actor.workspaceId, next }} /> : null}
        dashboard={invited.mayCreate ? <DashboardChapter actor={actor} firstName={firstName(invited.name) ?? ""} addUrl={`${FIRST_STEPS_PATH}?step=done`} /> : null} />;
    }
    if (actor.role !== "owner") redirect("/");
    const state = await firstStepsState(actor);
    // Finished, only the screens after the numbers still open: the person may be reading that their number arrived, or go Back.
    if (!state || (state.resume === "finished" && !AFTER_NUMBERS.includes(query.step ?? ""))) redirect("/");
    workspace = { id: actor.workspaceId, ...state };
    clean = await cleanSlate(actor);
  }

  // What a newcomer is offered is read only while there is no Workspace to show.
  const who = workspace ? null : await signedIn();
  // Words only, about this person's own place (spec 0072); making the Workspace checks the rule again.
  const offer = workspace ? null : await newWorkspaceOffer(personId);
  // Which Organisation the new Workspace joins (names and counts of the person's own Organisations only); makes no Workspace, the server checks a choice again.
  const placement = workspace ? null : await newWorkspacePlacement(personId);
  const context: FirstStepsContext = {
    personId,
    personName: await startingName({ personId }),
    // The sign-up link's Partner Code, shown only where a new Organisation will carry it.
    partnerCode: await shownPartnerCode(personId, placement, query.partner),
    workspace,
    clean,
    joinable: who ? await joinableWorkspaces(who) : [],
    offer,
    // The trial's facts under the list: the Installation's numbers, only where this or the new Workspace is a trial.
    trial: (workspace ? await trialEndsAt(workspace.id) : offer && !offer.refused && offer.words) ? await trialWelcome() : null,
    placement,
    hasWorkspace: workspace !== null || (await myRealWorkspaces(personId)).length > 0,
    importOffered: !workspace && importOffered(),
    // Their own Practice Workspace, to try Ziffr in first; its id is theirs and nothing of another person's is read.
    practice: workspace ? null : await myPracticeStatus(personId).then((p) => (p ? { id: p.id, ready: p.ready } : null)).catch(() => null),
    unsaved: query.unsaved === "1",
  };
  if (context.trial) {
    const ends = workspace ? await trialEndsAt(workspace.id) : null;
    context.trialEnds = ends ? trialDay(ends.toISOString()) : null;
    // The plans in Ziffr only for who may buy them (core decides, about this person alone); a hosted visitor gets the public page.
    const buys = workspace ? await upgradeOffer(await currentActor()).catch(() => null) : null;
    context.compare = buys ? "/settings/plan?view=plans" : hostedByCloud(process.env) ? "https://ziffr.net/pricing" : null;
  }
  // The page says that Tips come by email, so the Installation notes since when it has (spec 0091).
  if (context.trial?.tips) await noteTipsDefault();
  const waiting = context.hasWorkspace ? [] : await listMyFirstConnections(personId);
  // Removed from every Workspace but still the last Organisation Admin: names of their own Organisations only.
  const needing = context.hasWorkspace ? [] : await myOrganisationsNeedingAdmin({ personId, workspaceId: "" });
  if (workspace && clean) {
    const actor = await currentActor();
    context.wizard = <NewMetric sp={query} onboarding={{ workspaceId: workspace.id, next: `${FIRST_STEPS_PATH}?step=dashboard`, startFrom: <FirstSuggestions workspaceId={workspace.id} clean={clean} /> }} />;
    context.dashboard = <DashboardChapter actor={actor} firstName={firstName(context.personName) ?? ""} addUrl={`${FIRST_STEPS_PATH}?step=first`} />;
  }
  return (
    <>
      {needing.length > 0 && (
        <p className="layout-public px-4 pt-4 text-sm">
          You are the only Organisation Admin of {needing.map((o) => o.name).join(", ")}. <Link href="/my-data" className="inline-flex min-h-11 items-center underline">Name another Admin</Link>
        </p>
      )}
      {waiting.length > 0 && <WaitingAssistants assistants={waiting} />}
      <FirstStepsFlow context={context} />
    </>
  );
}
