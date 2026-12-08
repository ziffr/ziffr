// Workspace → Connectors (spec 0021, #532; GLOSSARY: Connector, Outbox): one title, five tabs, each its own page.
import { PageHeader } from "@/components/page-header";
import { currentActor } from "@/lib/viewer";
import { ConnectorsTabs } from "./tabs";

export default async function ConnectorsLayout({ children }: { children: React.ReactNode }) {
  // A Guest has their own linking panels and their own Deliveries; the Workspace's Sources, Send values and Who gets what are not theirs.
  const guest = (await currentActor()).role === "guest";
  return (
    <>
      <PageHeader title="Connectors" sub={guest ? "Link your own chat account and see what Ziffr sent you." : "AI assistants, other systems, chat apps and email: how numbers get into Ziffr and how it reaches people."} />
      <ConnectorsTabs guest={guest} />
      {children}
    </>
  );
}
