// Which addresses of a Teams account count as the person's (spec 0076; GLOSSARY: Connection). Pure.
import { describe, expect, it } from "vitest";
import { offeredWays, teamsAddresses, teamsApp } from "./teams-api";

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
  it("leaves Teams out where it is not offered", () => {
    expect(offeredWays(ways, false)).toEqual(["slack", "telegram"]);
  });
  it("keeps Teams where it is offered", () => {
    expect(offeredWays(ways, true)).toEqual(ways);
  });
});

describe("the bot", () => {
  const env = { ZIFFR_TEAMS_APP_ID: "11111111-1111-1111-1111-111111111111", ZIFFR_TEAMS_APP_SECRET: "client-secret", ZIFFR_TEAMS_TENANT_ID: "22222222-2222-2222-2222-222222222222", ZIFFR_SITE_URL: "https://ziffr.example.com" };
  it("is there with the three values and a public https address, whatever an old preview switch says", () => {
    for (const old of [undefined, "0", "1"]) expect(teamsApp({ ...env, ZIFFR_TEAMS_PREVIEW: old })).not.toBeNull();
    expect(teamsApp({ ...env, ZIFFR_TEAMS_APP_SECRET: undefined })).toBeNull();
    expect(teamsApp({ ZIFFR_TEAMS_PREVIEW: "1" })).toBeNull();
  });
});
