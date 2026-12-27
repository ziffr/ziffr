// Does every published package load in plain Node? Source runs through bundlers and vitest, which forgive what Node does not (a
// relative import without ".js" broke @ziffr/sdk and @ziffr/mcp on npm). So each non-private package under packages/ is built and
// packed as the release does it, then imported from a folder outside the repository that holds only its declared dependencies.
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const tmp = mkdtempSync(join(tmpdir(), "ziffr-published-"));
// Set when started as `pnpm check:published`, so the same pnpm builds and packs.
const pnpmPath = process.env.npm_execpath;
const pnpm = (args, cwd) => {
  const [command, first] = pnpmPath ? [process.execPath, [pnpmPath]] : ["pnpm", []];
  const r = spawnSync(command, [...first, ...args], { cwd, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`pnpm ${args.join(" ")} failed in ${cwd}\n${r.stdout}${r.stderr}`);
};

/** The published packages by name: their folder in the repository and their packed, unpacked copy. */
const packages = new Map();
for (const folder of readdirSync(join(root, "packages"))) {
  const source = join(root, "packages", folder);
  if (!existsSync(join(source, "package.json"))) continue;
  const { name, private: isPrivate } = readJson(join(source, "package.json"));
  if (isPrivate) continue;
  const out = join(tmp, "packed", folder);
  mkdirSync(out, { recursive: true });
  // A file left by an earlier build would hide one the build no longer writes.
  rmSync(join(source, "dist"), { recursive: true, force: true });
  pnpm(["run", "build"], source);
  pnpm(["pack", "--pack-destination", out], source);
  execFileSync("tar", ["-xzf", join(out, readdirSync(out)[0]), "-C", out]);
  packages.set(name, { folder, source, packed: join(out, "package") });
}

/** Puts a package and everything it declares into `modules`, and nothing else. */
function install(name, modules, done = new Set()) {
  if (done.has(name)) return;
  done.add(name);
  const { source, packed } = packages.get(name);
  cpSync(packed, join(modules, name), { recursive: true });
  const manifest = readJson(join(packed, "package.json"));
  for (const dependency of Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies })) {
    if (packages.has(dependency)) install(dependency, modules, done);
    else if (!existsSync(join(modules, dependency))) {
      mkdirSync(dirname(join(modules, dependency)), { recursive: true });
      symlinkSync(realpathSync(join(source, "node_modules", dependency)), join(modules, dependency));
    }
  }
}

/** Every file an export of the manifest names, with `*` filled in from the files in the package. */
function exportedFiles(manifest, packed) {
  const all = readdirSync(packed, { recursive: true }).map((f) => `./${String(f).replaceAll("\\", "/")}`);
  return Object.entries(manifest.exports ?? {}).flatMap(([key, value]) => {
    const target = typeof value === "string" ? value : value.default;
    const [before, after] = target.split("*");
    if (after === undefined) return [{ key, target }];
    return all
      .filter((f) => f.startsWith(before) && f.endsWith(after) && !f.endsWith(".d.ts"))
      .map((f) => ({ key: key.replace("*", f.slice(before.length, f.length - after.length)), target: f }));
  });
}

const node = (args, cwd) => spawnSync(process.execPath, args, { cwd, encoding: "utf8", input: "", timeout: 30_000, env: { PATH: process.env.PATH } });
// What Node prints when a file does not load, as opposed to a program that says what it is missing and stops.
const LOAD_FAILURE = /ERR_[A-Z_]+|SyntaxError|TypeError|ReferenceError|Cannot find (module|package)/;

// Scripts the sandbox starts as processes with a job of their own; importing them runs them.
const STARTED_NOT_IMPORTED = ["./dist/sandbox/child.js", "./dist/sandbox/mutant.js"];

const failures = [];
for (const [name, { folder, packed }] of packages) {
  const use = join(tmp, "use", folder);
  const modules = join(use, "node_modules");
  mkdirSync(modules, { recursive: true });
  install(name, modules);
  const manifest = readJson(join(packed, "package.json"));
  const bins = Object.entries(typeof manifest.bin === "string" ? { [name]: manifest.bin } : (manifest.bin ?? {}));
  // A program runs when imported: a bin is started below instead.
  const programs = new Set([...bins.map(([, target]) => target), ...STARTED_NOT_IMPORTED]);
  const imports = [];
  for (const { key, target } of exportedFiles(manifest, packed)) {
    if (!existsSync(join(packed, target))) failures.push(`${name}: export "${key}" names ${target}, which is not in the package`);
    else if (target.endsWith(".js") && !programs.has(target)) imports.push(name + key.slice(1));
  }
  writeFileSync(
    join(use, "load.mjs"),
    `for (const s of ${JSON.stringify(imports)}) await import(s).catch((e) => { console.error(s + ": " + e.message); process.exitCode = 1; });\nprocess.exit();\n`,
  );
  const loaded = node(["load.mjs"], use);
  if (loaded.status !== 0) failures.push(`${name}: does not import\n${loaded.stderr}`);
  for (const [bin, target] of bins) {
    const file = join(modules, name, target);
    if (!existsSync(file) || !readFileSync(file, "utf8").startsWith("#!")) {
      failures.push(`${name}: bin ${bin} (${target}) is missing or has no #! line`);
      continue;
    }
    const run = node([file, "--help"], use);
    if (run.error || LOAD_FAILURE.test(run.stderr)) failures.push(`${name}: bin ${bin} does not start\n${run.error?.message ?? run.stderr}`);
  }
  console.log(`${name}: ${imports.length} entry point(s), ${bins.length} bin(s)`);
}

rmSync(tmp, { recursive: true, force: true });
if (failures.length) {
  console.error(`\n${failures.join("\n")}\n`);
  process.exit(1);
}
console.log("All published packages load in plain Node.");
