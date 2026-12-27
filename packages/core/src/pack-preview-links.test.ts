// The Preview of a Starter Kit (GLOSSARY: Partner Link) goes to a browser: a link that opens only after unlock keeps
// its words there and not its address.
import { describe, expect, it } from "vitest";
import { checkPack } from "./pack";
import { browserManifestOf } from "./packs";
import { PACK } from "./pack.test";

const link = { title: "The course", description: "Twelve lessons.", url: "https://learn.acme.io/course" };

describe("Partner Links in a Preview's manifest", () => {
  it("keeps the address only of a link that opens in the trial", () => {
    const partner_links = [link, { ...link, title: "Unlocked", opens: "unlock" }, { ...link, title: "Office hours", opens: "trial", url: "https://learn.acme.io/hours" }];
    const res = checkPack(JSON.stringify({ ...PACK, format: "ziffr.pack/8", ziffr: ">=0.53", partner_links }));
    if (!res.ok) throw new Error(JSON.stringify(res.problems));
    const sent = browserManifestOf(res.pack);
    expect(sent.partner_links).toEqual([
      { title: "The course", description: "Twelve lessons." },
      { title: "Unlocked", description: "Twelve lessons.", opens: "unlock" },
      { title: "Office hours", description: "Twelve lessons.", opens: "trial", url: "https://learn.acme.io/hours" },
    ]);
    expect(JSON.stringify(sent)).not.toContain("/course");
  });
});
