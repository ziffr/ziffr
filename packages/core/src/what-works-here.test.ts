// Which channel Sources a page may name (spec 0021; GLOSSARY: Source).
import { describe, expect, it } from "vitest";
import { sourcesNotSetUp, type WayState } from "./what-works-here";

const way = (w: WayState["way"], state: WayState["state"]): WayState => ({ way: w, label: w, state, reason: "", limit: null });

describe("sourcesNotSetUp", () => {
  const ways = [way("email", "real"), way("slack", "off"), way("telegram", "simulated")];

  it("leaves out the channels that are off, simulated or not offered, and never the web form or API", () => {
    expect([...sourcesNotSetUp(ways, false)].sort()).toEqual(["slack", "teams", "telegram", "whatsapp"]);
  });

  it("names every channel in the demo, whose simulator stands in for them", () => {
    expect(sourcesNotSetUp(ways, true).size).toBe(0);
  });
});
