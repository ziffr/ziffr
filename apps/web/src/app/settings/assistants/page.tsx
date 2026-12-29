// Connected assistants in a person's own settings (spec 0023, GLOSSARY: Access Key, MCP Server): every assistant
// they connected by its address, such as Claude.ai, in all their workspaces, with Disconnect. Owners also see and end
// the workspace's connections on its Access Keys page.
import { keysAllowed } from "@ziffr/core/access-keys";
import { listMyAssistantCards } from "@ziffr/core/assistant-connections";
import { assistantActions } from "@ziffr/core/assistant-held";
import { isDemo } from "@/lib/auth";
import { currentActor, myWorkspaces, viewerId } from "@/lib/viewer";
import { mcpUrl, remoteMcpEnabled } from "@/lib/remote-mcp";
import { PageHeader } from "@/components/page-header";
import { ApprovedAddresses } from "@/components/approved-addresses";
import { Connections } from "./connections";
import { AssistantActions } from "./actions-list";
import { McpPanel } from "./mcp-panel";
import { SITE_URL } from "@/lib/sign-in";

export default async function AssistantsPage() {
  if (await isDemo()) {
    return (
      <>
        <PageHeader title="Connected assistants" />
        <p className="text-sm text-muted-foreground">The demo has no connected assistants: they connect only to your own workspaces.</p>
      </>
    );
  }
  const actor = currentActor();
  const [cards, mine, done] = await Promise.all([actor.then(listMyAssistantCards), viewerId().then(myWorkspaces), actor.then((a) => assistantActions(a))]);
  // A Guest connects no assistant (a Guest creates nothing): no Guest workspace is offered, nor one the core would refuse
  // (a Nordwind or Showcase Workspace), and there is no way to connect when there is no other.
  const members = mine.filter((w) => w.role !== "guest");
  const allowed = await Promise.all(members.map((w) => keysAllowed(w.id)));
  const open = members.filter((_, i) => allowed[i]);
  return (
    <>
      <PageHeader title="Connected assistants" />
      <Connections cards={cards} workspaces={open.map((w) => ({ id: w.id, name: w.name, canCreate: true, canInvite: w.role === "owner" || w.role === "admin" }))} address={remoteMcpEnabled() ? mcpUrl() : null} guestOnly={!members.length} noneOpen={!open.length} />
      <AssistantActions actions={done} />
      {open.length > 0 && <McpPanel siteUrl={SITE_URL} remote={remoteMcpEnabled() ? mcpUrl() : null} />}
      <ApprovedAddresses />
    </>
  );
}
