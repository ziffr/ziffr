// Which addresses of a Pack file on GitHub are taken (spec 0073, ticket 12; GLOSSARY: Pack Draft).
import { describe, expect, it } from "vitest";
import { parseGithubFileAddress } from "./pack-draft-github-address";

const FILE = "https://github.com/acme/packs/blob/main/sales.pack.json";

describe("the address of a file on GitHub", () => {
  it("is read from the raw host, built from its parts", () => {
    expect(parseGithubFileAddress(FILE)).toEqual({ address: FILE, raw: "https://raw.githubusercontent.com/acme/packs/main/sales.pack.json" });
    expect(parseGithubFileAddress(`  ${FILE}\n`)?.address).toBe(FILE);
  });

  it("takes a branch with slashes, folders, and a name with spaces and umlauts, each part encoded", () => {
    const file = parseGithubFileAddress("https://github.com/Acme-1/my.packs/blob/feature/x/a%20b/B%C3%BCro@1.json");
    expect(file?.raw).toBe("https://raw.githubusercontent.com/Acme-1/my.packs/feature/x/a%20b/B%C3%BCro%401.json");
    expect(parseGithubFileAddress(file!.address)).toEqual(file);
    expect(parseGithubFileAddress("https://github.com/acme/packs/blob/main/%3Ftoken=1%23a.json")?.raw)
      .toBe("https://raw.githubusercontent.com/acme/packs/main/%3Ftoken%3D1%23a.json");
  });

  it.each([
    ["no text", 7],
    ["nothing", ""],
    ["not an address", "sales.pack.json"],
    ["http", "http://github.com/acme/packs/blob/main/a.json"],
    ["another scheme", "file://github.com/acme/packs/blob/main/a.json"],
    ["no scheme", "github.com/acme/packs/blob/main/a.json"],
    ["a scheme in capitals", "HTTPS://github.com/acme/packs/blob/main/a.json"],
    ["another host", "https://gitlab.com/acme/packs/blob/main/a.json"],
    ["the raw host", "https://raw.githubusercontent.com/acme/packs/main/a.json"],
    ["a subdomain", "https://gist.github.com/acme/packs/blob/main/a.json"],
    ["a longer name", "https://github.com.evil.test/acme/packs/blob/main/a.json"],
    ["a trailing dot", "https://github.com./acme/packs/blob/main/a.json"],
    ["a user", "https://me@github.com/acme/packs/blob/main/a.json"],
    ["a user and password", "https://me:secret@github.com/acme/packs/blob/main/a.json"],
    ["a user that looks like the host", "https://github.com@evil.test/acme/packs/blob/main/a.json"],
    ["a port", "https://github.com:443/acme/packs/blob/main/a.json"],
    ["an empty port", "https://github.com:/acme/packs/blob/main/a.json"],
    ["a query", `${FILE}?raw=true`],
    ["an empty query", `${FILE}?`],
    ["a fragment", `${FILE}#L10`],
    ["a backslash", "https://github.com/acme/packs/blob/main\\..\\a.json"],
    ["a space inside", "https://github.com/acme/packs/blob/main/a b.json"],
    ["a line break inside", "https://github.com/acme/packs/blob/main/a\n.json"],
    ["a tab inside", "https://github.com/acme/packs/blob/main/.\t./a.json"],
    ["a hidden character", "https://github.com/acme/packs/blob/main/a​.json"],
    ["a dot segment", "https://github.com/acme/packs/blob/main/../../other/a.json"],
    ["a single dot segment", "https://github.com/acme/packs/blob/main/./a.json"],
    ["an encoded dot segment", "https://github.com/acme/packs/blob/main/%2e%2E/a.json"],
    ["a half-encoded dot segment", "https://github.com/acme/packs/blob/main/.%2e/a.json"],
    ["a doubly encoded dot segment", "https://github.com/acme/packs/blob/main/%252e%252e/a.json"],
    ["an encoded slash", "https://github.com/acme/packs/blob/main/..%2F..%2Fa.json"],
    ["an encoded backslash", "https://github.com/acme/packs/blob/main/..%5Ca.json"],
    ["an encoded line break", "https://github.com/acme/packs/blob/main/a%0D%0A.json"],
    ["an encoded zero", "https://github.com/acme/packs/blob/main/a%00.json"],
    ["a broken encoding", "https://github.com/acme/packs/blob/main/a%zz.json"],
    ["bytes that are no text", "https://github.com/acme/packs/blob/main/a%FF.json"],
    ["a dot segment as owner", "https://github.com/../packs/blob/main/a.json"],
    ["a dot segment as repository", "https://github.com/acme/../blob/main/a.json"],
    ["an encoded owner", "https://github.com/ac%6De/packs/blob/main/a.json"],
    ["no owner", "https://github.com//packs/blob/main/a.json"],
    ["an empty part", "https://github.com/acme/packs/blob/main//a.json"],
    ["a folder's trailing slash", "https://github.com/acme/packs/blob/main/a/"],
    ["a repository", "https://github.com/acme/packs"],
    ["a folder", "https://github.com/acme/packs/tree/main/packs"],
    ["a raw page", "https://github.com/acme/packs/raw/main/a.json"],
    ["no file", "https://github.com/acme/packs/blob/main"],
    ["a release download", "https://github.com/acme/packs/releases/download/v1/a.json"],
    ["a very long address", `https://github.com/acme/packs/blob/main/${"a".repeat(1000)}.json`],
    ["an address too long once encoded", `https://github.com/acme/packs/blob/main/${"ü".repeat(300)}.json`],
  ])("refuses %s", (_what, address) => {
    expect(parseGithubFileAddress(address)).toBeNull();
  });
});
