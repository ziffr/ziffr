// The template of a Metric File (GLOSSARY: Metric File; spec 0115): its columns are the reader's, its example row is read
// without a problem, and its notes row is not a Metric. Pure, so no database.
import { describe, expect, it } from "vitest";
import type { Actor } from "./actor";
import { METRIC_FILE_COLUMNS, METRIC_FILE_NOTES_MARK, readMetricFile } from "./metrics-from-file";
import { metricFileTemplate } from "./metrics-from-file-template";

const as = (over: Record<string, unknown>) => ({ personId: "p", workspaceId: 1, role: "owner", ...over }) as unknown as Actor;
const text = () => metricFileTemplate(as({}))!;

describe("metricFileTemplate", () => {
  it("is made only for someone who may use the page", () => {
    expect(metricFileTemplate(as({ role: "admin" }))).not.toBeNull();
    expect(metricFileTemplate(as({ role: "member" }))).toBeNull();
    expect(metricFileTemplate(as({ key: true }))).toBeNull();
  });

  it("has a header with the reader's columns, in its order, then an example row and a notes row", () => {
    const lines = text().replace(/^﻿/, "").trimEnd().split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe(METRIC_FILE_COLUMNS.map((c) => `"${c}"`).join(","));
    expect(lines[2].startsWith(`"${METRIC_FILE_NOTES_MARK}`)).toBe(true);
  });

  it("is read back with the example Metric alone and no problem, and the notes row is not read", () => {
    const r = readMetricFile(text());
    if (!r.ok) throw new Error(r.message);
    expect(r.unknownColumns).toEqual([]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ ok: true, name: "Weekly sign-ups", row: 2 });
  });

  it("writes every cell quoted, none starting as a formula, and the example names nobody real", () => {
    const body = text();
    expect(body).not.toMatch(/"[=+\-@]/);
    expect(body).toContain("@example.com");
  });

  it("leaves out a notes row however it is cased, and keeps a Metric that only resembles it", () => {
    const r = readMetricFile(`Name\n"notes, NOT read: x"\n"Notes, read later"\n`);
    if (!r.ok) throw new Error(r.message);
    expect(r.rows.map((x) => x.name)).toEqual(["Notes, read later"]);
  });
});
