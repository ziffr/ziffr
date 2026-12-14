// The Alpenflug Rescue example (GLOSSARY: Showcase File): a small, internal-only air-rescue service in one Workspace passes the check.
import { fileURLToPath } from "node:url";
import { run } from "./run.js";

const example = fileURLToPath(new URL("../../../docs/guides/examples/showcases/alpenflug-rescue", import.meta.url));

describe("the Alpenflug Rescue example", () => {
  it("passes the check", () => {
    expect(run(["check", example]).code).toBe(0);
  });
  it("explains one Workspace with no Offers", () => {
    const text = run(["explain", example]).out.join("\n");
    expect(text).toContain("1 Workspace");
    expect(text).toContain("No Offers");
  });
});
