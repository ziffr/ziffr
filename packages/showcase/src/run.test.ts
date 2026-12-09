// The command (GLOSSARY: Showcase File): check, vocabulary and explain on the neutral example and on a broken folder.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "./run.js";

const example = fileURLToPath(new URL("../../../docs/guides/examples/showcases/fund", import.meta.url));

describe("showcase check", () => {
  it("passes the example", () => {
    expect(run(["check", example]).code).toBe(0);
  });
  it("gives JSON for a program and the line in text", () => {
    const dir = mkdtempSync(join(tmpdir(), "showcase-"));
    const file = { format: "ziffr.showcase/1", organisation: { name: "X" }, workspaces: [{ slug: "xx", name: "X", metrics: [{ id: "m", name: "M", shape: "flatt" }] }] };
    writeFileSync(join(dir, "showcase.json"), JSON.stringify(file, null, 2));
    const r = run(["check", dir, "--json"]);
    expect(r.code).toBe(1);
    const out = JSON.parse(r.out[0]);
    expect(out.ok).toBe(false);
    expect(out.mistakes[0].path).toBe("workspaces[0].metrics[0].shape");
    expect(out.mistakes[0].didYouMean).toBe("flat");
    expect(out.mistakes[0].line).toBe(14);
    const text = run(["check", dir]).out.join("\n");
    expect(text).toContain("showcase.json:14");
    expect(text).toContain("Did you mean “flat”?");
    expect(text).toContain("1 mistake.");
  });
  it("says when there is no file, and how to use the command", () => {
    expect(run(["check", tmpdir()]).code).toBe(2);
    expect(run([]).out[0]).toBe("Usage:");
  });
});

describe("showcase vocabulary", () => {
  it("prints every closed list", () => {
    const text = run(["vocabulary"]).out.join("\n");
    for (const word of ["steady-growth", "recovering", "ziffr/saas-metrics", "crm-feed", "quarterly-board", "EUR"]) expect(text).toContain(word);
    expect(Object.keys(JSON.parse(run(["vocabulary", "--json"]).out[0]))).toContain("shapes");
  });
});

describe("showcase explain", () => {
  it("says in words what the example builds, with the to-do list", () => {
    const text = run(["explain", example]).out.join("\n");
    expect(text).toContain("Example Fund: 6 Workspaces in one Organisation");
    expect(text).toContain("declared");
    expect(text).toContain("Connections only a person can make");
    expect(text).toContain("Connect Slack for Example Fund: an Owner of the Slack workspace presses Add to Slack.");
    expect(text).toContain("CRM Feed (CRM to Ziffr flow) in 5 Workspaces");
  });
});
