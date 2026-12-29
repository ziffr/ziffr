// Importing a Workspace Export against the real database (spec 0040, ticket 9): the file becomes a new Workspace through
// the core's ordinary operations, sealed under its own key; a bad file or a stopped job leaves nothing; people are
// held invitations that send nothing until the Owner invites them; nothing of the file is an id or reaches HTML raw.
import { hashToken } from "./link-token";
import { randomUUID } from "node:crypto";
import { stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it } from "vitest";
import type { DashboardTemplateFile } from "@ziffr/pack/dashboard-template-file";
import type { DeckTemplateFile } from "@ziffr/pack/deck-template-file";
import type { WorkflowTemplateFile } from "@ziffr/pack/workflow-template-file";
import type { ThemeFile } from "@ziffr/pack/theme-file";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import { db } from "./db";
import { createMetric } from "./metrics";
import { writeFormula } from "./pack-setup";
import { openRows } from "./sealed-columns";
import { metricHistory } from "./dashboards";
import { workspaceCipher } from "./workspace-keys";
import { readWorkspaceExportAll, writeWorkspaceExportAll } from "./workspace-export-file";
import { exportWorkspace } from "./workspace-export";
import { workspaceAppLook } from "./app-look-choice";
import { beginImport, claimUpload, importLimits, importStatus, ImportProblem, Labels, previewWorkspaceImport, startWorkspaceImport, STALE_SECONDS, touchUpload } from "./workspace-import";
import { acceptInvitation, inviteEveryone, invitationFor, openInvitations, setHeldRole } from "./invitations";
import { workspace } from "./test/db-fixtures";
import { NOTE_MAX, noteEntries } from "./value-note-store";
import { writeNote } from "./workspace-import-after";

const cleanups: (() => Promise<void>)[] = [];
const made: string[] = [];
afterEach(async () => {
  for (const id of made.splice(0)) {
    await db().from("breakdown_rows").delete().eq("workspace_id", id);
    await db().from("observations").delete().eq("workspace_id", id);
    const { data: contacts } = await db().from("contacts").select("person_id").eq("workspace_id", id);
    await db().from("workspaces").delete().eq("id", id);
    if (contacts?.length) await db().from("profiles").delete().in("id", contacts.map((c) => c.person_id));
  }
  for (const c of cleanups.splice(0)) await c();
  delete process.env.ZIFFR_CLOUD_KEY;
});

const metricDoc = { format: "ziffr.metric/1", name: "Orders", period: "month", aggregation: "sum", polarity: "higher" } as const;
const themeDoc: ThemeFile = { format: "ziffr.theme/1", name: "Calm", colors: { canvas: "#ffffff", surface: "#f5f5f5", ink: "#111111", muted: "#777777", rule: "#dddddd", accent: "#2255ee", good: "#118833", bad: "#cc2222", band: "#e6eeff", data: ["#2255ee"] }, fonts: { heading: "inter", body: "inter", figures: "inter" }, radius: 6, cards: "flat" };
const dashDoc: DashboardTemplateFile = { format: "ziffr.dashboard-template/1", name: "Sales <b>board</b>", slots: [{ label: "Orders" }], widgets: [{ view: "number", slots: [0], x: 0, y: 0, w: 4, h: 3 }] };
const flowDoc: WorkflowTemplateFile = { format: "ziffr.workflow-template/1", name: "Monthly", dueWorkingDays: 3, steps: [{ type: "remind", daysBefore: 1 }, { type: "approve", approvers: 2 }, { type: "publish", lock: false }] };
const deckDoc: DeckTemplateFile = { format: "ziffr.deck-template/1", name: "Review", slots: [{ label: "Orders" }], slides: [{ shapes: [{ shape: "text", x: 10, y: 10, w: 300, text: ["Hello"] }] }] };

/** A sound file of a small Workspace, with the importer's own address among its people. */
const records = (importerEmail: string): WorkspaceExportRecord[] => [
  { kind: "header", format: "ziffr.workspace-export/1", ziffr: "0.40.0", exportedAt: "2026-11-22T10:00:00Z", workspace: { name: "Acme <script>alert(1)</script>", timeZone: "Europe/Berlin", yearStart: 4 } },
  { kind: "group", id: "g1", name: "Sales" },
  { kind: "theme", id: "t1", theme: themeDoc },
  { kind: "person", id: "me", name: "The importer", email: importerEmail, role: "admin", groups: ["g1"] },
  { kind: "person", id: "ada", name: "Ada <i>Lovelace</i>", email: "ada@example.com", role: "member", groups: ["g1"] },
  { kind: "person", id: "gus", name: "Gus", email: "gus@example.com", role: "guest" },
  { kind: "metric", id: "m1", key: "orders", metric: metricDoc, tags: ["sales"], owner: "ada", submitters: ["me", "ada", "gus"] },
  { kind: "metric", id: "m2", key: "revenue", metric: { ...metricDoc, name: "Revenue", polarity: "lower" } },
  { kind: "metric", id: "m3", key: "avg", metric: { ...metricDoc, name: "Average", aggregation: "average", formula: "{revenue} / {orders}" } },
  { kind: "dashboard", id: "d1", dashboard: dashDoc, slots: [["m1"]] },
  { kind: "deck", id: "k1", deck: deckDoc, slots: [["m1"]], theme: "t1" },
  { kind: "workflow", id: "w1", workflow: flowDoc, metrics: ["m1", "m2"] },
  { kind: "share", of: { kind: "dashboard", id: "d1" }, with: { kind: "group", id: "g1" } },
  { kind: "share", of: { kind: "metric", id: "m1" }, with: { kind: "person", id: "ada" } },
  { kind: "target", metric: "m1", period: "2026-04-01", min: 10, max: 20 },
  { kind: "target", metric: "m2", period: "2026-04-01", max: 7 },
  { kind: "projection", metric: "m1", period: "2027-04-01", value: 12.5 },
  { kind: "value", metric: "m1", period: "2026-04-01", value: 14, recordedAt: "2026-05-01T08:00:00Z", source: "slack", submittedBy: "Ada", enteredBy: "Ben", breakdown: [{ label: "Berlin", value: 4, parent: "Germany" }, { label: "Germany", value: 9 }, { label: "France", value: 5 }] },
  { kind: "value", metric: "m1", period: "2026-07-01", value: 21.25 },
  { kind: "value", metric: "m3", period: "2026-04-01", value: 3 },
];

/** Writes the file to a temporary path, as the upload route does. */
async function fileOf(rs: WorkspaceExportRecord[]) {
  const path = join(tmpdir(), `ziffr-import-${randomUUID()}`);
  await writeFile(path, await writeWorkspaceExportAll(rs));
  return path;
}
async function importer(email = `owner-${randomUUID().slice(0, 8)}@example.test`) {
  const w = await workspace("Home");
  cleanups.push(w.cleanup);
  const person = await w.person("owner", { email });
  return { w, person, email };
}
async function run(person: string, rs: WorkspaceExportRecord[]) {
  const { id, done } = await startWorkspaceImport(person, await fileOf(rs));
  await done;
  const status = (await importStatus(person, id))!;
  if (status.workspaceId) made.push(status.workspaceId);
  return status;
}
const metricsOf = async (ws: string) => (await openRows("metrics", ws, (await db().from("metrics").select("id, slug, name, owner_id, formula, workflow_id, period").eq("workspace_id", ws).order("id")).data ?? [])) as { id: number; slug: string; name: string; owner_id: string; formula: string | null; workflow_id: number | null }[];

describe("a sound file", () => {
  it("becomes a new Workspace the person owns, written through the core's operations", async () => {
    const { w, person, email } = await importer();
    const status = await run(person, records(email));
    expect(status).toMatchObject({ status: "done", problem: null, workspaceName: "Acme <script>alert(1)</script>" });
    const ws = status.workspaceId!;
    expect(status.counts).toMatchObject({ groups: 1, themes: 1, people: 3, metrics: 3, dashboards: 1, decks: 1, workflows: 1, shares: 2, targets: 2, projections: 1, values: 2, derivedValuesSkipped: 1 });
    // Open for use, with the person as its Owner and the file's settings.
    const { data: row } = await db().from("workspaces").select("name, importing_at, time_zone, year_start_month, keyed_at").eq("id", ws).single();
    expect(row).toMatchObject({ name: "Acme <script>alert(1)</script>", importing_at: null, time_zone: "Europe/Berlin", year_start_month: 4 });
    expect((await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", person).single()).data?.role).toBe("owner");
    const metrics = await metricsOf(ws);
    expect(metrics).toHaveLength(3);
    // Every Metric is the importer's; the Derived one has its formula by the new slugs; the Workflow was set on the plain ones.
    expect(metrics.every((m) => m.owner_id === person)).toBe(true);
    const [orders, revenue, avg] = metrics;
    expect(avg.formula).toBe(`{${revenue.slug}} / {${orders.slug}}`);
    const { data: flows } = await db().from("workflows").select("id, config").eq("workspace_id", ws);
    expect(flows).toHaveLength(1);
    expect(metrics.filter((m) => m.workflow_id === flows![0].id).map((m) => m.name)).toEqual(["Orders", "Revenue"]);
    // The approvers are the Owner until people join.
    expect(JSON.stringify(flows![0].config)).toContain(person);
    // The values, sealed under the new key, with their Breakdown and recording time; none for the Derived Metric.
    const cipher = await workspaceCipher(ws);
    const { data: obs } = await db().from("observations").select("id, metric_id, period_start, value, value_sealed, imported, source, created_at, submitter_id, submitted_by_name, entered_by_name").eq("workspace_id", ws).order("period_start");
    expect(obs).toHaveLength(2);
    expect(obs!.every((o) => o.imported && o.submitter_id === null)).toBe(true);
    if (cipher.sealing) expect(obs!.every((o) => o.value === null && typeof o.value_sealed === "string")).toBe(true);
    const opened = await openRows("observations", ws, obs!, "complete");
    expect(opened.map((o) => o.value)).toEqual([14, 21.25]);
    // Who sent it stays as a name, sealed for its row (opened only with this Workspace's key); a value without one has none.
    expect(opened.map((o) => o.submitted_by_name)).toEqual(["Ada", null]);
    // Who entered it for them stays as a sealed name too (spec 0046).
    expect(opened.map((o) => o.entered_by_name)).toEqual(["Ben", null]);
    if (cipher.sealing) {
      expect(obs![0].submitted_by_name).not.toBe("Ada");
      expect((await openRows("observations", w.id, obs!, "complete")).map((o) => o.submitted_by_name)).toEqual([null, null]);
    }
    // Sealed under this Workspace's own key: another Workspace's key (the importer's own) opens none of it.
    if (cipher.sealing) expect((await openRows("observations", w.id, obs!, "complete")).map((o) => o.value)).toEqual([null, null]);
    expect(new Date(obs![0].created_at as string).toISOString()).toBe("2026-05-01T08:00:00.000Z");
    const { data: parts } = await db().from("breakdown_rows").select("id, parent_id, label, label_index, value, value_sealed").eq("workspace_id", ws).order("position");
    const rows = await openRows("breakdown_rows", ws, parts!);
    // A part of another row (spec 0041, ticket 12) is written under its parent, which comes first.
    expect(rows.map((p) => [p.label, p.value])).toEqual([["Germany", 9], ["France", 5], ["Berlin", 4]]);
    expect(rows.map((p) => p.parent_id)).toEqual([null, null, rows[0].id]);
    // A lower-is-better Metric's target is the file's upper end.
    const { data: targets } = await db().from("series_values").select("metric_id, kind, period_start, value, value_sealed").eq("workspace_id", ws);
    expect(targets).toHaveLength(3);
    // The tag, the Group and its Share, the dashboard and the deck, which Ziffr makes about its Metric.
    expect((await db().from("groups").select("name").eq("workspace_id", ws).eq("name", "Sales")).data).toHaveLength(1);
    expect((await db().from("dashboards").select("id").eq("workspace_id", ws)).data).toHaveLength(1);
    const { data: decks } = await db().from("decks").select("document, made, theme_id").eq("workspace_id", ws);
    expect(decks![0].made).toBe(true);
    expect(JSON.stringify(decks![0].document)).toContain(`"metrics":[${orders.id}]`);
    expect(decks![0].theme_id).not.toBeNull();
    // The importer is in the Group the file named for them, and is a Submitter; nobody is invited by an email of theirs.
    const { data: inGroup } = await db().from("group_members").select("user_id").eq("workspace_id", ws).eq("user_id", person);
    expect(inGroup).toHaveLength(1);
    const { data: tokens } = await db().from("tokens").select("submitter_id").eq("metric_id", orders.id);
    expect(tokens!.map((t) => t.submitter_id)).toEqual([person]);
    // The name stays off the history read that goes to browsers, and off every read but the Metric page's own.
    const history = await metricHistory({ personId: person, workspaceId: ws, role: "owner" }, orders.id);
    expect(JSON.stringify(history)).not.toContain("Ada");
    expect(history.observations.every((o) => !("submitted_by_name" in o) && !("entered_by_name" in o))).toBe(true);
    expect(JSON.stringify(history)).not.toContain("Ben");
    // The audit line says it was imported.
    expect((await db().from("audit_events").select("kind").eq("workspace_id", ws).eq("kind", "workspace.imported")).data).toHaveLength(1);
  });

  it("holds the other people as invitations that send nothing and cannot be accepted, until the Owner invites everyone", async () => {
    const { w, person, email } = await importer();
    const status = await run(person, records(email));
    const ws = status.workspaceId!;
    const actor = { personId: person, workspaceId: ws, role: "owner" as const };
    const held = await openInvitations(actor);
    expect(held.map((i) => [i.email, i.role, i.name, Boolean(i.held_at)]).sort()).toEqual([["ada@example.com", "member", "Ada <i>Lovelace</i>", true], ["gus@example.com", "guest", "Gus", true]]);
    expect(JSON.stringify(held)).not.toMatch(/token|import_plan|groups/);
    const { data: raw } = await db().from("invitations").select("id, email, email_sends").eq("workspace_id", ws);
    expect(raw!.every((r) => r.email_sends === 0)).toBe(true);
    const ada = raw!.find((r) => r.email === "ada@example.com")!;
    // Only a hash is kept, so the test gives this invitation a secret it knows.
    const adaToken = "held-ada-secret-held-ada-secret";
    await db().from("invitations").update({ token_hash: hashToken(adaToken) }).eq("id", ada.id);
    // Not usable while held: its page says so, and joining is refused.
    expect((await invitationFor(adaToken))!.usable).toBe(false);
    const stranger = await w.person("member", { email: "ada@example.com" });
    await expect(acceptInvitation({ personId: stranger, verifiedEmail: "ada@example.com" }, adaToken)).rejects.toThrow(/does not work any more/);
    // Only the Owner invites everyone; mail is off here, so nothing goes out but every invitation is released.
    await expect(inviteEveryone({ ...actor, role: "admin" })).rejects.toThrow(/Only the Owner/);
    // The Owner may change a role before anyone is invited; nobody else may, and a released one is no longer held.
    await expect(setHeldRole({ ...actor, role: "admin" }, raw![0].id as number, "guest")).rejects.toThrow(/Only the Owner/);
    await setHeldRole(actor, (await db().from("invitations").select("id").eq("token_hash", hashToken(adaToken)).single()).data!.id as number, "admin");
    expect((await db().from("invitations").select("role").eq("token_hash", hashToken(adaToken)).single()).data?.role).toBe("admin");
    expect(await inviteEveryone(actor)).toEqual({ released: 2, emailed: 0 });
    await expect(setHeldRole(actor, (await db().from("invitations").select("id").eq("token_hash", hashToken(adaToken)).single()).data!.id as number, "guest")).rejects.toThrow();
    expect(await inviteEveryone(actor)).toEqual({ released: 0, emailed: 0 });
    expect((await invitationFor(adaToken))!.usable).toBe(true);
    // Joining applies what the file said of Ada: her Group, what was shared with her, the Metric she owned and sent values for.
    await acceptInvitation({ personId: stranger, verifiedEmail: "ada@example.com" }, adaToken);
    const orders = (await metricsOf(ws))[0];
    expect((await db().from("metrics").select("owner_id").eq("id", orders.id).single()).data?.owner_id).toBe(stranger);
    expect((await db().from("tokens").select("submitter_id").eq("metric_id", orders.id).eq("submitter_id", stranger)).data).toHaveLength(1);
    expect((await db().from("group_members").select("user_id").eq("workspace_id", ws).eq("user_id", stranger)).data).toHaveLength(1);
    expect((await db().from("shares").select("object_type").eq("workspace_id", ws).eq("user_id", stranger).eq("object_type", "metric")).data).toHaveLength(1);
  });

  it("never lets the Workspace's name or a person's name into an email as markup", async () => {
    const { person, email } = await importer();
    const status = await run(person, records(email));
    const sent: { text: string; html?: string; subject: string }[] = [];
    const saved = { smtp: process.env.ZIFFR_SMTP_URL, from: process.env.ZIFFR_MAIL_FROM, site: process.env.ZIFFR_SITE_URL };
    Object.assign(process.env, { ZIFFR_SMTP_URL: "smtp://localhost:1", ZIFFR_MAIL_FROM: "ziffr@example.test", ZIFFR_SITE_URL: "https://ziffr.example.test" });
    try {
      await inviteEveryone({ personId: person, workspaceId: status.workspaceId!, role: "owner" }, async (m) => { sent.push(m); return { messageId: "x" }; });
    } finally {
      for (const [k, v] of [["ZIFFR_SMTP_URL", saved.smtp], ["ZIFFR_MAIL_FROM", saved.from], ["ZIFFR_SITE_URL", saved.site]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
    expect(sent).toHaveLength(2);
    for (const m of sent) {
      expect(m.html ?? "").not.toContain("<script>");
      expect(m.html ?? "").not.toMatch(/<i>Lovelace/);
      expect(m.subject).not.toContain("<script>");
    }
  });
});

describe("a file that carries a Stage", () => {
  it("gives the new Workspace the same label", async () => {
    const { person, email } = await importer();
    const [header, ...rest] = records(email);
    const head = header as Extract<WorkspaceExportRecord, { kind: "header" }>;
    const status = await run(person, [{ ...head, workspace: { ...head.workspace, stage: "test" } }, ...rest]);
    expect(status).toMatchObject({ status: "done", problem: null });
    expect((await db().from("workspaces").select("stage").eq("id", status.workspaceId!).single()).data?.stage).toBe("test");
  });
});

describe("a file with saved App Looks (spec 0121)", () => {
  const look = (colour: string) => ({ light: { "--color-primary": colour, "--color-primary-foreground": "#FFFFFF" } });
  const withLooks = (email: string, red: Record<string, unknown>): WorkspaceExportRecord[] => {
    const [header, ...rest] = records(email);
    const head = header as Extract<WorkspaceExportRecord, { kind: "header" }>;
    return [{ ...head, format: "ziffr.workspace-export/7" }, { kind: "app_look", id: "al1", name: "Red", look: red, applied: true }, { kind: "app_look", id: "al2", name: "Blue", look: look("#1B4D8A") }, ...rest];
  };

  it("adds them to the new Workspace, applies the marked one, and an export carries them again", async () => {
    const { person, email } = await importer();
    const rs = withLooks(email, look("#8A1538"));
    const report = await previewWorkspaceImport(person, await claimUpload(person), await fileOf(rs));
    const { id, done } = await startWorkspaceImport(person, await fileOf(rs), { confirmation: report.confirmation });
    await done;
    const status = (await importStatus(person, id))!;
    if (status.workspaceId) made.push(status.workspaceId);
    expect(status).toMatchObject({ status: "done", problem: null });
    const ws = status.workspaceId!;
    const { data } = await db().from("app_looks").select("name, applied").eq("workspace_id", ws).order("created_at");
    expect(data).toEqual([{ name: "Red", applied: true }, { name: "Blue", applied: false }]);
    expect(await workspaceAppLook({ personId: person, workspaceId: ws, role: "owner" })).toMatchObject(look("#8A1538"));
    // A download asks for a real sign-in account.
    const password = `pw-${randomUUID()}`;
    const address = `auth-${randomUUID().slice(0, 8)}@example.test`;
    const { data: user } = await db().auth.admin.createUser({ email: address, password, email_confirm: true });
    cleanups.push(async () => { await db().auth.admin.deleteUser(user.user!.id); });
    await db().from("profiles").update({ auth_user_id: user.user!.id }).eq("id", person);
    await createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } }).auth.signInWithPassword({ email: address, password });
    const download = await exportWorkspace({ personId: person, workspaceId: ws, role: "owner" }, { gzip: false });
    const chunks: Uint8Array[] = [];
    for await (const c of download.stream) chunks.push(c);
    const out = (await readWorkspaceExportAll(Buffer.concat(chunks))).map((r) => r.record);
    expect(out[0]).toMatchObject({ format: "ziffr.workspace-export/7" });
    expect(out.filter((r) => r.kind === "app_look")).toMatchObject([{ kind: "app_look", id: "al1", name: "Red", look: look("#8A1538"), applied: true }, { kind: "app_look", id: "al2", name: "Blue", look: look("#1B4D8A") }]);
  });

  it("is refused whole when a look is not accepted", async () => {
    const { person, email } = await importer();
    const status = await run(person, withLooks(email, { light: { "--evil": "#000000" } }));
    expect(status.status).not.toBe("done");
    expect(status.workspaceId).toBeFalsy();
  });
});

describe("a file that names Font Sets", () => {
  it("applies the listed ones and leaves out any other key, without refusing the file", async () => {
    const { person, email } = await importer();
    const keys: Record<string, string> = { header: "a-later-set", dashboard: "surveys", deck: "inter" };
    const rs = records(email).map((r) => {
      if (r.kind === "header") return { ...r, workspace: { ...r.workspace, fontSet: keys.header } };
      return r.kind === "dashboard" || r.kind === "deck" ? { ...r, fontSet: keys[r.kind] } : r;
    });
    const status = await run(person, rs);
    expect(status).toMatchObject({ status: "done", problem: null });
    const ws = status.workspaceId!;
    expect((await db().from("workspaces").select("font_set").eq("id", ws).single()).data!.font_set).toBeNull();
    expect((await db().from("dashboards").select("font_set").eq("workspace_id", ws).single()).data!.font_set).toBeNull();
    expect((await db().from("decks").select("font_set").eq("workspace_id", ws).single()).data!.font_set).toBe("inter");
  });
});

describe("a long imported note", () => {
  it("is shortened to keep who wrote it", async () => {
    const w = await workspace();
    try {
      const owner = await w.person("owner");
      const m = await w.metric(owner);
      await w.value(m.id, "2026-09-01", 3, owner);
      const tally = { notes: 0, notesLeftOut: 0, unknownReferences: 0 } as Parameters<typeof writeNote>[3];
      await writeNote(w.actor(owner), { kind: "note", metric: "m", period: "2026-09-01", text: "x".repeat(NOTE_MAX), by: "Ada", at: "2026-09-02T08:00:00Z" } as Parameters<typeof writeNote>[1], m.id, tally);
      const [note] = await noteEntries(w.id, m.id);
      expect(note!.words).toHaveLength(NOTE_MAX);
      expect(note!.words!.endsWith("x (written by Ada, 2026-09-02)")).toBe(true);
    } finally {
      await w.cleanup();
    }
  });
});

describe("a file that is refused", () => {
  it("creates nothing: the problem names the line and no Workspace or key is left", async () => {
    const { person, email } = await importer();
    const before = (await db().from("workspaces").select("id", { count: "exact", head: true })).count;
    const lines = (await writeWorkspaceExportAll(records(email), { gzip: false })).toString().split("\n");
    const badPath = join(tmpdir(), `ziffr-import-${randomUUID()}`);
    await writeFile(badPath, lines.map((l) => (l.includes('"value":14,') ? l.replace('"metric":"m1"', '"metric":"nobody"') : l)).join("\n"));
    const badJob = await startWorkspaceImport(person, badPath);
    await badJob.done;
    const status = (await importStatus(person, badJob.id))!;
    expect(status.status).toBe("failed");
    expect(status.problem).toMatch(/^line \d+: metric names “nobody”/);
    expect((await db().from("workspaces").select("id", { count: "exact", head: true })).count).toBe(before);
    expect(status.workspaceId).toBeNull();
    // A hostile file with a field that names a secret, and one that is not a file at all.
    const hostile = (await writeWorkspaceExportAll(records(email), { gzip: false })).toString().split("\n");
    hostile[1] = hostile[1].replace('"name"', '"apiKey":"s","name"');
    const path = join(tmpdir(), `ziffr-import-${randomUUID()}`);
    await writeFile(path, hostile.join("\n"));
    const { id, done } = await startWorkspaceImport(person, path);
    await done;
    expect((await importStatus(person, id))!.problem).toMatch(/secret, a key or a link/);
    const junk = join(tmpdir(), `ziffr-import-${randomUUID()}`);
    await writeFile(junk, "this is not a Workspace Export");
    const j = await startWorkspaceImport(person, junk);
    await j.done;
    expect((await importStatus(person, j.id))!.status).toBe("failed");
  });

  it("is refused up front when it holds more Metrics than the Workspace Limit allows, saying how many", async () => {
    const { person, email } = await importer();
    const saved = process.env.ZIFFR_DEFAULT_METRICS_LIMIT;
    process.env.ZIFFR_DEFAULT_METRICS_LIMIT = "2";
    try {
      const status = await run(person, records(email));
      expect(status.status).toBe("failed");
      expect(status.problem).toMatch(/holds 3 Metrics.*Workspace Limit is 2/);
      expect(status.workspaceId).toBeNull();
    } finally {
      if (saved === undefined) delete process.env.ZIFFR_DEFAULT_METRICS_LIMIT; else process.env.ZIFFR_DEFAULT_METRICS_LIMIT = saved;
    }
  });

  it("is not offered on hosted Ziffr, and the file is deleted", async () => {
    const { person, email } = await importer();
    process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
    const path = await fileOf(records(email));
    await expect(startWorkspaceImport(person, path)).rejects.toThrow(/hosted Ziffr/);
    await expect(writeFile(path, "", { flag: "wx" })).resolves.toBeUndefined();
  });

  it("claims a place before any file is taken, for the person only: parallel uploads of one person are refused, a slow one blocks nobody", async () => {
    const { person, email } = await importer();
    const [first, second] = await Promise.allSettled([claimUpload(person), claimUpload(person)]);
    expect([first.status, second.status].sort()).toEqual(["fulfilled", "rejected"]);
    const job = (first.status === "fulfilled" ? first : (second as PromiseFulfilledResult<string>)).value;
    expect((await db().from("workspace_imports").select("status").eq("id", job).single()).data?.status).toBe("uploading");
    // Others claim theirs while this one comes in, however many uploads there are.
    for (let i = 0; i < 3; i++) await claimUpload((await importer()).person);
    // Five uploads at once at most on an Installation: the sixth waits a minute.
    await claimUpload((await importer()).person);
    await expect(claimUpload((await importer()).person)).rejects.toThrow(/receiving as many Workspace Exports/);
    // The Installation's limit of running imports is held when the import begins, after the file has arrived.
    const taken = await importer();
    await db().from("workspace_imports").insert([{ created_by: taken.person, status: "importing" }, { created_by: (await importer()).person, status: "checking" }]);
    const path = await fileOf(records(email));
    await expect(beginImport(person, job, path)).rejects.toThrow(/as many Workspaces as it does at once/);
    // The refused upload ended as failed and its file is gone; the person can claim again.
    expect((await db().from("workspace_imports").select("status").eq("id", job).single()).data?.status).toBe("failed");
    await expect(stat(path)).rejects.toThrow();
    await expect(claimUpload(person)).resolves.toBeTypeOf("string");
    process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
    await expect(claimUpload((await importer()).person)).rejects.toThrow(/hosted Ziffr/);
  });

  it("goes stale when an upload stops sending bytes, and stays alive while it sends them", async () => {
    const { person } = await importer();
    const job = await claimUpload(person);
    await db().from("workspace_imports").update({ updated_at: new Date(Date.now() - (STALE_SECONDS + 5) * 1000).toISOString() }).eq("id", job);
    await touchUpload(person, job);
    expect((await importStatus(person, job))!.status).toBe("uploading");
    await db().from("workspace_imports").update({ updated_at: new Date(Date.now() - (STALE_SECONDS + 5) * 1000).toISOString() }).eq("id", job);
    expect((await importStatus(person, job))!.status).toBe("failed");
  });

  it("is one import at a time per person", async () => {
    const { person, email } = await importer();
    const first = await startWorkspaceImport(person, await fileOf(records(email)));
    await expect(startWorkspaceImport(person, await fileOf(records(email)))).rejects.toThrow(/importing a Workspace already/);
    await first.done;
    const status = (await importStatus(person, first.id))!;
    if (status.workspaceId) made.push(status.workspaceId);
    expect(await importStatus(person, "00000000-0000-0000-0000-000000000000")).toBeNull();
    // Another person's import is not theirs to read.
    const other = await importer();
    expect(await importStatus(other.person, first.id)).toBeNull();
  });
});

describe("a job that stopped", () => {
  it("is ended and undone: the half-made Workspace is deleted with its key", async () => {
    const { person } = await importer();
    const { data: ws } = await db().from("workspaces").insert({ name: "Half", importing_at: new Date().toISOString() }).select("id").single();
    await db().from("memberships").insert({ workspace_id: ws!.id, user_id: person, role: "owner" });
    await workspaceCipher(ws!.id as string);
    const old = new Date(Date.now() - (STALE_SECONDS + 5) * 1000).toISOString();
    const upload = join(tmpdir(), `ziffr-import-${randomUUID()}`);
    await writeFile(upload, "left behind");
    const { data: job } = await db().from("workspace_imports").insert({ created_by: person, workspace_id: ws!.id, status: "importing", updated_at: old, temp_path: upload }).select("id").single();
    const status = await importStatus(person, job!.id as string);
    expect(status).toMatchObject({ status: "failed" });
    expect(status!.problem).toMatch(/Nothing was kept/);
    // Its upload is removed too.
    await expect(stat(upload)).rejects.toThrow();
    expect((await db().from("workspaces").select("id").eq("id", ws!.id)).data).toHaveLength(0);
    expect((await db().from("workspace_keys").select("workspace_id").eq("workspace_id", ws!.id)).data).toHaveLength(0);
    // The key's end is on the Installation's audit, by id.
    expect((await db().from("installation_audit_events").select("kind").eq("kind", "workspace.key_destroyed").eq("subject", ws!.id as string)).data).toHaveLength(1);
  });

  it("never reaches a Workspace that is not being imported", async () => {
    const { person, w } = await importer();
    const old = new Date(Date.now() - (STALE_SECONDS + 5) * 1000).toISOString();
    const { data: job } = await db().from("workspace_imports").insert({ created_by: person, workspace_id: w.id, status: "importing", updated_at: old }).select("id").single();
    expect(await importStatus(person, job!.id as string)).toMatchObject({ status: "failed" });
    expect((await db().from("workspaces").select("id").eq("id", w.id)).data).toHaveLength(1);
  });
});

describe("a file with a Total", () => {
  it("becomes a Total with its list, closed whatever the file says", async () => {
    const { person, email } = await importer();
    const rs = records(email).map((r) => (r.kind === "header" ? { ...r, format: "ziffr.workspace-export/2" as const } : r));
    // The Total's record comes before the last Metric, which has a formula; its Metric record names Submitters a Total
    // cannot have.
    rs.splice(rs.findIndex((r) => r.kind === "metric" && r.id === "m3"), 0,
      { kind: "metric", id: "m4", key: "all", metric: { ...metricDoc, name: "All orders" }, submitters: ["me", "ada"] },
      { kind: "total", metric: "m4", targets: "own", open: true, parts: [{ metric: "m1", first: "2026-04-01" }, { metric: "m2", first: "2026-04-01", last: "2026-07-01" }] });
    const status = await run(person, rs);
    expect(status).toMatchObject({ status: "done", problem: null, counts: { metrics: 4, totals: 1 } });
    const { data: made } = await db().from("metrics").select("id, formula, total_targets, total_opened_at, sources").eq("workspace_id", status.workspaceId!).not("total_targets", "is", null);
    expect(made).toEqual([expect.objectContaining({ formula: "{-}", total_targets: "own", total_opened_at: null, sources: [] })]);
    const { data: parts } = await db().from("total_parts").select("first_period, last_period").eq("total_id", made![0].id).order("part_id");
    expect(parts).toEqual([{ first_period: "2026-04-01", last_period: null }, { first_period: "2026-04-01", last_period: "2026-07-01" }]);
    expect((await db().from("tokens").select("id").eq("metric_id", made![0].id)).data).toEqual([]);
    const { data: held } = await db().from("invitations").select("import_plan").eq("workspace_id", status.workspaceId!).eq("email", "ada@example.com").single();
    expect((held!.import_plan as { submits: number[] }).submits).not.toContain(made![0].id);
    expect((await metricsOf(status.workspaceId!)).find((m) => m.name === "Average")!.formula).toMatch(/^\{.+\} \/ \{.+\}$/);
  });
});

describe("labels and sizes", () => {
  it("replaces a label only through its map: a missing one throws and is never used as an id", () => {
    const l = new Labels<number>("Metric");
    // Labels that look like ids, numbers or Object's own names are only labels.
    for (const [i, label] of ["1", "42", "00000000-0000-0000-0000-000000000000", "__proto__", "constructor", "toString"].entries()) l.set(label, 100 + i);
    expect(l.need("42")).toBe(101);
    expect(l.need("__proto__")).toBe(103);
    for (const missing of ["43", "hasOwnProperty", "", "m9"]) expect(() => l.need(missing)).toThrow(ImportProblem);
    expect(() => l.set("1", 5)).toThrow(/listed twice/);
  });
  it("reads the sizes from the settings, within bounds", () => {
    expect(importLimits({})).toEqual({ fileBytes: 200 * 1024 * 1024, textBytes: 1024 * 1024 * 1024 });
    expect(importLimits({ ZIFFR_IMPORT_MAX_FILE_MB: "5", ZIFFR_IMPORT_MAX_TEXT_MB: "50" })).toEqual({ fileBytes: 5 * 1024 * 1024, textBytes: 50 * 1024 * 1024 });
    expect(importLimits({ ZIFFR_IMPORT_MAX_FILE_MB: "-1", ZIFFR_IMPORT_MAX_TEXT_MB: "1e99" }).fileBytes).toBe(200 * 1024 * 1024);
  });
});

describe("a file with a Rating", () => {
  it("keeps only the values that are a Step of its Scale and counts the rest (spec 0122)", async () => {
    const { w, person, email } = await importer();
    const scale = [{ label: "Low", value: 1 }, { label: "Middle", value: 2 }, { label: "High", value: 3 }];
    const status = await run(person, [
      { kind: "header", format: "ziffr.workspace-export/1", ziffr: "0.40.0", exportedAt: "2026-11-22T10:00:00Z", workspace: { name: "Rated", timeZone: "Europe/Berlin", yearStart: 1 } },
      { kind: "person", id: "me", name: "The importer", email, role: "admin" },
      { kind: "metric", id: "r1", key: "mood", metric: { ...metricDoc, format: "ziffr.metric/4", name: "Mood", kind: "rating", scale } as never },
      { kind: "value", metric: "r1", period: "2026-04-01", value: 2 },
      { kind: "value", metric: "r1", period: "2026-05-01", value: 2.5 },
      { kind: "value", metric: "r1", period: "2026-06-01", value: 7 },
      { kind: "value", metric: "r1", period: "2026-07-01", value: 3, breakdown: [{ label: "A", value: 3 }] },
    ]);
    expect(status).toMatchObject({ status: "done", problem: null });
    expect(status.counts).toMatchObject({ metrics: 1, values: 1, ratingValuesSkipped: 3 });
    void w;
  });
  it("keeps a Rating's target Step that is one of the Scale's Steps (Targets for Ratings; the file check refuses any other, see pack-rating-file.test.ts)", async () => {
    const { person, email } = await importer();
    const steps = [{ label: "Low", value: 1 }, { label: "High", value: 2 }];
    const file = (target: object): never => [
      { kind: "header", format: "ziffr.workspace-export/1", ziffr: "0.40.0", exportedAt: "2026-11-22T10:00:00Z", workspace: { name: "Rated target", timeZone: "Europe/Berlin", yearStart: 1 } },
      { kind: "person", id: "me", name: "The importer", email, role: "admin" },
      { kind: "metric", id: "r1", key: "mood", metric: { ...metricDoc, format: "ziffr.metric/4", name: "Mood", kind: "rating", scale: steps, ...target } as never },
    ] as never;
    expect(await run(person, file({ targetMin: 2 }))).toMatchObject({ status: "done", problem: null });
  });
  it("does not abort on a Rating's targets of an older file: leaves out the target by period and the end its Polarity does not use, and counts them", async () => {
    const { person, email } = await importer();
    const steps = [{ label: "Low", value: 1 }, { label: "Middle", value: 2 }, { label: "High", value: 3 }];
    const status = await run(person, [
      { kind: "header", format: "ziffr.workspace-export/1", ziffr: "0.40.0", exportedAt: "2026-11-22T10:00:00Z", workspace: { name: "Old ratings", timeZone: "Europe/Berlin", yearStart: 1 } },
      { kind: "person", id: "me", name: "The importer", email, role: "admin" },
      { kind: "metric", id: "r1", key: "mood", metric: { ...metricDoc, format: "ziffr.metric/4", name: "Mood", kind: "rating", scale: steps, targetMin: 2, targetMax: 3 } as never },
      { kind: "metric", id: "r2", key: "stress", metric: { ...metricDoc, format: "ziffr.metric/4", name: "Stress", kind: "rating", scale: steps, polarity: "lower", targetMin: 1, targetMax: 2 } as never },
      { kind: "metric", id: "r3", key: "plain", metric: { ...metricDoc, name: "Plain" } },
      { kind: "target", metric: "r1", period: "2026-04-01", min: 2 },
      { kind: "target", metric: "r2", period: "2026-04-01", max: 2 },
      { kind: "target", metric: "r3", period: "2026-04-01", min: 5 },
      { kind: "value", metric: "r1", period: "2026-04-01", value: 2 },
    ]);
    expect(status).toMatchObject({ status: "done", problem: null });
    // Two ends dropped (one per Rating) and two period targets; the Number Metric keeps its target; every Metric exists.
    expect(status.counts).toMatchObject({ metrics: 3, targets: 1, values: 1, ratingTargetsLeftOut: 4 });
    const rows = (await db().from("metrics").select("id, name").eq("workspace_id", status.workspaceId!)).data ?? [];
    expect(rows).toHaveLength(3);
    const opened = await openRows("metrics", status.workspaceId!, (await db().from("metrics").select("id, name, target_min, target_max, target_min_sealed, target_max_sealed").eq("workspace_id", status.workspaceId!)).data ?? []);
    const by = Object.fromEntries(opened.map((m) => [m.name as string, [m.target_min, m.target_max]]));
    expect(by.Mood).toEqual([2, null]);
    expect(by.Stress).toEqual([null, 2]);
  });
  it("keeps Not applicable (-1) where the Scale has that Step and drops it where it has not", async () => {
    const { person, email } = await importer();
    const steps = [{ label: "Low", value: 1 }, { label: "High", value: 2 }];
    const withNa = [...steps, { label: "Not applicable", value: null }];
    const status = await run(person, [
      { kind: "header", format: "ziffr.workspace-export/1", ziffr: "0.40.0", exportedAt: "2026-11-22T10:00:00Z", workspace: { name: "Rated NA", timeZone: "Europe/Berlin", yearStart: 1 } },
      { kind: "person", id: "me", name: "The importer", email, role: "admin" },
      { kind: "metric", id: "r1", key: "with", metric: { ...metricDoc, format: "ziffr.metric/4", name: "With NA", kind: "rating", scale: withNa } as never },
      { kind: "metric", id: "r2", key: "without", metric: { ...metricDoc, format: "ziffr.metric/4", name: "Without NA", kind: "rating", scale: steps } as never },
      { kind: "value", metric: "r1", period: "2026-04-01", value: -1 },
      { kind: "value", metric: "r2", period: "2026-04-01", value: -1 },
    ]);
    expect(status).toMatchObject({ status: "done", problem: null });
    expect(status.counts).toMatchObject({ metrics: 2, values: 1, ratingValuesSkipped: 1 });
  });
  it("leaves out a value of a period that has not begun, says so, and still adds up (spec 0131)", async () => {
    const { person, email } = await importer();
    const status = await run(person, [
      { kind: "header", format: "ziffr.workspace-export/1", ziffr: "0.40.0", exportedAt: "2026-11-22T10:00:00Z", workspace: { name: "Ahead", timeZone: "Europe/Berlin", yearStart: 1 } },
      { kind: "person", id: "me", name: "The importer", email, role: "admin" },
      { kind: "metric", id: "m1", key: "orders", metric: metricDoc },
      { kind: "value", metric: "m1", period: "2026-04-01", value: 2 },
      { kind: "value", metric: "m1", period: "2199-01-01", value: 3 },
    ]);
    expect(status).toMatchObject({ status: "done", problem: null });
    expect(status.counts).toMatchObject({ values: 1, futureValuesSkipped: 1 });
  });
});

describe("a formula over a Rating (spec 0122)", () => {
  it("is refused by the file check, and by the writer every import and Practice copy uses", async () => {
    const { person, email } = await importer();
    const scale = [{ label: "Low", value: 1 }, { label: "Middle", value: 2 }, { label: "High", value: 3 }];
    await expect(run(person, [
      { kind: "header", format: "ziffr.workspace-export/1", ziffr: "0.40.0", exportedAt: "2026-11-22T10:00:00Z", workspace: { name: "Rated", timeZone: "Europe/Berlin", yearStart: 1 } },
      { kind: "person", id: "me", name: "The importer", email, role: "admin" },
      { kind: "metric", id: "r1", key: "mood", metric: { ...metricDoc, format: "ziffr.metric/4", name: "Mood", kind: "rating", scale } as never },
      { kind: "metric", id: "d1", key: "double", metric: { ...metricDoc, name: "Double mood", formula: "{mood} * 2" } },
    ])).rejects.toThrow(/Mood is a Rating/);
    const w = await workspace("Rated formula");
    made.push(w.id);
    const owner = await w.person("owner");
    const actor = w.actor(owner);
    const rating = await createMetric(actor, { name: "Mood", kind: "rating", scalePreset: "1-5" } as never, { recordCreated: async () => undefined, promptSubmitter: async () => false as const });
    const plain = await w.metric(owner, { name: "Double mood" });
    await expect(writeFormula(actor, { id: plain.id, name: "Double mood" }, `{${rating.slug}} * 2`)).rejects.toThrow(/Mood is a Rating/);
    expect((await metricsOf(w.id)).map((m) => m.name)).toEqual(["Mood"]);
  });
});
