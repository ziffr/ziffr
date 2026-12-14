#!/usr/bin/env node
// The nightly mutation run tests one calculation module per job (numbers.yml, spec 0022). This puts the jobs' results
// together: one Stryker report, one incremental file for pull requests to start from, and the score of all modules,
// which must reach the pass mark of stryker.config.mjs. A module without results fails the night.
// Usage: mutation-merge.mjs --list                    the matrix of the jobs, as JSON
//        mutation-merge.mjs <shards-dir> <out-dir>    <shards-dir>/mutation-<id>/ holds each job's two files
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const core = new URL("../../packages/core/", import.meta.url);
const DETECTED = new Set(["Killed", "Timeout"]);
const COUNTED = new Set(["Killed", "Timeout", "Survived", "NoCoverage"]);

/** The jobs: each calculation module once, with a number for its artifact's name. */
export function shards(modules) {
  return [...new Set(modules)].map((module, id) => ({ id, module }));
}

/**
 * One report of the jobs' reports. Each mutated file is in one job only; a test file is in many, with ids that are only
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
      files[path] = {
        ...file,
        mutants: file.mutants.map((m) => ({ ...m, id: `${shard}-${m.id}`, coveredBy: rename(m.coveredBy), killedBy: rename(m.killedBy) })),
      };
    }
  });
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
  const done = wanted.filter(({ id }) => existsSync(at(id, "mutation/mutation.json")) && existsSync(at(id, "stryker-incremental.json")));
  const missing = wanted.filter((s) => !done.includes(s));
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
    console.log(`\n**No results** for ${missing.map((s) => s.module).join(", ")}: the score above is not the whole.`);
    console.error(`No results for ${missing.map((s) => s.module).join(", ")}.`);
    process.exitCode = 1;
  }
  if (total === null || total < config.thresholds.break) {
    console.error(`Mutation score ${total?.toFixed(2) ?? "none"} %, below ${config.thresholds.break} %.`);
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
