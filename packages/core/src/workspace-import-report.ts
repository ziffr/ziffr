// The dry-run report of an import of a Workspace Export (spec 0111 ticket 4; GLOSSARY: Workspace Export, Import, Contact,
// Value Note, Lock, Alert): what a file would make, said before anything is written. It holds counts and sums per kind of
// record and per Metric, the Contacts' list (name and address, since an address is personal data the importing Owner must
// see first, spec 0111 Q4), what the import leaves out and why, and a confirmation: a digest of all of it, which the person
// hands back to start the import. A file whose report changed since it was shown (another file, a changed one) has another
// confirmation and starts nothing.
// Security: the report is built from the file, which is untrusted: it only counts and adds, keeps names as text (the page
// escapes them) and never keeps a chat link, a key or a token (the reader refuses those fields before this sees a line).
// Nothing here writes anywhere.
import { createHash } from "node:crypto";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";

/** The most Metrics and Contacts a report lists one by one; the totals are always complete. */
export const REPORT_LIST_MAX = 5_000;

/** Why a kind of record is not brought in, in words for the person. Every kind of version 4 has an answer here or is written. */
export const LEFT_OUT: Record<string, string> = {
  offer: "Offers are made again by the people who may make them; a file never makes one.",
  approval: "Open Approvals are not brought in yet: the values stay, with no task waiting on them. Ask for them again after the import.",
  decision: "Decided Approvals are not brought in yet.",
  thread: "Threads are not brought in yet: the discussion stays in the Workspace you export from.",
  snapshot: "Snapshots are not brought in yet: they are fixed numbers that must not be rebuilt from today's values.",
  retention: "A Retention can delete numbers, so it is never switched on by an import: set it again after you have checked the numbers.",
  standin: "Stand-ins are not brought in yet: they stay off until both people have joined, and you choose them again then.",
};

/** Counts and the sum of one Metric's values, as the file lists them. */
export type MetricFigures = { label: string; name: string; values: number; sum: number; sumAbs: number };
/** A Contact as the report shows it: name, address when there is one, and how many Metrics they submit. */
export type ReportContact = { name: string; email: string | null; submits: number };
/** What is left out of the import, how many records, and why. */
export type LeftOut = { kind: string; count: number; why: string };

/** The dry-run report. */
export type ImportReport = {
  /** The format's version: 1 to 4. */
  version: number;
  workspaceName: string;
  /** Records of each kind in the file. */
  counts: Record<string, number>;
  /** The Metrics with their value counts and sums (at most REPORT_LIST_MAX; `metricsListed` says if it is all). */
  metrics: MetricFigures[];
  metricsListed: boolean;
  /** All values of the file and their sum, over every Metric. */
  valuesTotal: { count: number; sum: number };
  /** The Contacts' list: shown before anything is made. A chat link never travels, so none is here. */
  contacts: ReportContact[];
  contactsListed: boolean;
  /** Kinds of record the import brings in, and the ones it leaves out with the reason. */
  leftOut: LeftOut[];
  /** People of the file, up to one of whom is the importer; the others become held invitations, which send nothing until Invite everyone is pressed. */
  invitations: number;
  /** Whether the person must confirm this report before anything is written: every file of version 4. */
  mustConfirm: boolean;
  /** A digest of the report: handed back to start the import. */
  confirmation: string;
};

/** Collects the report while the file is read, one record at a time, holding no record. */
export class ReportBuilder {
  private readonly counts: Record<string, number> = {};
  private readonly metrics = new Map<string, MetricFigures>();
  private readonly contacts: ReportContact[] = [];
  private contactCount = 0;
  private values = 0;
  private sum = 0;
  private name = "";
  private version = 0;
  private invitations = 0;

  /** Takes one record. */
  add(r: WorkspaceExportRecord): void {
    this.counts[r.kind] = (this.counts[r.kind] ?? 0) + 1;
    switch (r.kind) {
      case "header":
        this.name = r.workspace.name;
        this.version = Number(/\/(\d+)$/.exec(r.format)?.[1] ?? 0);
        return;
      case "metric":
        this.metrics.set(r.id, { label: r.id, name: r.metric.name, values: 0, sum: 0, sumAbs: 0 });
        return;
      case "person":
        this.invitations += 1;
        return;
      case "value": {
        const m = this.metrics.get(r.metric);
        // A value of a Metric the file never listed is the import's problem to refuse; here it only is not counted twice.
        if (!m) return;
        m.values += 1;
        m.sum += r.value;
        m.sumAbs += Math.abs(r.value);
        this.values += 1;
        this.sum += r.value;
        return;
      }
      case "contact":
        this.contactCount += 1;
        if (this.contacts.length < REPORT_LIST_MAX) this.contacts.push({ name: r.name, email: r.email ?? null, submits: r.submits.length });
        return;
      default:
        return;
    }
  }

  /** The report. */
  build(): ImportReport {
    const leftOut: LeftOut[] = Object.entries(LEFT_OUT).flatMap(([kind, why]) => (this.counts[kind] ? [{ kind, count: this.counts[kind]!, why }] : []));
    const metrics = [...this.metrics.values()];
    const body = {
      version: this.version,
      workspaceName: this.name,
      counts: Object.fromEntries(Object.entries(this.counts).sort(([a], [b]) => (a < b ? -1 : 1))),
      metrics: metrics.slice(0, REPORT_LIST_MAX),
      metricsListed: metrics.length <= REPORT_LIST_MAX,
      valuesTotal: { count: this.values, sum: this.sum },
      contacts: this.contacts,
      contactsListed: this.contactCount <= REPORT_LIST_MAX,
      leftOut,
      invitations: this.invitations,
      mustConfirm: this.version >= 4,
    };
    return { ...body, confirmation: confirmationOf(body) };
  }
}

/** The digest of a report's body: what a person hands back to confirm they saw exactly this report (the Workspace import and the Organisation import both use it). */
export function confirmationOf(body: unknown): string {
  return createHash("sha256").update(JSON.stringify(body)).digest("hex");
}

/** Whether two sums agree: float sums added in another order differ in the last digits, never in a digit that matters. */
export function sumsAgree(a: number, b: number, sumAbs: number): boolean {
  return Math.abs(a - b) <= 1e-9 * Math.max(1, sumAbs);
}
