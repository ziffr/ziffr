// Where a widget goes beside the Edition, and the switch of the Front page (GLOSSARY: Edition, Dashboard Design).
import { afterEach, describe, expect, it, vi } from "vitest";
import { besideEdition } from "./front-page";
import { FRONT_PAGE_ON, frontPageOffered } from "./front-page-on";
import type { Widget } from "./types";

afterEach(() => { vi.unstubAllEnvs(); });

describe("the Front page switch", () => {
  it("is off unless a machine asks for the preview", () => {
    expect(FRONT_PAGE_ON).toBe(false);
    vi.stubEnv("ZIFFR_FRONT_PAGE_PREVIEW", "");
    expect(frontPageOffered()).toBe(false);
    vi.stubEnv("ZIFFR_FRONT_PAGE_PREVIEW", "1");
    expect(frontPageOffered()).toBe(true);
  });
});

describe("a widget beside the Edition", () => {
  const seen = new Set([1]);
  const of = (template: Widget["template"], metric_ids: number[]) => besideEdition({ template, metric_ids, settings: {} }, seen);

  it("is left out only where the Edition shows its Metrics", () => {
    expect(of("line", [1])).toBeNull();
    expect(of("matrix", [2, 1])).toBeNull();
  });

  it("is drawn as in Read where the Edition says nothing about it", () => {
    expect(of("note", [])).toBe("read");
    expect(of("line", [2])).toBe("read");
    expect(of("line", [])).toBe("read");
  });

  it("is left to the Grid for a Free layout", () => {
    expect(of("canvas", [1])).toBe("grid");
  });
});
