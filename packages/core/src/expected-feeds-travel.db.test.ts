// The days a Feed has (GLOSSARY: Expected By) travel in a Workspace Export and come back with the Import.
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { setExpectedDays } from "./expected-feeds";
import { rowsOf, workspace } from "./test/db-fixtures";
import { exportWorkspace } from "./workspace-export";
import { claimUpload, importStatus, previewWorkspaceImport, startWorkspaceImport } from "./workspace-import";

describe("Expected By in a Workspace Export", () => {
  it("is written as format 12 and applied on import", async () => {
    vi.stubEnv("ZIFFR_SECRETS_KEY", Buffer.alloc(32, 7).toString("base64"));
    const w = await workspace();
    const owner = await w.actor(await w.person("owner"));
    const metric = await w.metric(owner.personId!);
    await setExpectedDays(owner, metric.id, 12);
    const chunks: Uint8Array[] = [];
    for await (const c of (await exportWorkspace(owner, { gzip: false })).stream) chunks.push(c);
    const text = Buffer.concat(chunks).toString("utf8");
    expect(text).toContain("ziffr.workspace-export/12");
    expect(text).toContain('"expectedDays":12');
    const target = await workspace();
    const person = await target.person("owner");
    const path = join(tmpdir(), `ziffr-expected-${randomUUID()}`);
    // A file of this version is shown in a report first, and that very report is confirmed.
    await writeFile(path, text);
    const report = await previewWorkspaceImport(person, await claimUpload(person), path);
    await writeFile(path, text);
    const { id, done } = await startWorkspaceImport(person, path, { confirmation: report.confirmation });
    await done;
    const status = (await importStatus(person, id))!;
    const made = status.workspaceId!;
    expect(made, JSON.stringify(status)).toBeTruthy();
    try {
      expect((await rowsOf("metrics", { workspace_id: made })).map((m) => (m as unknown as { expected_days: number | null }).expected_days)).toEqual([12]);
    } finally {
      await db().from("workspaces").delete().eq("id", made);
    }
  });
});
