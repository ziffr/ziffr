// Which addresses of a Teams account count as the person's (spec 0076; GLOSSARY: Connector). Pure.
import { describe, expect, it } from "vitest";
import { offeredWays, teamsAddresses } from "./teams-api";

describe("the addresses of a Teams account", () => {
  it("counts the email address only on the sign-in name's domain, whatever its case", () => {
    expect(teamsAddresses(" Ann.Lee@Corp.Example ", "al@corp.example")).toEqual(["ann.lee@corp.example", "al@corp.example"]);
    expect(teamsAddresses("al@corp.example", "AL@CORP.EXAMPLE")).toEqual(["al@corp.example", "al@corp.example"]);
  });

  it("drops an email address of any other domain, and always counts the sign-in name", () => {
    for (const email of ["victim@other.example", "victim@sub.corp.example", "victim@corp.example.other", "victim@notcorp.example", "al@corp.example@other.example", "corp.example", `${"x".repeat(320)}@corp.example`, "", null, 5]) {
      expect(teamsAddresses(email, "al@corp.example"), String(email)).toEqual(["al@corp.example"]);
    }
  });

  it("counts nothing without a sign-in name", () => {
    for (const signIn of [undefined, null, "", "al", 5, `${"x".repeat(320)}@corp.example`]) {
      expect(teamsAddresses("victim@corp.example", signIn), String(signIn)).toEqual([]);
    }
  });
});

describe("the ways people are shown", () => {
  const ways = ["slack", "teams", "telegram"];
  it("leaves Teams out while the server does not offer it", () => {
    for (const env of [{}, { ZIFFR_TEAMS_PREVIEW: "0" }]) expect(offeredWays(ways, env)).toEqual(["slack", "telegram"]);
  });
  it("keeps Teams where the server offers it", () => {
    expect(offeredWays(ways, { ZIFFR_TEAMS_PREVIEW: "1" })).toEqual(ways);
  });
});
