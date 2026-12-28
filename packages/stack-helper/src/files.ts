// The files the stack helper reads and writes (spec 0142, ticket #3812). A tool names a file only inside the work folder;
// backups and secrets live in the helper's home folder, outside any repository.
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";

/** The full path of a JSON file inside `folder`; refuses anything outside it, hidden names and links that lead out. */
export function inFolder(folder: string, file: string): string {
  const full = resolve(folder, file);
  const rel = relative(folder, full);
  const parts = rel.split(sep);
  if (!rel || isAbsolute(rel) || parts[0] === ".." || parts.some((p) => p.startsWith("."))) throw new Error("Name a file inside the helper's work folder, with no hidden folder or file.");
  if (extname(full) !== ".json") throw new Error("The helper reads and writes .json files only.");
  if (existsSync(folder)) {
    // The nearest part that exists must still be inside, whatever links it goes through.
    let there = full;
    while (!existsSync(there) && dirname(there) !== there) there = dirname(there);
    const real = relative(realpathSync(folder), realpathSync(there));
    if (isAbsolute(real) || real.split(sep)[0] === "..") throw new Error("That path leads out of the helper's work folder.");
  }
  return full;
}

/** A JSON file's content; the error never quotes the file. */
export function readJson(path: string): unknown {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new Error(`There is no file ${path}.`);
  }
  if (text.length > 5_000_000) throw new Error(`${path} is larger than the helper reads.`);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${path} is not JSON.`);
  }
}

/** Writes JSON, making its folders; `secret` keeps it readable by this user alone. */
export function writeJson(path: string, value: unknown, secret = false): void {
  mkdirSync(dirname(path), { recursive: true, ...(secret ? { mode: 0o700 } : {}) });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, secret ? { mode: 0o600 } : {});
}

/** The saved versions of one automation on one target, newest first. */
export function savedVersions(home: string, target: string, id: string): string[] {
  const folder = join(home, "backups", target, id);
  return existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort().reverse() : [];
}

/** Saves a live automation as it is, before it is written over; answers the file. */
export function saveVersion(home: string, target: string, id: string, live: unknown): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  let path = join(home, "backups", target, id, `${stamp}.json`);
  for (let i = 1; existsSync(path); i++) path = join(home, "backups", target, id, `${stamp}_${i}.json`);
  writeJson(path, live, true);
  return path;
}
