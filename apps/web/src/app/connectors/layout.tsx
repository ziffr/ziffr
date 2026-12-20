// Workspace → Connections (spec 0021, #532; GLOSSARY: Connection, Outbox): one title, five tabs, each its own page.
import { PageHeader } from "@/components/page-header";
import { currentActor } from "@/lib/viewer";
import { ConnectorsTabs } from "./tabs";

export default async function ConnectorsLayout({ children }: { children: React.ReactNode }) {
  // A Guest has their own linking panels and their own Deliveries; the Workspace's Sources, Send values and Who gets what are not theirs.
  const guest = (await currentActor()).role === "guest";
  return (
    <>
      <PageHeader title="Connections" sub={guest ? "Link your own chat account and see what Ziffr sent you." : "The apps Ziffr works with, how values come in and what goes out."} />
      <ConnectorsTabs guest={guest} />
      {children}
    </>
  );
}
