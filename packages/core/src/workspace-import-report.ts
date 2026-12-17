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
import { emptyIndex, type ContentItem, type ImportContents, type ImportIndex, type ImportKind, type ImportNarrowing, type LeftOutRecord } from "./workspace-import-selection";

/** The most Metrics and Contacts a report lists one by one; the totals are always complete. */
export const REPORT_LIST_MAX = 10_000;
/** The most Metrics the report remembers for one dashboard, deck or Workflow, and for all of them together. Past either, the
 * kind comes in whole (no tick for single records), so a file cannot make the report, or its answer, grow without bound. */
export const REPORT_USES_PER_ITEM_MAX = 1_000;
/** The most Metric references the report keeps over all dashboards, decks and Workflows together. */
export const REPORT_USES_TOTAL_MAX = 300_000;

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
  /** Every Metric, dashboard, deck, Workflow, Theme and person of the file by name, for the chooser (at most REPORT_LIST_MAX of a kind; `listed` says which are all). Not part of the digest: the file alone decides it. */
  contents: ImportContents;
  /** Only when a selection narrows the file: what goes in and what is left out by name and why. Part of the digest, so a confirmation holds for this selection only. */
  selected?: { chosen: ImportNarrowing["chosen"]; leftOut: LeftOutRecord[] };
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
  private usesTotal = 0;
  /** What the chooser and a selection need to know about the file, by label. */
  readonly index: ImportIndex = emptyIndex();
  private readonly byLabel = new Map<string, ImportIndex["metrics"][number]>();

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
        this.index.metrics.push({ n: this.index.metrics.length + 1, label: r.id, key: r.key, name: r.metric.name, group: r.tags?.[0] ?? null, values: 0, lastPeriod: null, formulaKeys: [...(r.metric.formula ?? "").matchAll(/\{([a-z0-9-]+)\}/g)].map((m) => m[1]!) });
        this.byLabel.set(r.id, this.index.metrics[this.index.metrics.length - 1]!);
        return;
      case "total":
        this.index.totals.set(r.metric, r.parts.map((p) => p.metric));
        return;
      case "theme":
        this.index.themes.push({ n: this.index.themes.length + 1, label: r.id, name: r.theme.name });
        return;
      case "dashboard":
        this.index.dashboards.push({ n: this.index.dashboards.length + 1, label: r.id, name: r.dashboard.name, uses: this.keepUses("dashboards", [...r.slots.flat(), ...(r.metricSet ?? [])]) });
        return;
      case "deck":
        this.index.decks.push({ n: this.index.decks.length + 1, label: r.id, name: r.deck.name, uses: this.keepUses("decks", r.slots.flat()), ...(r.theme !== undefined ? { theme: r.theme } : {}) });
        return;
      case "workflow":
        this.index.workflows.push({ n: this.index.workflows.length + 1, label: r.id, name: r.workflow.name, uses: this.keepUses("workflows", r.metrics) });
        return;
      case "person":
        this.invitations += 1;
        this.index.people.push({ n: this.index.people.length + 1, label: r.id, name: r.name, role: r.role });
        return;
      case "value": {
        const m = this.metrics.get(r.metric);
        // A value of a Metric the file never listed is the import's problem to refuse; here it only is not counted twice.
        if (!m) return;
        m.values += 1;
        const x = this.byLabel.get(r.metric);
        if (x) {
          x.values += 1;
          // A period is its start date, so the later one sorts last.
          if (x.lastPeriod === null || r.period > x.lastPeriod) x.lastPeriod = r.period;
        }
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

  /** The Metrics one record uses, without repeats; when the list is too long (alone or with the others) it is not kept and the kind is marked as cut. */
  private keepUses(kind: "dashboards" | "decks" | "workflows", labels: string[]): string[] {
    const set = new Set(labels);
    if (set.size > REPORT_USES_PER_ITEM_MAX || this.usesTotal + set.size > REPORT_USES_TOTAL_MAX) {
      this.index.cut[kind] = true;
      return [];
    }
    this.usesTotal += set.size;
    return [...set];
  }

  /** The chooser's list of the file: every record by name, in the file's order. */
  contents(): ImportContents {
    const ord = new Map(this.index.metrics.map((m) => [m.label, m.n] as const));
    const uses = (labels: string[]) => labels.flatMap((l) => (ord.has(l) ? [ord.get(l)!] : []));
    const cap = <T>(list: T[]) => list.slice(0, REPORT_LIST_MAX);
    const i = this.index;
    const kinds: Record<ImportKind, ContentItem[]> = {
      metrics: i.metrics.map((m) => ({ n: m.n, name: m.name, group: m.group, values: m.values, lastPeriod: m.lastPeriod })),
      dashboards: i.dashboards.map((d) => ({ n: d.n, name: d.name, uses: uses(d.uses) })),
      decks: i.decks.map((d) => ({ n: d.n, name: d.name, uses: uses(d.uses) })),
      workflows: i.workflows.map((w) => ({ n: w.n, name: w.name, uses: uses(w.uses) })),
      themes: i.themes.map((t) => ({ n: t.n, name: t.name })),
      people: i.people.map((p) => ({ n: p.n, name: p.name, role: p.role })),
    };
    const listed = {} as Record<ImportKind, boolean>;
    for (const k of Object.keys(kinds) as ImportKind[]) {
      listed[k] = kinds[k].length <= REPORT_LIST_MAX;
      kinds[k] = cap(kinds[k]);
    }
    // A dashboard, deck or Workflow whose Metrics were not all kept comes in whole, and so do the Metrics: without the full list nothing can say which one needs a Metric that was unticked.
    if (i.cut.dashboards || i.cut.decks || i.cut.workflows) listed.metrics = false;
    for (const k of ["dashboards", "decks", "workflows"] as const) if (i.cut[k]) listed[k] = false;
    return { ...kinds, listed };
  }

  /** The report. With a selection, `plan` is what it makes of the file: the digest then holds for this selection only. */
  build(plan?: ImportNarrowing): ImportReport {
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
      ...(plan ? { selected: { chosen: plan.chosen, leftOut: plan.leftOut.slice(0, REPORT_LIST_MAX) } } : {}),
    };
    return { ...body, contents: this.contents(), confirmation: confirmationOf(body) };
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
