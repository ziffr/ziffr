// Connectors → Coming in (spec 0095; GLOSSARY: Source, Feed, Token): one card of rows, each with its own page.
// Security: counts and times come only from what the core gives this person (their own messages and form links, Metrics
// they see). The Feeds row and its count are for Owners and Admins, never in the demo.
import { format } from "date-fns";
import { listFeeds } from "@ziffr/core/feeds";
import { isDemo } from "@/lib/auth";
import { comingIn } from "./data";
import { count, Row, Rows } from "../rows";

export default async function ComingInPage() {
  const [{ actor, replies, forms, log }, demo] = await Promise.all([comingIn(), isDemo()]);
  const feeds = (actor.role === "owner" || actor.role === "admin") && !demo ? await listFeeds(actor) : null;
  const last = (feeds ?? []).map((f) => f.last_call).filter(Boolean).sort().at(-1);
  const latest = log.map((l) => l.at).sort().at(-1);
  const when = (at: string | Date) => format(new Date(at), "d MMM HH:mm");
  return (
    <Rows>
      <Row href="/connectors/coming-in/replies" title="Replies from people" status={count(replies.length, "Metric")} />
      <Row href="/connectors/coming-in/form-links" title="Your form links" status={forms.length ? count(forms.length, "link") : "None yet"} />
      {feeds && <Row href="/connectors/coming-in/feeds" title="Feeds" status={feeds.length ? `${count(feeds.length, "Feed")}, ${last ? `last values ${when(last)}` : "no values yet"}` : "None yet"} />}
      <Row href="/connectors/coming-in/send" title="Send from a program" status="Examples to copy" />
      <Row href="/connectors/coming-in/arrived" title="What arrived" status={latest ? `Latest ${when(latest)}` : "Nothing yet"} />
    </Rows>
  );
}
