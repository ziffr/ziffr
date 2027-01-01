// Guard for the peer standing gate (spec 0097, ticket 0, Licensing decisions 3 and 8; GLOSSARY: Feature Access): the key is
// registered with its free taste of 3, nothing in ee/peer-standing reads the allowance from anywhere but Feature Access, and
// the gate is written once, in gate.ts. A later route that works out a standing must call gatePeerStanding; this test lists the
// files that may read the key so a new caller is a deliberate edit, never a quiet one.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FEATURES, resolveFeature } from "./feature-access";
import { findRepoRoot } from "./internal/repo-root.test-helper";

const dir = join(findRepoRoot(__dirname, join("ee", "peer-standing", "src")), "ee", "peer-standing", "src");
const files = readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
const read = (f: string) => readFileSync(join(dir, f), "utf8");
// "process" + ".env" is built here so this file does not match a scan of itself.
const ENV = ["process", "env"].join(".");

describe("the peer standing key", () => {
  it("is a number with a free default of 3, so with no grant the Analysis has its taste and no more", () => {
    expect(FEATURES.peer_standing_peers).toMatchObject({ kind: "number", tier: "free", default: 3 });
    expect(resolveFeature("peer_standing_peers", { size: null, override: null })).toMatchObject({ value: 3, source: "default" });
  });
  it("is never lowered below 3 by a License, and a License may give more", () => {
    const now = new Date("2027-03-01T12:00:00Z");
    const license = (value: number) => resolveFeature("peer_standing_peers", { size: null, override: null, license: { value, endsAt: null } }, now).value;
    expect(license(0)).toBe(3);
    expect(license(20)).toBe(20);
  });
});

describe("the gate in ee/peer-standing", () => {
  it("reads the allowance only through Feature Access, in gate.ts, and reads no environment variable or setting", () => {
    expect(files.filter((f) => read(f).includes('"peer_standing_peers"'))).toEqual(["gate.ts"]);
    for (const f of files) {
      const text = read(f);
      expect(text.includes(ENV), `${f} reads the environment`).toBe(false);
      expect(/installation_settings|installationSetting|searchParams|headers\(|cookies\(/.test(text), `${f} reads a setting or a request`).toBe(false);
    }
  });
  it("holds a gate that takes the Actor first and refuses, and reads two keys: the full analysis and the peer count", () => {
    const gate = read("gate.ts");
    expect(gate).toContain("export async function gatePeerStanding(actor: Actor, peers: readonly string[])");
    expect(gate).toContain("throw new PeerStandingLimit(");
    expect(gate.match(/featureAccess\(/g)?.length).toBe(2);
  });

  it("nothing outside ee/peer-standing imports the calculation without the gate: the app gets peerStanding only", () => {
    const root = findRepoRoot(__dirname);
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.name === "node_modules" || e.name === ".next" || e.name.startsWith(".") ? [] : e.isDirectory() ? walk(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));
    const users = [...walk(join(root, "packages")), ...walk(join(root, "apps")), ...walk(join(root, "ee")), ...walk(join(root, "extensions"))].filter((f) => readFileSync(f, "utf8").includes(["peer", "StandingOf"].join(""))).map((f) => f.slice(root.length + 1));
    expect(users.filter((f) => !f.startsWith("ee/peer-standing/")).sort()).toEqual([]);
  });

  it("only ee/peer-standing imports the anonymous view writes of the core (publish goes through the gate, spec 0097 Part B)", () => {
    const root = findRepoRoot(__dirname);
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.name === "node_modules" || e.name === ".next" || e.name.startsWith(".") ? [] : e.isDirectory() ? walk(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));
    const users = [...walk(join(root, "packages")), ...walk(join(root, "apps")), ...walk(join(root, "ee")), ...walk(join(root, "extensions"))].filter((f) => /peer-standing-views"/.test(readFileSync(f, "utf8"))).map((f) => f.slice(root.length + 1));
    expect(users.filter((f) => !/^ee\/peer-standing\/src\/anonymous(-standing)?(\.db)?\.(test\.)?tsx?$/.test(f) && !f.endsWith("peer-standing-gate.guard.test.ts")).sort()).toEqual([]);
    expect(read("anonymous.ts")).toMatch(/await gatePeerStanding\(actor, [^\n]*\);\n\s*return publishView\(/);
  });
});
