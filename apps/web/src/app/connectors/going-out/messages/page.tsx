// Connectors → Going out → Messages to people (spec 0095; GLOSSARY: Outbox, Delivery Preference): a Guest has the Outbox only.
import { currentActor } from "@/lib/viewer";
import { Row, Rows, SubPage } from "../../rows";

export default async function MessagesPage() {
  const actor = await currentActor();
  return (
    <SubPage tab="going-out">
      <h2 className="text-lg font-semibold">Messages to people</h2>
      <Rows>
        {actor.role !== "guest" && <Row href="/connectors/who-gets-what" title="Who gets what" status="How each person is asked and told" />}
        <Row href="/connectors/outbox" title="Outbox" status="What Ziffr sent, as it looks on the other side" />
      </Rows>
      <p className="text-sm text-muted-foreground">Ticket systems are not available yet: tickets stay in the Outbox.</p>
    </SubPage>
  );
}
