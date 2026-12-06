// No off-switch (spec 0087, "Making a bypass not trivial" (a); GLOSSARY: Feature Access, License): shipped code must not read the
// licensing gate, or an unlock-everything switch, from the environment, an Installation Setting or a request. The gate is the
// constant LICENSING_ENFORCED in licensing.ts, assigned a plain true or false, nothing else. Keep this check simple: it fails on
// a new switch; it does not prove there is none (a determined developer can patch their own build, which is accepted).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..", "..");
// "process" + ".env" is built here so this file does not match its own scan.
const ENV = ["process", "env"].join(".");

function sources(dirs: string[]): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      if (n === "node_modules" || n === ".next" || n === "dist" || n.startsWith(".")) continue;
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx|mjs)$/.test(n) && !/\.test\.(ts|tsx|mjs)$/.test(n)) out.push(p);
    }
  };
  for (const d of dirs) { try { walk(join(root, d)); } catch { /* no such folder */ } }
  return out;
}

const SHIPPED = sources(["packages", "apps", "ee"]);
// Names that read like a licensing off-switch. Allowed: the tldraw editor's own license key and the Offers master switch.
const SWITCH_NAME = /\b[A-Z][A-Z0-9_]*(?:LICENSE|ENTITLE|UNLOCK|BYPASS)[A-Z0-9_]*\b/g;
const ALLOWED_NAMES = new Set(["ZIFFR_TLDRAW_LICENSE_KEY", "LICENSING_ENFORCED"]);

describe("no off-switch for licensing", () => {
  it("assigns LICENSING_ENFORCED a plain true or false in licensing.ts, and nowhere else", () => {
    const own = join(root, "packages/core/src/licensing.ts");
    expect(readFileSync(own, "utf8")).toMatch(/^export const LICENSING_ENFORCED: boolean = (?:true|false);$/m);
    for (const f of SHIPPED) {
      if (f === own) continue;
      const text = readFileSync(f, "utf8");
      expect(/LICENSING_ENFORCED\s*(?::[^=]*)?=[^=>]/.test(text), `${f} assigns LICENSING_ENFORCED`).toBe(false);
      for (const line of text.split("\n")) {
        if (!line.includes("LICENSING_ENFORCED")) continue;
        expect(line.includes(ENV) || line.includes("installation_settings") || /searchParams|headers\(|cookies\(/.test(line), `${f}: ${line.trim()}`).toBe(false);
      }
    }
    const lines = readFileSync(own, "utf8").split("\n").filter((l) => !l.trim().startsWith("//"));
    expect(lines.join("\n")).not.toMatch(/process|env|db\(|settings|import /);
  });

  it("reads no licensing switch from the environment anywhere in shipped code", () => {
    for (const f of SHIPPED) {
      const text = readFileSync(f, "utf8");
      for (const m of text.matchAll(new RegExp(`${ENV.replace(".", "\\.")}\\.([A-Z0-9_]+)`, "g"))) {
        const name = m[1];
        if (ALLOWED_NAMES.has(name)) continue;
        expect(/LICENSE|ENTITLE|UNLOCK|BYPASS/.test(name), `${f} reads ${name} from the environment`).toBe(false);
      }
    }
  });

  it("reads the build's release date from no environment variable, only from the generated file", () => {
    for (const f of SHIPPED) {
      for (const line of readFileSync(f, "utf8").split("\n")) {
        expect(/RELEASE_DATE/.test(line) && line.includes(ENV), `${f} reads a release date from the environment: ${line.trim()}`).toBe(false);
      }
    }
  });

  it("adds no such name to the Installation settings catalogue or the settings code", () => {
    for (const f of ["packages/core/src/installation-catalogue.ts", "packages/core/src/installation-settings.ts"]) {
      for (const m of readFileSync(join(root, f), "utf8").matchAll(SWITCH_NAME)) {
        expect(ALLOWED_NAMES.has(m[0]), `${f} names ${m[0]}`).toBe(true);
      }
    }
  });

  it("reads no ZIFFR_OFFERS-style master switch for licensing: only the Offers switch exists and it is for Offers", () => {
    const text = readFileSync(join(root, "packages/core/src/feature-access.ts"), "utf8");
    expect(text).not.toContain("ZIFFR_");
    expect(text).not.toContain(ENV);
  });
});
