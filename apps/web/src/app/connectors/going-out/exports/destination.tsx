"use client";
// Where Ziffr sends a Scheduled Export's files (GLOSSARY: Scheduled Export; spec 0132, ticket #3518): S3-compatible storage or
// SFTP, Test connection, and the SFTP server's fingerprint to confirm. Security: the login is typed in and sent once; it is
// never sent back to the browser, so the fields for it are empty and must be filled in again to change anything.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { getExportDestination } from "@ziffr/core/export-destinations";
import { confirmExportHostKey, removeExportDestination, setExportDestination, testExportDestination } from "@/app/scheduled-export-actions";
import { useConfirm } from "@/components/confirm-dialog";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { shown, unwrap } from "@/lib/action-error";

type Saved = Awaited<ReturnType<typeof getExportDestination>>;

function Text({ name, label, value, onChange, help, ...props }: { name: string; label: string; value: string; onChange: (v: string) => void; help?: string } & Omit<React.ComponentProps<typeof Input>, "onChange" | "value">) {
  return (
    <Field>
      <FieldLabel htmlFor={`dest-${name}`}>{label}</FieldLabel>
      <Input id={`dest-${name}`} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} {...props} />
      {help && <FieldDescription>{help}</FieldDescription>}
    </Field>
  );
}

/** The storage of one Scheduled Export: what is saved, Test connection, and the form. `push` is off where this Installation or
 * Workspace sends no files; a saved storage can then only be removed. */
export function Destination({ id, saved, push }: { id: string; saved: Saved; push: boolean }) {
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState<"s3" | "sftp">(saved?.kind ?? "s3");
  const [signIn, setSignIn] = useState<"password" | "key">(saved?.kind === "sftp" ? saved.signIn : "password");
  const [v, setV] = useState<Record<string, string>>(() => ({
    ...(saved?.kind === "s3" ? { endpoint: saved.endpoint, region: saved.region, bucket: saved.bucket, prefix: saved.prefix } : {}),
    ...(saved?.kind === "sftp" ? { host: saved.host, port: String(saved.port), folder: saved.folder } : {}),
  }));
  const [problem, setProblem] = useState<string | null>(null);
  const field = (name: string) => ({ name, value: v[name] ?? "", onChange: (x: string) => setV((old) => ({ ...old, [name]: x })) });
  const run = (work: () => Promise<void>, failed: string) => start(async () => { try { await work(); } catch (err) { toast.error(failed, { description: shown(err) }); } });

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const input = kind === "s3"
      ? { kind, endpoint: v.endpoint ?? "", region: v.region ?? "", bucket: v.bucket ?? "", prefix: v.prefix ?? "", accessKeyId: v.accessKeyId ?? "", secretKey: v.secretKey ?? "" }
      : { kind, host: v.host ?? "", port: v.port ? Number(v.port) : undefined, folder: v.folder ?? "", user: v.user ?? "", ...(signIn === "password" ? { password: v.password ?? "" } : { privateKey: v.privateKey ?? "", passphrase: v.passphrase || undefined }) };
    run(async () => {
      unwrap(await setExportDestination(id, input));
      setEditing(false);
      setProblem(null);
      toast.success("Storage saved. Test the connection now.");
    }, "Not saved");
  };

  const test = () => run(async () => {
    const r = unwrap(await testExportDestination(id));
    if (r.ok) { setProblem(null); toast.success("A test file was written to the storage."); } else setProblem(r.reason);
  }, "Not tested");

  const toConfirm = saved?.kind === "sftp" && !saved.hostKey ? saved.seenHostKey : null;
  const form = push && (editing || !saved);

  return (
    <SettingsSection title="Send to your storage" description="Ziffr can put each run's files into S3-compatible storage or onto an SFTP server.">
      {!push && <p className="text-sm text-muted-foreground">Sending files to storage is not available here.{saved ? " The saved storage gets nothing; you can remove it." : ""}</p>}
      {saved && (
        <p className="text-sm break-all">
          {saved.kind === "s3" ? `S3: bucket ${saved.bucket}${saved.prefix ? `, folder ${saved.prefix}` : ""} at ${saved.endpoint}` : `SFTP: ${saved.host}, port ${saved.port}${saved.folder ? `, folder ${saved.folder}` : ""}`}
        </p>
      )}
      {saved?.kind === "sftp" && saved.hostKey && <p className="text-sm text-muted-foreground">Confirmed fingerprint: <code className="font-mono text-xs break-all">{saved.hostKey}</code></p>}
      {toConfirm && (
        <div className="space-y-2 rounded-[var(--radius-control)] border border-border p-3 text-sm">
          <p>The server showed this fingerprint. Compare it with the one your server’s administrator gives you. Files are sent only to a server with a confirmed fingerprint.</p>
          <p><code className="font-mono text-xs break-all">{toConfirm}</code></p>
          <Button type="button" className="min-h-11" disabled={pending} onClick={() => run(async () => { unwrap(await confirmExportHostKey(id, toConfirm)); setProblem(null); toast.success("Fingerprint confirmed. Test the connection again."); }, "Not confirmed")}>It matches: confirm</Button>
        </div>
      )}
      {problem && <p role="status" className="text-sm break-words text-destructive">{problem}</p>}
      {saved && (
        <div className="flex flex-wrap gap-2">
          {push && <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={test}>Test connection</Button>}
          {push && !editing && <Button type="button" variant="outline" className="min-h-11" onClick={() => setEditing(true)}>Change</Button>}
          <Button type="button" variant="ghost" className="min-h-11 text-destructive" disabled={pending} onClick={async () => {
            if (await confirm({ title: "Remove the storage?", description: "Nothing more is sent there, and its login is deleted.", confirmLabel: "Remove storage" })) run(async () => { unwrap(await removeExportDestination(id)); toast.success("Storage removed"); }, "Not removed");
          }}>Remove</Button>
        </div>
      )}
      {form && (
        <form onSubmit={save} className="space-y-3">
          <Field>
            <FieldLabel htmlFor="dest-kind">Kind of storage</FieldLabel>
            <NativeSelect id="dest-kind" className="w-full" value={kind} onChange={(e) => setKind(e.target.value as "s3" | "sftp")}>
              <option value="s3">S3-compatible</option>
              <option value="sftp">SFTP</option>
            </NativeSelect>
          </Field>
          {kind === "s3" ? (
            <>
              <Text {...field("endpoint")} label="Endpoint (https address)" type="url" required />
              <Text {...field("region")} label="Region (optional)" />
              <Text {...field("bucket")} label="Bucket" required />
              <Text {...field("prefix")} label="Folder in the bucket (optional)" />
              <Text {...field("accessKeyId")} label="Access key ID" required />
              <Text {...field("secretKey")} label="Secret access key" type="password" autoComplete="new-password" required help="Stored sealed and never shown again." />
            </>
          ) : (
            <>
              <Text {...field("host")} label="Server" required />
              <Text {...field("port")} label="Port (22 if empty)" type="number" inputMode="numeric" min={1} max={65535} />
              <Text {...field("folder")} label="Folder (optional)" />
              <Text {...field("user")} label="User" required />
              <Field>
                <FieldLabel htmlFor="dest-sign-in">Sign in with</FieldLabel>
                <NativeSelect id="dest-sign-in" className="w-full" value={signIn} onChange={(e) => setSignIn(e.target.value as "password" | "key")}>
                  <option value="password">a password</option>
                  <option value="key">a private key</option>
                </NativeSelect>
              </Field>
              {signIn === "password" ? (
                <Text {...field("password")} label="Password" type="password" autoComplete="new-password" required help="Stored sealed and never shown again." />
              ) : (
                <>
                  <Field>
                    <FieldLabel htmlFor="dest-privateKey">Private key</FieldLabel>
                    <Textarea id="dest-privateKey" className="font-mono text-base md:text-sm" rows={5} value={v.privateKey ?? ""} onChange={(e) => field("privateKey").onChange(e.target.value)} autoComplete="off" spellCheck={false} required />
                    <FieldDescription>Stored sealed and never shown again.</FieldDescription>
                  </Field>
                  <Text {...field("passphrase")} label="Passphrase of the key (optional)" type="password" autoComplete="new-password" />
                </>
              )}
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="min-h-11" disabled={pending}>Save storage</Button>
            {saved && <Button type="button" variant="ghost" className="min-h-11" onClick={() => setEditing(false)}>Cancel</Button>}
          </div>
        </form>
      )}
      {dialog}
    </SettingsSection>
  );
}
