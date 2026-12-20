// Connections → Coming in → Replies from people (spec 0095; GLOSSARY: Source): the Metrics the person sees that take a reply,
// and in the demo the simulators that play the sender, as on the former Sources screen.
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { getMetrics, getPeopleIn, getProfiles } from "@/lib/data";
import { isDemo } from "@/lib/auth";
import { visitorsMayChangeDemo } from "@/lib/demo-visit-action";
import { SettingsSection } from "@/components/page-templates";
import { DemoControls } from "@/components/demo-controls";
import { Simulator } from "../../sources/simulator";
import { SubPage } from "../../rows";
import { comingIn } from "../data";

export default async function RepliesPage() {
  const [{ actor, replies, metricNames, by }, demo, changes] = await Promise.all([comingIn(), isDemo(), visitorsMayChangeDemo()]);
  // The demo's simulator writes as someone by their Slack handle or address: made-up people, so theirs are shown.
  const profiles = demo ? await getPeopleIn(actor.workspaceId, { contactDetails: true }) : await getProfiles();
  // Only the Metrics the person's view above holds are listed; this only finds their addresses.
  const slugs = new Map((await getMetrics()).map((m) => [m.id, m.slug]));
  return (
    <SubPage tab="coming-in" also={{ href: "/connectors", label: "Channels" }}>
      {demo && (
        <DemoControls hint={changes ? "Slack and Mail are played here: send a message as anyone. It is recorded and shared with every visitor until the demo starts fresh. Nothing is sent." : "Slack and Mail are played here: send a message as anyone to see whether a value would be accepted. Nothing is saved."}>
          <div className="grid gap-6 lg:grid-cols-2">
            <Simulator source="slack" {...by("slack")} profiles={profiles} viewer={actor.personId} metricNames={metricNames} changes={changes} />
            <Simulator source="mail" {...by("mail")} profiles={profiles} viewer={actor.personId} metricNames={metricNames} changes={changes} />
          </div>
        </DemoControls>
      )}
      <SettingsSection title="Replies from people" description="Ziffr asks for a value, and the person answers by mail or in a chat app. These Metrics take such replies.">
        {replies.length === 0 && <p className="text-sm text-muted-foreground">No Metrics yet.</p>}
        <ul className="divide-y divide-border">
          {replies.map((m) => (
            <li key={m.id}>
              <Link href={`/metrics/${slugs.get(m.id)}`} className="flex min-h-11 items-center justify-between gap-3 text-sm hover:underline">{m.name}<ChevronRight aria-hidden className="size-4 text-muted-foreground" /></Link>
            </li>
          ))}
        </ul>
      </SettingsSection>
    </SubPage>
  );
}
