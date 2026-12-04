// Send a value (spec 0077 part 2; GLOSSARY: Quick add, Kept Message, Remembered Choice): the home page's way to send any
// of your values without being asked, with one field, your recent Metrics, your kept messages and your remembered
// choices. It is phone-first and installable with the app.
// Visibility: everything on it is the signed-in person's own, read through the core with them as the Actor; of a Metric
// only the name goes to the browser until they send to it.
import { format, parseISO } from "date-fns";
import { listKeptMessages } from "@ziffr/core/kept-messages";
import { recentQuickMetrics } from "@ziffr/core/quick-add-home";
import { listRememberedChoices } from "@ziffr/core/remembered-choices";
import { localTime, workspaceClock } from "@ziffr/core/workspace-clock";
import { workspaceQuickAdd } from "@ziffr/core/workspace-settings";
import { PageHeader } from "@/components/page-header";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { SendScreen } from "./send-screen";

export const metadata = { title: "Send a value" };

/** How a Kept Message came, in words. */
const WAYS = { slack: "Slack", telegram: "Telegram", teams: "Teams", mail: "email", web_form: "this page" } as const;

export default async function SendPage() {
  const actor = await currentActor();
  const header = <PageHeader title="Send a value" keepOnPhone sub="Write a Metric's name and the value, such as “Calories 1233”. Only Metrics you send values for count." />;
  if (await isDemo()) {
    return <>{header}<p className="max-w-[62ch] text-muted-foreground">The demo takes no values this way. In a Workspace of your own you send them here.</p></>;
  }
  const [on, metrics, kept, choices, clock] = await Promise.all([
    workspaceQuickAdd(actor),
    recentQuickMetrics(actor),
    listKeptMessages(actor),
    listRememberedChoices(actor),
    workspaceClock(actor),
  ]);
  const day = (instant: string) => format(parseISO(localTime(new Date(instant), clock.timeZone).day), "d MMM");
  return (
    <>
      {header}
      <SendScreen
        on={on}
        metrics={metrics}
        kept={kept.map((k) => ({ id: k.id, message: k.message, from: WAYS[k.way], until: day(k.until), partly: k.done.length > 0 }))}
        choices={choices}
      />
    </>
  );
}
