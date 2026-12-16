// Audit (spec 0084 ticket B7; GLOSSARY: Installation Admin): every action on this Installation by who (an id), what, which id,
// when and from which network address. Never a name, an email address or content. Not found for everyone but an
// Installation Admin; the core checks again.
import Link from "next/link";
import { AUDIT_KINDS, installationAuditPage } from "@ziffr/core/installation-audit";
import { RelativeTime } from "@/components/relative-time";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { panelPageActor } from "@/lib/installation";
import { panelPath } from "@/lib/panel-routes";
import { PanelBadge } from "../panel-list";
import { PanelShell } from "../panel-nav";

type Query = { person?: string; kind?: string; target?: string; from?: string; to?: string; page?: string };

export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const path = panelPath("audit");
  const actor = await panelPageActor(path);
  const query = await searchParams;
  const { lines, total, page, pages, used } = await installationAuditPage(actor, query);
  const href = (n: number) => `${path}?${new URLSearchParams({ ...Object.fromEntries(Object.entries(used).filter(([, v]) => v)), page: String(n) }).toString()}`;
  const any = Object.values(used).some(Boolean);
  return (
    <PanelShell current="audit" title="Audit" sub="Every action on this Ziffr, by id, kind and time. No names, email addresses or content. Only Installation Admins see this page.">
      <form action={path} method="get" className="mb-4 grid layout-reading gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Person (id)"><Input name="person" defaultValue={used.person} maxLength={36} className="font-mono text-base md:text-sm" /></Field>
        <Field label="About (id)"><Input name="target" defaultValue={used.target} maxLength={36} className="font-mono text-base md:text-sm" /></Field>
        <Field label="Action">
          <NativeSelect name="kind" defaultValue={used.kind} className="w-full">
            <NativeSelectOption value="">Any</NativeSelectOption>
            {AUDIT_KINDS.map((k) => <NativeSelectOption key={k} value={k}>{k}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
        <Field label="From day"><Input type="date" name="from" defaultValue={used.from} className="text-base md:text-sm" /></Field>
        <Field label="To day"><Input type="date" name="to" defaultValue={used.to} className="text-base md:text-sm" /></Field>
        <div className="flex items-end gap-2">
          <Button type="submit" variant="outline">Filter</Button>
          {any && <Link href={path} className={buttonVariants({ variant: "ghost" })}>Show all</Link>}
        </div>
      </form>
      {lines.length ? (
        <Table>
          <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Action</TableHead><TableHead>Person</TableHead><TableHead>About</TableHead><TableHead>Address</TableHead></TableRow></TableHeader>
          <TableBody>
            {lines.map((l) => (
              <TableRow key={l.id}>
                <TableCell className="whitespace-nowrap"><RelativeTime at={l.at} /></TableCell>
                <TableCell><PanelBadge>{l.kind}</PanelBadge></TableCell>
                <TableCell className="break-all font-mono text-xs">{l.actorId ?? "Ziffr"}</TableCell>
                <TableCell className="break-all font-mono text-xs">{l.targetId ?? ""}</TableCell>
                <TableCell className="font-mono text-xs">{l.networkAddress ?? ""}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : <p className="text-sm">{any ? "No line matches this." : "Nothing recorded yet."}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
        <p className="text-muted-foreground">{total.toLocaleString("en-US")} {total === 1 ? "line" : "lines"}{pages > 1 ? `, page ${page} of ${pages}` : ""}</p>
        {page > 1 && <Link href={href(page - 1)} className={buttonVariants({ variant: "outline" })}>Previous</Link>}
        {page < pages && <Link href={href(page + 1)} className={buttonVariants({ variant: "outline" })}>Next</Link>}
      </div>
    </PanelShell>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="text-xs text-muted-foreground"><span className="mb-1 block">{label}</span>{children}</label>;
}
