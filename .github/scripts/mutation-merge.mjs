#!/usr/bin/env node
// The nightly mutation run tests one calculation module per job (numbers.yml, spec 0022), a slow module in several
// (PARTS; packages/core/mutation-part-checker.mjs). This puts the jobs' results
// together: one Stryker report, one incremental file for pull requests to start from, and the score of all modules,
// which must reach the pass mark of stryker.config.mjs. A module without results, or with a part without, fails the night.
// Usage: mutation-merge.mjs --list                    the matrix of the jobs, as JSON
//        mutation-merge.mjs <shards-dir> <out-dir>    <shards-dir>/mutation-<id>/ holds each job's two files
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { OTHER_PART } from "../../packages/core/mutation-part-checker.mjs";

const core = new URL("../../packages/core/", import.meta.url);
const DETECTED = new Set(["Killed", "Timeout"]);
const COUNTED = new Set(["Killed", "Timeout", "Survived", "NoCoverage"]);

/**
 * How many jobs share the mutants of a module that is too big for one (a job stops after 350 minutes, numbers.yml).
 * before-after.ts took about 9.5 hours of testing for 741 mutants; in six jobs each has about two hours.
 */
export const PARTS = { "src/methods/before-after.ts": 6 };

/** The jobs: each calculation module once, or once per part, with a number for its artifact's name. */
export function shards(modules, parts = PARTS) {
  return [...new Set(modules)]
    .flatMap((module) => {
      const of = parts[module] ?? 1;
      if (of === 1) return [{ module, part: "", label: "" }];
      return Array.from({ length: of }, (_, i) => ({ module, part: `${i + 1}/${of}`, label: `, part ${i + 1} of ${of}` }));
    })
    .map((shard, id) => ({ id, ...shard }));
}

const place = (m) => JSON.stringify([m.mutatorName, m.location, m.replacement]);

/** The results of two parts of one file: for each mutant the one of the job that tested it. Each must have the same mutants. */
function combine(path, kept, mutants) {
  const others = new Map(mutants.map((m) => [place(m), m]));
  if (others.size !== kept.length || mutants.length !== kept.length) throw new Error(`The parts of ${path} do not have the same mutants.`);
  return kept.map((mutant) => {
    const other = others.get(place(mutant));
    if (!other) throw new Error(`The parts of ${path} do not have the same mutants.`);
    if (other.statusReason === OTHER_PART) return mutant;
    if (mutant.statusReason === OTHER_PART) return { ...other, id: mutant.id };
    // Left out by Stryker itself (static code, a disable comment): every job says so.
    if (mutant.status === "Ignored" && other.status === "Ignored") return mutant;
    throw new Error(`Two parts of ${path} tested the same mutant.`);
  });
}

/**
 * One report of the jobs' reports. A mutated file is in one job, or in one per part (combine); a test file is in many, with ids that are only
 * unique within a job's report, so tests are told apart by name and place and the mutants' references are renumbered.
 */
export function merge(reports) {
  const files = {};
  const testFiles = {};
  const ids = new Map();
  reports.forEach((report, shard) => {
    const renamed = new Map();
    for (const [path, testFile] of Object.entries(report.testFiles ?? {})) {
      const kept = (testFiles[path] ??= { ...testFile, tests: [] });
      for (const test of testFile.tests) {
        const key = JSON.stringify([path, test.name, test.location]);
        if (!ids.has(key)) {
          ids.set(key, String(ids.size));
          kept.tests.push({ ...test, id: ids.get(key) });
        }
        renamed.set(test.id, ids.get(key));
      }
    }
    const rename = (list) => list?.map((id) => renamed.get(id) ?? id);
    for (const [path, file] of Object.entries(report.files)) {
      const mutants = file.mutants.map((m) => ({ ...m, id: `${shard}-${m.id}`, coveredBy: rename(m.coveredBy), killedBy: rename(m.killedBy) }));
      files[path] = { ...file, mutants: files[path] ? combine(path, files[path].mutants, mutants) : mutants };
    }
  });
  for (const [path, file] of Object.entries(files)) {
    if (file.mutants.some((m) => m.statusReason === OTHER_PART)) throw new Error(`A mutant of ${path} was tested by no job.`);
  }
  return { ...reports[0], files, testFiles };
}

/** Stryker's mutation score in percent: detected of the mutants that count. Null when none does. */
export function score(report) {
  const mutants = Object.values(report.files).flatMap((f) => f.mutants);
  const counted = mutants.filter((m) => COUNTED.has(m.status)).length;
  return counted ? (100 * mutants.filter((m) => DETECTED.has(m.status)).length) / counted : null;
}

async function main(args) {
  const modules = JSON.parse(readFileSync(new URL("calculation-modules.json", core), "utf8"));
  if (args[0] === "--list") return console.log(JSON.stringify(shards(modules)));

  const [from, out] = args;
  const { default: config } = await import(new URL("stryker.config.mjs", core));
  const wanted = shards(modules);
  const at = (id, file) => join(from, `mutation-${id}`, file);
  const has = ({ id }) => existsSync(at(id, "mutation/mutation.json")) && existsSync(at(id, "stryker-incremental.json"));
  // A module with a part missing is missing as a whole: its other parts are not its score.
  const missing = [...new Set(wanted.filter((s) => !has(s)).map((s) => s.module))];
  const done = wanted.filter((s) => !missing.includes(s.module));
  if (!done.length) throw new Error("No module has results.");

  const read = (file) => merge(done.map(({ id }) => JSON.parse(readFileSync(at(id, file), "utf8"))));
  const report = read("mutation/mutation.json");
  mkdirSync(join(out, "mutation"), { recursive: true });
  writeFileSync(join(out, "mutation/mutation.json"), JSON.stringify(report));
  // A baseline with modules missing would make a pull request test all their mutants: none is better.
  if (!missing.length) writeFileSync(join(out, "stryker-incremental.json"), JSON.stringify(read("stryker-incremental.json")));

  const total = score(report);
  const { execFileSync } = await import("node:child_process");
  process.stdout.write(execFileSync(process.execPath, [fileURLToPath(new URL("mutation-summary.mjs", import.meta.url)), join(out, "mutation/mutation.json")]));
  if (missing.length) {
    console.log(`\n**No results** for ${missing.join(", ")}: the score above is not the whole.`);
    console.error(`No results for ${missing.join(", ")}.`);
    process.exitCode = 1;
  }
  if (total === null || total < config.thresholds.break) {
    console.error(`Mutation score ${total?.toFixed(2) ?? "none"} %, below ${config.thresholds.break} %.`);
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
