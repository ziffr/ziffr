// The Kestrel Precision example (GLOSSARY: Showcase File): a manufacturer with plants, suppliers and a Guest auditor passes the check.
import { fileURLToPath } from "node:url";
import { run } from "./run.js";

const example = fileURLToPath(new URL("../../../docs/guides/examples/showcases/kestrel-precision", import.meta.url));

describe("the Kestrel Precision example", () => {
  it("passes the check", () => {
    expect(run(["check", example]).code).toBe(0);
  });
  it("explains five Workspaces, three of them made by one loop", () => {
    const text = run(["explain", example]).out.join("\n");
    expect(text).toContain("5 Workspaces");
    expect(text).toContain("Kestrel Moulding Plant");
  });
});
