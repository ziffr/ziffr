// The pure parts of the wrapper commands (GLOSSARY: Showcase File): scaffolding from an example, the people `run` prints links for,
// and the doctor's lines (which never hold a key).
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkShowcaseText } from "./check.js";
import { readJsonText } from "./json-text.js";
import { run } from "./run.js";
import { doctorLines, EXAMPLES, peopleToVisit, scaffoldBrief, scaffoldFile } from "./wrapper.js";

const fresh = () => join(mkdtempSync(join(tmpdir(), "showcase-new-")), "mine");

describe("showcase new", () => {
  it.each(EXAMPLES)("makes a folder from %s that passes check", (from) => {
    const dir = fresh();
    const r = run(["new", dir, "--from", from]);
    expect(r.code).toBe(0);
    expect(existsSync(join(dir, "brief.md"))).toBe(true);
    expect(readFileSync(join(dir, "brief.md"), "utf8")).toContain("TODO");
    const read = readJsonText(readFileSync(join(dir, "showcase.json"), "utf8"));
    expect(read.ok && (read.value as { organisation: { name: string } }).organisation.name).toBe("TODO Organisation name");
    expect(run(["check", dir]).code).toBe(0);
    // The first case loads the whole format cold: on a busy CI runner that can pass the default 5 seconds.
  }, 30_000);
  it("starts from the fund when no example is named", () => {
    expect(run(["new", fresh()]).code).toBe(0);
  }, 30_000);
  it("refuses an unknown example and a folder that is not empty", () => {
    expect(run(["new", fresh(), "--from", "nothing"])).toMatchObject({ code: 2 });
    const dir = fresh();
    run(["new", dir]);
    expect(run(["new", dir]).code).toBe(2);
  });
  it("scaffolds the brief in the order a file is written", () => {
    const b = scaffoldBrief("fund");
    const at = ["Who they are", "Workspaces", "People", "Numbers that matter", "Story", "Look", "Connections"].map((h) => b.indexOf(h));
    expect(at.every((n) => n >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
  it("keeps everything of the example but the name", () => {
    const text = JSON.stringify({ format: "ziffr.showcase/1", organisation: { name: "Real Co" }, workspaces: [] });
    const out = scaffoldFile(text);
    const read = readJsonText(out);
    expect(read.ok && read.value).toEqual({ format: "ziffr.showcase/1", meta: { name: "TODO name of this file", version: "0.1", author: "TODO your name or firm", licence: "Proprietary" }, organisation: { name: "TODO Organisation name" }, workspaces: [] });
  });
  it("starts with a header comment and a meta block", () => {
    const out = scaffoldFile(JSON.stringify({ format: "ziffr.showcase/1", organisation: { name: "Real Co" }, workspaces: [] }));
    expect(out.startsWith("// A Ziffr Showcase File")).toBe(true);
    expect(out).toContain("private) git repository");
    expect(out).toContain('"licence"');
  });
});

describe("peopleToVisit", () => {
  it("lists every written-out person with the Workspace", () => {
    const file = { format: "ziffr.showcase/1", organisation: { name: "X" }, workspaces: [{ slug: "aa", name: "A", metrics: [{ id: "m", name: "M" }], people: [{ id: "sara", name: "Sara", email: "sara@x.invalid", role: "owner" }] }, { slug: "bb", name: "B", metrics: [{ id: "m", name: "M" }] }] };
    const checked = checkShowcaseText(JSON.stringify(file), {});
    expect(peopleToVisit(checked.expanded!)).toEqual([{ workspace: "aa", person: "sara", name: "Sara", role: "owner", email: "sara@x.invalid" }]);
  });
});

describe("doctorLines", () => {
  const ready = { showcasesOn: true, supabaseUrlSet: true, serviceKeySet: true, adminEmail: "a@b.example", adminIsInstallationAdmin: true, runnerVersion: 5, appBuild: { stale: false, missing: false, reason: "" }, playwrightReady: true, port3000Free: true };
  it("says what is ready and names the versions", () => {
    const text = doctorLines(ready).join("\n");
    expect(text).toContain("ziffr.showcase/1");
    expect(text).toContain("Runner version: 5");
    expect(text).toContain("Status: ok");
  });
  it("says plainly that offered widgets need Offers switched on", () => {
    expect(doctorLines({ ...ready, offersOn: false }).join("\n")).toContain("needs Offers switched on (ZIFFR_OFFERS) to build offered widgets");
    expect(doctorLines({ ...ready, offersOn: true }).join("\n")).toContain("Offers switched on (ZIFFR_OFFERS): yes");
  });
  it("names what is not ready, and never prints a key", () => {
    const text = doctorLines({ ...ready, serviceKeySet: false, showcasesOn: false, adminIsInstallationAdmin: false }).join("\n");
    expect(text).toContain("NOT SET");
    expect(text).toContain("NO");
    expect(text).toContain("fix it before showcase run");
    expect(text).not.toMatch(/eyJ|sb_secret/);
  });
  it("says whether the built app is stale and the gate's prerequisites are met", () => {
    const stale = doctorLines({ ...ready, appBuild: { stale: true, missing: false, reason: "packages/core/src/x.ts changed after the build" }, playwrightReady: false, port3000Free: false }).join("\n");
    expect(stale).toContain("STALE, packages/core/src/x.ts changed after the build; gate rebuilds it");
    expect(stale).toContain("NOT INSTALLED");
    expect(stale).toContain("in use");
    expect(doctorLines(ready).join("\n")).toContain("Built app for the gate (apps/web/.next): fresh");
  });
  it("says so when the database was not reached", () => {
    expect(doctorLines({ ...ready, showcasesOn: null, adminIsInstallationAdmin: null }).join("\n")).toContain("unknown");
  });
});
