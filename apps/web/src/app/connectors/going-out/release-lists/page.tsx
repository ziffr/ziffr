// Connections → Going out → Release Lists, the Owner's screen (specs 0081, 0095; GLOSSARY: Release List, Release, Publisher Domain, Feature Access): claim a
// domain, make lists, add Metrics, publish a Release and see who was told. Owners only; where the feature is off, or in the
// demo, the page says so in one sentence. The core checks again on every read and write, and answers only for this Owner's
// own lists; the Metrics offered for adding are only those this person sees now.
import { currentActor, viewerId } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { getMetrics } from "@/lib/data";
import { visibleMetricIds } from "@/lib/access";
import { featureAccess } from "@ziffr/core/feature-access";
import { getPublisherDomain, getReleaseList, getReleaseNoticeStatus, listRecipients, listReleaseLists, type RecipientView, type ReleaseNoticeStatus } from "@ziffr/ee-release-lists";
import { ReleaseListsScreen } from "@/app/settings/release-lists/release-lists";
import { SubPage } from "../../rows";

/** How many of a list's Metrics show the notice status of their latest Release (each costs one read); older Releases of a Metric show none. */
const STATUS_RELEASES = 10;

const page = (body: React.ReactNode) => (
  <SubPage tab="going-out">
    <h2 className="text-lg font-semibold">Release Lists</h2>
    {body}
  </SubPage>
);
const note = (text: string) => page(<p className="text-sm text-muted-foreground">{text}</p>);

export default async function ReleaseListsPage() {
  if (await isDemo()) return note("The demo has no Release Lists: they send numbers to people outside Ziffr, and the demo is shared by everyone.");
  const actor = await currentActor();
  if (actor.role !== "owner") return note("Only an Owner sets up Release Lists. Ask an Owner of this Workspace.");
  const on = (await featureAccess(actor, "release_lists")).value === true;
  const [domain, summaries] = await Promise.all([getPublisherDomain(actor), listReleaseLists(actor)]);
  if (!on && !domain && summaries.length === 0) return note("Release Lists are not part of your plan, so there is nothing to set up here.");
  const lists = await Promise.all(summaries.map((s) => getReleaseList(actor, s.id)));
  const statuses: Record<string, ReleaseNoticeStatus> = Object.fromEntries(
    await Promise.all(lists.flatMap((l) => l.items.flatMap((i) => (i.latest && !i.latest.withdrawn ? [i.latest] : [])).slice(0, STATUS_RELEASES).map(async (r) => [r.id, await getReleaseNoticeStatus(actor, r.id)] as const))),
  );
  // Each list's Recipients with their addresses: only this Owner's own lists, opened for the Owner alone.
  const recipients: Record<string, RecipientView[]> = Object.fromEntries(await Promise.all(lists.map(async (l) => [l.id, await listRecipients(actor, l.id)] as const)));
  // Only Metrics this person sees now may be added (the core checks again).
  const all = await getMetrics();
  const visible = await visibleMetricIds(await viewerId(), all);
  const metrics = all.filter((m) => visible.has(m.id) && !m.archived_at).map((m) => ({ id: m.id, name: m.name })).sort((a, b) => a.name.localeCompare(b.name));
  return page(
    <>
      <p className="max-w-prose text-sm text-muted-foreground">Send chosen numbers to named people outside your Workspace, who confirm that they have taken note.</p>
      <ReleaseListsScreen on={on} domain={domain} lists={lists} statuses={statuses} recipients={recipients} metrics={metrics} />
    </>,
  );
}
