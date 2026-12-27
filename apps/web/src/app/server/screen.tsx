// Server Section (GLOSSARY: Server Section): status, logins, logs, backups and access of a managed server, inside Ziffr.
// Everything shown is what the server's console answered for this person; no secret is in it. A login form posts from
// the browser straight to the console, so what is typed never reaches Ziffr.
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { serverPage, SERVER_NOTICES, type ServerData, type ServerPage, type ServerView } from "@ziffr/core/server-section";
import { isInstallationAdmin } from "@ziffr/core/installation-admins";
import { workspaceClock } from "@ziffr/core/workspace-clock";
import { FormPage, SettingsSection } from "@/components/page-templates";
import { PendingButton } from "@/components/pending-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { isDemo } from "@/lib/auth";
import { SECOND_FACTOR_PATH, signedInActor } from "@/lib/installation";
import { currentActor } from "@/lib/viewer";
import { cn } from "@/lib/utils";
import { askCall, askExport, askRestore, backUpNow, markSystem, restartEngine, saveWindow } from "./actions";
import { consoleTime } from "./when";
import { NOTICES, VIA_NAMES, VIEW_NAMES, WINDOW_NAMES } from "./words";

const TITLE = "Server";
const href = (view: ServerView) => (view === "status" ? "/server" : `/server/${view}`);
const tap = "min-h-11 md:min-h-9";

function Refused({ words, children }: { words: string; children?: React.ReactNode }) {
  return <FormPage title={TITLE}><p>{words}</p>{children}</FormPage>;
}

/** One view of the Server Section, for the signed-in person. Not found where this server has none. */
export async function ServerScreen({ view, service, done }: { view: ServerView; service?: string; done?: string }) {
  if (await isDemo()) notFound();
  const actor = await signedInActor();
  if (!actor) redirect(`/login?next=${href(view)}`);
  const page = await serverPage(actor, view, service);
  if ("refused" in page) {
    if (page.refused === "off") notFound();
    if (page.refused === "not_allowed") return <Refused words="The Server section is for the people this server's console lists: its administrator and consultants, as Owner or Admin of a Workspace." />;
    if (page.refused === "locked") return <Refused words="Too many wrong codes. Wait 15 minutes, then open this page again." />;
    if (page.refused === "unreachable") return <Refused words="The server's console did not answer. Try again in a minute." />;
    return (await isInstallationAdmin(actor))
      ? <Refused words="The Server section needs your second factor. Give a code from your authenticator app, then open this page again."><p><Link className={cn("inline-flex items-center underline", tap)} href={SECOND_FACTOR_PATH}>Give a code</Link></p></Refused>
      : <Refused words="The Server section needs a second factor, which only the people who run this server can set up." />;
  }
  // Only who got through is certainly in a Workspace, whose time zone the times are written in.
  const { timeZone } = await workspaceClock(await currentActor());
  const notice = SERVER_NOTICES.find((n) => n === done);
  return (
    <FormPage title={TITLE} sub="This server: what runs on it, its backups and its connected systems.">
      <nav aria-label="Server" className="flex flex-wrap gap-1">
        {page.views.map((v) => (
          <Link key={v} href={href(v)} aria-current={v === view ? "page" : undefined} className={cn("inline-flex items-center rounded-md px-3 text-sm", tap, v === view ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted")}>{VIEW_NAMES[v]}</Link>
        ))}
      </nav>
      {notice && <p role="status" className="rounded-md border p-3">{NOTICES[notice]}</p>}
      {page.data ? <View data={page.data} page={page} timeZone={timeZone} /> : <p>The server did not answer. Try again in a minute.</p>}
    </FormPage>
  );
}

const Row = ({ name, children }: { name: React.ReactNode; children: React.ReactNode }) => (
  <div className="flex flex-wrap justify-between gap-x-4 gap-y-1"><dt className="text-muted-foreground">{name}</dt><dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd></div>
);

// A press that cannot be taken back asks once more, without any script.
function Sure({ ask, yes, hint, action, children }: { ask: string; yes: string; hint?: string; action: (form: FormData) => Promise<void>; children?: React.ReactNode }) {
  return (
    <details>
      <summary className={cn("inline-flex cursor-pointer items-center text-sm underline", tap)}>{ask}</summary>
      <form action={action} className="flex flex-col items-start gap-2 pt-2">
        {children}
        {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
        <PendingButton className={tap}>{yes}</PendingButton>
      </form>
    </details>
  );
}

function View({ data, page, timeZone }: { data: ServerData; page: ServerPage; timeZone: string }) {
  const when = (at: string) => consoleTime(at, timeZone);
  switch (data.view) {
    case "status":
      return (
        <>
          <SettingsSection title="Services">
            <dl className="flex flex-col gap-2">{data.services.map((s) => <Row key={s.name} name={s.name}>{s.running ? "running" : <strong>not running</strong>}</Row>)}</dl>
          </SettingsSection>
          <SettingsSection title="Disk and backups">
            {data.backupFailed && <p role="alert" className="text-destructive">The last backup run failed. The operator has been told.</p>}
            <dl className="flex flex-col gap-2">
              <Row name="Disk">{data.diskPercent} % used, {data.diskFreeGb} GB free</Row>
              <Row name="Last backup">{when(data.lastBackup) || "none yet"}</Row>
              <Row name="Ziffr version">{data.version || "unknown"}</Row>
            </dl>
          </SettingsSection>
          {page.consultant && (
            <SettingsSection title="Consultant">
              <Sure ask="Restart n8n" yes="Yes, restart n8n" hint="Automations that are running are interrupted." action={restartEngine} />
              {page.kit && <p><a className={cn("inline-flex items-center underline", tap)} href={page.kit} target="_blank" rel="noopener noreferrer">Consultant kit (on the server page, with its own sign-in)</a></p>}
            </SettingsSection>
          )}
        </>
      );
    case "connect":
      return (
        <>
          <p className="text-sm text-muted-foreground">What you enter goes from your browser straight into the automation engine on this server. Ziffr never receives or stores it, and it is never shown again.</p>
          {!data.systems.length && <p>None of your automations needs a login yet.</p>}
          {data.systems.map((system) => (
            <SettingsSection key={system.id} title={system.label} description={system.connected ? "connected" : "missing"}>
              {system.call ? (
                <>
                  <p>Set up together on a call: you sign in to your system yourself.</p>
                  <form action={askCall}><input type="hidden" name="system" value={system.id} /><PendingButton variant="outline" className={tap}>Ask for a call</PendingButton></form>
                </>
              ) : (
                <details>
                  <summary className={cn("inline-flex cursor-pointer items-center text-sm underline", tap)}>{system.connected ? "Replace the login" : "Add the login"}</summary>
                  <form method="post" action={data.postTo} className="flex flex-col items-start gap-3 pt-2">
                    <input type="hidden" name="ticket" value={data.ticket} />
                    <input type="hidden" name="system" value={system.id} />
                    <p className="text-sm text-muted-foreground"><strong>Where to create the key:</strong> {system.where}<br /><strong>Rights that are enough:</strong> {system.rights}</p>
                    {system.fields.map((f) => (
                      <div key={f.name} className="flex w-full flex-col gap-1">
                        <Label htmlFor={`${system.id}-${f.name}`}>{f.label}{f.optional && " (optional)"}</Label>
                        <Input id={`${system.id}-${f.name}`} name={f.name} type={f.secret ? "password" : "text"} required={!f.optional} autoComplete={f.secret ? "new-password" : "off"} />
                      </div>
                    ))}
                    {system.connected && (
                      <div className="flex w-full flex-col gap-1">
                        <Label htmlFor={`${system.id}-code`}>Code from your authenticator app for the server page</Label>
                        <Input id={`${system.id}-code`} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required />
                        <p className="text-sm text-muted-foreground">Replacing a login asks for the code of your account on the server page, not the one of Ziffr.</p>
                      </div>
                    )}
                    <Button type="submit" className={tap}>Save</Button>
                  </form>
                </details>
              )}
              {page.consultant && system.marked && (
                <form action={markSystem}><input type="hidden" name="system" value={system.id} /><PendingButton variant="ghost" className={tap}>Take off the list</PendingButton></form>
              )}
            </SettingsSection>
          ))}
          {page.consultant && data.addable.length > 0 && (
            <SettingsSection title="Add a system to the list">
              <form action={markSystem} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="on" value="1" />
                <NativeSelect name="system" aria-label="System">{data.addable.map((s) => <NativeSelectOption key={s.id} value={s.id}>{s.label}</NativeSelectOption>)}</NativeSelect>
                <PendingButton variant="outline" className={tap}>Add</PendingButton>
              </form>
            </SettingsSection>
          )}
        </>
      );
    case "logs":
      return (
        <SettingsSection title="Logs" description="Secrets and addresses are blacked out. Reading a log is recorded.">
          <form method="get" className="flex flex-wrap items-center gap-2">
            <NativeSelect name="service" aria-label="Service" defaultValue={data.service ?? data.services[0]}>{data.services.map((s) => <NativeSelectOption key={s} value={s}>{s}</NativeSelectOption>)}</NativeSelect>
            <Button type="submit" variant="outline" className={tap}>Show</Button>
          </form>
          {data.text !== null && <pre tabIndex={0} aria-label={`Log of ${data.service}`} className="max-h-[60vh] max-w-full overflow-auto rounded-md border p-3 text-xs">{data.text}</pre>}
        </SettingsSection>
      );
    case "backups":
      return (
        <SettingsSection title="Backups" description="Nothing is restored by itself: the operator contacts you first." footer={<form action={backUpNow}><PendingButton className={tap}>Back up now</PendingButton></form>}>
          {!data.backups.length && <p>No backups listed yet.</p>}
          <ul className="flex flex-col divide-y">
            {data.backups.map((b) => (
              <li key={b.name} className="py-2">
                <p>{when(b.at)} <span className="text-muted-foreground">({b.kind}, {b.mb} MB)</span></p>
                {!page.handedOver && <Sure ask="Ask to restore this one" yes="Yes, ask for a restore" action={askRestore}><input type="hidden" name="backup" value={b.name} /></Sure>}
              </li>
            ))}
          </ul>
        </SettingsSection>
      );
    case "settings":
      return (
        <>
          <SettingsSection title="When updates are installed">
            {data.window ? (
              <form action={saveWindow} className="flex flex-wrap items-center gap-2">
                <NativeSelect name="window" aria-label="When updates are installed" defaultValue={data.window}>{data.windows.map((w) => <NativeSelectOption key={w} value={w}>{WINDOW_NAMES[w] ?? w}</NativeSelectOption>)}</NativeSelect>
                <PendingButton variant="outline" className={tap}>Save</PendingButton>
              </form>
            ) : <p>This server is updated by hand; there is no window to choose.</p>}
          </SettingsSection>
          {!page.handedOver && (
            <SettingsSection title="Export of your data">
              <Sure ask="Ask for an export of your data" yes="Yes, ask for the export" hint="The operator prepares it and agrees with you how to hand it over." action={askExport} />
            </SettingsSection>
          )}
        </>
      );
    case "access":
      return (
        <>
          <SettingsSection title="Who has access">
            <dl className="flex flex-col gap-2">
              <Row name="Your administrator">{data.admin}</Row>
              <Row name="Consultants">{data.consultants.join(", ") || "none"}</Row>
            </dl>
            {!page.handedOver && <p className="text-sm text-muted-foreground">The operator runs this server and can reach it over a private network. The automation engine&apos;s owner account is theirs.</p>}
          </SettingsSection>
          <SettingsSection title="What was done on this server">
            <ul className="flex flex-col divide-y text-sm">
              {data.history.map((h, i) => <li key={i} className="py-2 [overflow-wrap:anywhere]">{when(h.at)} · {h.who} · {h.action}{h.system && ` · ${h.system}`}{h.via && ` · ${VIA_NAMES[h.via]}`}</li>)}
            </ul>
          </SettingsSection>
        </>
      );
  }
}
