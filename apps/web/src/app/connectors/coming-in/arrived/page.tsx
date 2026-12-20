// Connections → Coming in → What arrived (spec 0095; GLOSSARY: Source): the latest messages that came in, by any way.
// Security: the log is the one the former Sources screen read (see ../data.ts): outside the demo only the person's own.
import { format } from "date-fns";
import type { IntakeEntry } from "@ziffr/core/types";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SettingsSection } from "@/components/page-templates";
import { SubPage } from "../../rows";
import { comingIn } from "../data";

/** How many of the latest entries are listed. */
const SHOWN = 20;

const WAY: Record<string, string> = { slack: "Slack", mail: "Email", teams: "Teams", telegram: "Telegram", whatsapp: "WhatsApp", web_form: "Web form", api: "Program" };

export default async function ArrivedPage() {
  const { log, metricNames } = await comingIn();
  const latest = [...log].sort((a, b) => +new Date(b.at) - +new Date(a.at)).slice(0, SHOWN);
  return (
    <SubPage tab="coming-in">
      <SettingsSection title="What arrived" description={latest.length ? "The latest values you sent, newest first. A Metric’s History says who sent each value." : "Nothing yet. A Metric’s History says who sent each value and how."}>
        {latest.length ? <Log entries={latest} metricNames={metricNames} /> : null}
      </SettingsSection>
    </SubPage>
  );
}

/** The entries as a table; a pasted one is marked "pasted", or "pasted as history" when it was recorded as one (spec 0026). */
function Log({ entries, metricNames }: { entries: IntakeEntry[]; metricNames: Record<number, string> }) {
  return (
    <div className="overflow-x-auto">
      <Table className="w-full text-sm">
        <TableHeader className="text-left text-xs text-muted-foreground">
          <TableRow>{["When", "Metric", "Sent", "What happened"].map((h) => <TableHead key={h} scope="col" className="whitespace-normal pb-2 font-normal">{h}</TableHead>)}</TableRow>
        </TableHeader>
        <TableBody>
          {entries.map((l) => (
            <TableRow key={l.id} className="border-t align-top">
              <TableCell className="whitespace-nowrap py-2 pr-3 text-muted-foreground">{format(new Date(l.at), "d MMM HH:mm")}<span className="block text-xs">{WAY[l.source] ?? l.source}</span></TableCell>
              <TableCell className="whitespace-normal py-2 pr-3">{l.metric_id ? (metricNames[l.metric_id] ?? "–") : "–"}</TableCell>
              <TableCell className="whitespace-normal py-2 pr-3">
                <span className="whitespace-pre-wrap break-words">{l.raw}</span>
                {l.marks?.includes("paste") && <span className="block text-xs text-muted-foreground">{l.marks.includes("import") ? "pasted as history" : "pasted"}</span>}
              </TableCell>
              <TableCell className="whitespace-normal py-2 text-xs text-muted-foreground">{l.detail}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
