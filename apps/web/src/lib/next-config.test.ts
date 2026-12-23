// The settings of the Installation's web server (next.config.ts) that keep it inside a small server's memory.
import { expect, it } from "vitest";
import config from "../../next.config";

it("does not load every route at start, which alone nearly fills the heap of a 640 MiB container", () => {
  expect(config.experimental?.preloadEntriesOnStart).toBe(false);
});
