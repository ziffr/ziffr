// Test helper: builds an Organisation Export archive (tar) from Workspace files, as the exporter would, with a manifest that can be bent.
import { createHash } from "node:crypto";
import { pad, tarHeader } from "../organisation-export";

export type FileSpec = { name: string; bytes: Buffer };
/** A manifest for the files, with the sizes and digests of their bytes; `change` bends it. */
export function manifestFor(files: FileSpec[], organisation = "Test Org", change: (m: Record<string, unknown>) => void = () => {}): Record<string, unknown> {
  const m = {
    format: "ziffr.organisation-export/1", exportedAt: "2026-12-12T10:00:00Z", organisation: { name: organisation }, partial: false,
    workspaces: files.map((f, i) => ({ label: `w${i + 1}`, name: `Workspace ${i + 1}`, file: f.name, size: f.bytes.length, digest: `sha256:${createHash("sha256").update(f.bytes).digest("hex")}`, partial: false, counts: { group: 0, theme: 0, person: 0, metric: 0, dashboard: 0, deck: 0, workflow: 0, share: 0 }, leftOut: [] })),
  };
  change(m);
  return m;
}
/** A tar archive of the entries in order (name, bytes), ended by two blocks of zeros. `raw` entries are written as given. */
export function tarOf(entries: { name: string; bytes: Buffer }[], mutate: (header: Buffer, index: number) => void = () => {}): Buffer {
  const parts: Buffer[] = [];
  entries.forEach((e, i) => {
    const h = tarHeader(e.name, e.bytes.length, new Date("2026-12-12T10:00:00Z"));
    mutate(h, i);
    parts.push(h, e.bytes, pad(e.bytes.length));
  });
  parts.push(Buffer.alloc(1024));
  return Buffer.concat(parts);
}
/** The whole archive: Workspace files, then the manifest last. */
export function archiveOf(files: FileSpec[], organisation = "Test Org", change?: (m: Record<string, unknown>) => void): Buffer {
  return tarOf([...files.map((f) => ({ name: `workspaces/${f.name}`, bytes: f.bytes })), { name: "manifest.json", bytes: Buffer.from(JSON.stringify(manifestFor(files, organisation, change))) }]);
}
