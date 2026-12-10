// The Boreal Chemicals example (GLOSSARY: Showcase File): a process-industry company with a batch plant, a laboratory, partners and a Guest auditor passes the check.
import { fileURLToPath } from "node:url";
import { run } from "./run.js";

const example = fileURLToPath(new URL("../../../docs/guides/examples/showcases/boreal-chemicals", import.meta.url));

describe("the Boreal Chemicals example", () => {
  it("passes the check", () => {
    expect(run(["check", example]).code).toBe(0);
  });
  it("explains four Workspaces", () => {
    const text = run(["explain", example]).out.join("\n");
    expect(text).toContain("4 Workspaces");
    expect(text).toContain("Boreal Batch Plant Operations");
  });
});
