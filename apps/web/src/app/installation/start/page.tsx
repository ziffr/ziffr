// Start-up (ticket #3821; GLOSSARY: Automation, Installation Admin): what is done and what is left after an install, for a
// developer's own stack and for any self-hosted Installation. Installation Admins only. States are read from the settings
// Ziffr started with; what Ziffr cannot know (anything inside n8n) is said so. No secret is shown, asked for or stored: the
// settings to copy carry a placeholder where a key goes, and the only Workspaces listed are the Admin's own.
import Link from "next/link";
import { CopyButton } from "@/components/copy-button";
import { AUTOMATION_URL, AUTOMATION_WEBHOOK_URL } from "@/lib/automation";
import { panelPageActor } from "@/lib/installation";
import { mcpAddress } from "@/lib/remote-mcp";
import { SITE_URL } from "@/lib/sign-in";
import { myRealWorkspaces } from "@/lib/viewer";
import { PanelBadge } from "../panel-list";
import { PanelShell } from "../panel-nav";

/** One step: its name, its state, and what the person does. */
function Step({ title, state, done, children }: { title: string; state: string; done: boolean | null; children: React.ReactNode }) {
  return (
    <li className="space-y-2 rounded-[var(--radius-card)] border border-border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">{title}</h2>
        <PanelBadge tone={done === null ? "neutral" : done ? "good" : "alert"}>{state}</PanelBadge>
      </div>
      {children}
    </li>
  );
}

/** A text to copy, wrapped so that a narrow screen never scrolls sideways. */
function Copyable({ text, what }: { text: string; what: string }) {
  return (
    <div className="space-y-2">
      <pre className="whitespace-pre-wrap break-all rounded-[var(--radius-control)] bg-muted p-2 font-mono text-xs">{text}</pre>
      <CopyButton text={text} what={what} className="min-h-11 md:min-h-9" />
    </div>
  );
}

const link = "inline-flex min-h-11 items-center underline underline-offset-4 md:min-h-0";

export default async function StartUpPage() {
  const actor = await panelPageActor("/installation/start");
  const workspaces = await myRealWorkspaces(actor.personId);
  const ziffrMcp = mcpAddress();
  const owner = process.env.ZIFFR_STARTUP_N8N_ACCOUNT === "1";
  const n8nMcp = process.env.ZIFFR_STARTUP_N8N_MCP === "1";
  const n8n = AUTOMATION_URL;
  const hooksPort = process.env.ZIFFR_AUTOMATION_HOOKS_PORT || "5680";
  const hooks = AUTOMATION_WEBHOOK_URL;
  const assistant = [
    ziffrMcp && `claude mcp add --scope user --transport http ziffr-dev ${ziffrMcp}`,
    n8n && n8nMcp && `claude mcp add --scope user --transport http n8n-dev ${n8n}/mcp-server/http`,
  ].filter(Boolean).join("\n");
  const helper = n8n && JSON.stringify({ targets: { dev: { n8nUrl: n8n, n8nApiKey: "PASTE-THE-KEY-HERE", ziffrUrl: SITE_URL, ...(workspaces[0] ? { workspaceId: workspaces[0].id } : {}) } } }, null, 2);
  return (
    <PanelShell current="start" title="Start-up" sub="What is done and what is left after installing. Only Installation Admins see this page. No secret is shown here.">
      <ol className="layout-reading space-y-3">
        <Step title="Automation" state={n8n ? "On" : "Off"} done={n8n !== null}>
          {n8n ? <p><a className={link} href={n8n}>Open Automation</a></p> : <p>Automation runs on n8n. To switch it on, add <code>COMPOSE_PROFILES=automation</code> to your settings file and start the stack again.</p>}
          <p>Automation is n8n, which is not part of Ziffr. You use it under <a className={link} href="https://docs.n8n.io/sustainable-use-license/">n8n&rsquo;s own terms</a>. They can change: check the current ones and that your use complies.</p>
        </Step>
        {n8n && (
          <>
            <Step title="Automation's owner account" state={owner ? "Set" : "Check in Automation"} done={owner ? true : null}>
              <p>{owner ? "The account was made when the stack started. Sign in with the email address and password you gave." : "Open Automation and make the owner account, if you have not."}</p>
            </Step>
            <Step title="n8n's MCP server" state={n8nMcp ? "On" : "Off"} done={n8nMcp}>
              <p>{n8nMcp ? "Your assistant asks you to allow it the first time." : <>Off. Add <code>ZIFFR_AUTOMATION_MCP=on</code> to your settings file and start the stack again.</>}</p>
            </Step>
          </>
        )}
        <Step title="Ziffr's MCP server" state={ziffrMcp ? "On" : "Off"} done={ziffrMcp !== null}>
          <p>{ziffrMcp ? "Your assistant asks you to sign in and to choose what it may do." : <>Off. Add <code>ZIFFR_REMOTE_MCP=1</code> to your settings file and start the stack again.</>}</p>
        </Step>
        {n8n && (
          <Step title="n8n API key" state="Ziffr cannot see this" done={null}>
            <p>The stack helper needs one. The developer installer makes it after you agree and asks how long it should work; otherwise make it yourself. It is full control of your Automation, so give it an end date. Ziffr never takes or stores it.</p>
            <p><a className={link} href={`${n8n}/settings/api`}>Make a key in Automation</a></p>
          </Step>
        )}
        {(assistant || helper) && (
          <Step title="Your assistant and the stack helper" state="Ziffr cannot see this" done={null}>
            {assistant && <><p>For Claude Code (other assistants take the same addresses):</p><Copyable text={assistant} what="the assistant commands" /></>}
            {helper && (
              <>
                <p>If you used the developer installer, add the stack helper too (change the folder if you chose another with <code>ZIFFR_DIR</code>):</p>
                <Copyable text="claude mcp add --scope user ziffr-stack -- ~/ziffr-dev/stack-helper mcp" what="the stack helper command" />
                <p>If the installer made the key, the stack helper&apos;s settings are already written: leave <code>~/.ziffr-stack-helper/settings.json</code> alone.</p>
                <details>
                  <summary className="flex min-h-11 cursor-pointer items-center underline underline-offset-4 md:min-h-0">I made the key myself</summary>
                  <div className="space-y-2">
                    <p>Put these settings into that file, readable by you only (mode 600), with your key in place of the placeholder. If the file exists, change only the key.</p>
                    <Copyable text={helper} what="the stack helper settings" />
                  </div>
                </details>
              </>
            )}
          </Step>
        )}
        <Step title="Workspace id" state={workspaces.length ? "Ready" : "No Workspace yet"} done={workspaces.length > 0}>
          {workspaces.length === 0 ? <p><Link className={link} href="/">Make your first Workspace</Link></p> : (
            <ul className="space-y-2">
              {workspaces.map((w) => (
                <li key={w.id} className="space-y-1">
                  <p className="break-words font-medium">{w.name}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="break-all">{w.id}</code>
                    <CopyButton text={w.id} what={`the Workspace id of ${w.name}`} className="min-h-11 md:min-h-9" />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Step>
        {n8n && (
          <>
            <Step title="Webhook address" state={hooks ? "Set" : "This machine only"} done={hooks ? true : null}>
              {hooks ? <><p>Source systems call addresses that begin with this.</p><Copyable text={hooks} what="the webhook address" /></> : <p>Other systems cannot reach this stack. A tunnel or a domain gives them an address.</p>}
            </Step>
            <Step title="Tunnel or domain" state={hooks ? "Public address set" : "None"} done={hooks ? true : null}>
              <p>{hooks ? "Ziffr knows the address but does not test whether it is reachable." : <>Only needed to receive webhooks from outside. Point a tunnel (ngrok or another) at the hooks port, {hooksPort}, set <code>ZIFFR_AUTOMATION_WEBHOOK_URL</code> to the tunnel&apos;s address and start the stack again. Never point it at Automation&apos;s editor.</>}</p>
            </Step>
            <Step title="Test call" state="Try it" done={null}>
              <p>In Automation, make an automation with a Webhook step, press Publish, and call its address:</p>
              <Copyable text={`curl -X POST ${(hooks || n8n).replace(/\/$/, "")}/webhook/YOUR-PATH`} what="the test call" />
              <p>Automation lists the run.</p>
            </Step>
          </>
        )}
      </ol>
    </PanelShell>
  );
}
