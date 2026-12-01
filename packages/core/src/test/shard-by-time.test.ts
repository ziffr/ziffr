// The shards of the core's tests (shard-by-time.ts): together they are every file, each once, about equal in time.
import { describe, expect, it } from "vitest";

import { splitByTime } from "./shard-by-time";
import times from "./test-times.json";

type File = { name: string; seconds: number };
const name = (file: File) => file.name;
const seconds = (file: File) => file.seconds;
/** The files of the database table, and as many again that it does not name. */
const files: File[] = Object.entries(times.database.files).flatMap(([file, took]) => [
  { name: file, seconds: took },
  { name: `new/${file}`, seconds: times.database.default },
]);

describe("the shards of the core's tests", () => {
  it("hold every file exactly once, and are the same whatever order the files are found in", () => {
    for (let count = 1; count <= 12; count++) {
      const shards = splitByTime(files, count, seconds, name);
      expect(shards).toHaveLength(count);
      expect(shards.flat().map(name).sort()).toEqual(files.map(name).sort());
      expect(splitByTime([...files].reverse(), count, seconds, name)).toEqual(shards);
    }
  });

  it("differ in time by no more than the slowest file", () => {
    const totals = splitByTime(files, 8, seconds, name).map((shard) => shard.reduce((sum, file) => sum + file.seconds, 0));
    expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(Math.max(...files.map(seconds)));
  });
});
