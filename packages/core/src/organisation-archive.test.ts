// The Organisation import's archive reader against hostile and damaged archives (spec 0111 ticket 6): nothing is read in part.
import { mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ArchiveProblem, readOrganisationArchive } from "./organisation-archive";
import { archiveOf, manifestFor, tarOf, type FileSpec } from "./test/organisation-archive";

const dirs: string[] = [];
afterEach(async () => { for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true }); });
const files: FileSpec[] = [{ name: "01-alpha.jsonl.gz", bytes: Buffer.from("alpha bytes") }, { name: "02-beta.jsonl.gz", bytes: Buffer.alloc(1300, 7) }];

async function read(archive: Buffer, limits?: Parameters<typeof readOrganisationArchive>[3]) {
  const parent = await mkdtemp(join(tmpdir(), "ziffr-archive-test-"));
  dirs.push(parent);
  const path = join(parent, "in.tar");
  await writeFile(path, archive);
  let made = "";
  try { return { read: await readOrganisationArchive(path, parent, (d) => { made = d; }, limits), made }; } catch (e) { return { error: e as Error, made }; }
}
const refused = async (archive: Buffer, limits?: Parameters<typeof readOrganisationArchive>[3]) => {
  const r = await read(archive, limits);
  expect(r.error).toBeInstanceOf(ArchiveProblem);
  expect(r.error!.message).toContain("Nothing was imported");
  return r.error!.message;
};
const manifestEntry = (m: unknown) => ({ name: "manifest.json", bytes: Buffer.from(JSON.stringify(m)) });
const wsEntries = files.map((f) => ({ name: `workspaces/${f.name}`, bytes: f.bytes }));

describe("reading an Organisation Export archive", () => {
  it("reads a good archive into private files named by position, with each file's bytes kept apart", async () => {
    const r = await read(archiveOf(files));
    expect(r.error).toBeUndefined();
    expect(r.read!.files.map((f) => [f.label, f.size])).toEqual([["w1", 11], ["w2", 1300]]);
    expect(r.read!.files.every((f) => f.path.startsWith(r.made) && /\/\d+$/.test(f.path))).toBe(true);
    expect((await stat(r.read!.files[0].path)).mode & 0o777).toBe(0o600);
    expect((await stat(r.made)).mode & 0o777).toBe(0o700);
  });
  it("refuses a file whose bytes do not match the digest or the size its manifest names", async () => {
    const tampered = tarOf([{ name: wsEntries[0].name, bytes: Buffer.from("alpha bytez") }, wsEntries[1], manifestEntry(manifestFor(files))]);
    expect(await refused(tampered)).toContain("digest");
    const bigger = manifestFor(files, "Test Org", (m) => { (m.workspaces as { size: number }[])[0].size = 12; });
    expect(await refused(tarOf([...wsEntries, manifestEntry(bigger)]))).toContain("digest");
  });
  it("refuses an entry the manifest does not list, and a listed file that is missing", async () => {
    expect(await refused(tarOf([...wsEntries, { name: "workspaces/03-gamma.jsonl.gz", bytes: Buffer.from("x") }, manifestEntry(manifestFor(files))]))).toContain("does not list");
    expect(await refused(tarOf([wsEntries[0], manifestEntry(manifestFor(files))]))).toContain("missing");
  });
  it("refuses names that climb out, start at the root, or are not in the format", async () => {
    for (const name of ["../evil", "/etc/passwd", "workspaces/../../x.jsonl.gz", "workspaces/01-a/b.jsonl.gz", "workspaces/01-alpha.jsonl.gz.exe", "other.txt", "workspaces/", "WORKSPACES/01-a.jsonl.gz"]) {
      const msg = await refused(tarOf([{ name, bytes: Buffer.from("x") }, manifestEntry(manifestFor(files))]));
      expect(msg).toContain("not part of the format");
    }
  });
  it("refuses an entry that is not a plain file, a long path, a damaged header and a GNU size", async () => {
    expect(await refused(tarOf([...wsEntries, manifestEntry(manifestFor(files))], (h, i) => { if (i === 0) { h.write("2", 156, "ascii"); h.write("        ", 148, "ascii"); let s = 0; for (const b of h) s += b; h.write(`${s.toString(8).padStart(6, "0")}\0 `, 148, "ascii"); } }))).toContain("not a plain file");
    expect(await refused(tarOf([...wsEntries, manifestEntry(manifestFor(files))], (h, i) => { if (i === 0) h[0] ^= 1; }))).toContain("damaged");
    expect(await refused(tarOf([...wsEntries, manifestEntry(manifestFor(files))], (h, i) => { if (i === 0) h[130] = 0x80; }))).toMatch(/damaged|size/);
  });
  it("refuses a name twice, anything after the manifest, no manifest, a damaged manifest and a manifest that fails its check", async () => {
    expect(await refused(tarOf([wsEntries[0], wsEntries[0], wsEntries[1], manifestEntry(manifestFor(files))]))).toContain("twice");
    expect(await refused(tarOf([...wsEntries, manifestEntry(manifestFor(files)), { name: "workspaces/03-x.jsonl.gz", bytes: Buffer.from("x") }]))).toContain("last entry");
    expect(await refused(tarOf(wsEntries))).toContain("no manifest");
    expect(await refused(tarOf([...wsEntries, { name: "manifest.json", bytes: Buffer.from("{not json") }]))).toContain("not readable");
    expect(await refused(tarOf([...wsEntries, manifestEntry(manifestFor(files, "Test Org", (m) => { m.secret = "x"; }))]))).toContain("does not pass");
  });
  it("refuses an archive cut short, and files over the size limits, and leaves nothing outside its own folder", async () => {
    const whole = archiveOf(files);
    expect(await refused(whole.subarray(0, 700))).toContain("ends");
    expect(await refused(archiveOf(files), { maxFileBytes: 100 })).toContain("larger");
    expect(await refused(archiveOf(files), { maxTotalBytes: 500 })).toContain("larger");
    const r = await read(whole.subarray(0, whole.length - 1500));
    expect(r.error).toBeInstanceOf(ArchiveProblem);
    expect((await readdir(join(r.made, ".."))).filter((n) => n === "evil")).toEqual([]);
  });
});
