// How CI splits the core's tests into shards (CONTRIBUTING.md, "Every check on every pull request"): by the time a file
// takes. Vitest on its own gives each shard the same number of files, so one shard could take half as long again as the
// others. The times are in test-times.json, only for the slow files; the others count as `default`. A wrong or missing time
// only makes the shards less even: every file still runs in exactly one shard (shard-by-time.test.ts).
import { relative, sep } from "node:path";
import { BaseSequencer, type TestSpecification } from "vitest/node";

import times from "./test-times.json";

/** The tables of test-times.json: the database tests, the unit tests, and the unit tests at the `numbers` job's full size. */
export type TimesTable = keyof typeof times;

/** In an order every job agrees on: the slowest first, then by name. */
function slowestFirst<T>(items: T[], seconds: (item: T) => number, name: (item: T) => string): T[] {
  return [...items].sort((a, b) => seconds(b) - seconds(a) || (name(a) < name(b) ? -1 : name(a) > name(b) ? 1 : 0));
}

/** Splits items into `count` shards of about equal time: the slowest first, each into the shard with the least so far. */
export function splitByTime<T>(items: T[], count: number, seconds: (item: T) => number, name: (item: T) => string): T[][] {
  const shards = Array.from({ length: count }, () => ({ total: 0, items: [] as T[] }));
  for (const item of slowestFirst(items, seconds, name)) {
    const least = shards.reduce((a, b) => (b.total < a.total ? b : a));
    least.items.push(item);
    least.total += seconds(item);
  }
  return shards.map((shard) => shard.items);
}

/**
 * The sequencer of a config, with its table of times. `slowFirst` also starts a shard's slowest files first, for tests whose
 * files run side by side; the database tests keep Vitest's own order.
 */
export function shardByTime(table: TimesTable, { slowFirst = false } = {}) {
  const { default: other, files: known } = times[table] as { default: number; files: Record<string, number> };
  return class ShardByTime extends BaseSequencer {
    private name = (spec: TestSpecification) => relative(this.ctx.config.root, spec.moduleId).split(sep).join("/");
    private seconds = (spec: TestSpecification) => known[this.name(spec)] ?? other;

    override async shard(files: TestSpecification[]) {
      const { index, count } = this.ctx.config.shard!;
      return splitByTime(files, count, this.seconds, this.name)[index - 1]!;
    }

    override async sort(files: TestSpecification[]) {
      return slowFirst && this.ctx.config.shard ? slowestFirst(files, this.seconds, this.name) : super.sort(files);
    }
  };
}
