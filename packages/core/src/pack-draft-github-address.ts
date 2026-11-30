// The address of a Pack file on GitHub (spec 0073, ticket 12; GLOSSARY: Pack Draft, Pack): which typed addresses are
// taken, and where such a file is read from. Pure.
// Security: the address is untrusted and decides what the server requests. It is judged as typed, before any URL parser
// could rewrite it, and only a file's page on github.com passes: https, no credentials, port, query, fragment,
// backslash or dot segment. The address the server reads is built here, on one fixed host, each part encoded again, so
// nothing typed can name another host or leave its place in the path.

/** What is said of an address that is not taken. */
export const GITHUB_ADDRESS_WORDS = "Paste the address of one file on github.com, as your browser shows it: https://github.com/owner/repository/blob/main/my.pack.json, with nothing after a ? or #.";

/** The longest address taken, in characters, as typed and as kept. */
const LONGEST = 1000;
const START = "https://github.com/";
// Characters no address holds as a browser shows it, or that a URL parser would drop or turn into others.
const NOT_TYPED = /[\s\\?#\p{Cc}\p{Cf}\p{Cs}]/u;
// What no decoded part of a path may hold: a separator, an encoding of an encoding, or characters nobody sees.
const NOT_IN_PART = /[/\\%\p{Cc}\p{Cf}\p{Cs}]/u;

/** One part of the path, decoded, or null where it is empty, a dot segment, badly encoded or holds what no part may. */
function part(typed: string): string | null {
  let out: string;
  try {
    out = decodeURIComponent(typed);
  } catch {
    return null;
  }
  return !out || out === "." || out === ".." || NOT_IN_PART.test(out) ? null : out;
}

/** A typed address of a file on github.com: the address to keep, and the one fixed place its content is read from. Null
 * for everything else. */
export function parseGithubFileAddress(input: unknown): { address: string; raw: string } | null {
  if (typeof input !== "string" || input.length > LONGEST * 2) return null;
  const typed = input.trim();
  if (typed.length > LONGEST || !typed.startsWith(START) || NOT_TYPED.test(typed)) return null;
  const [owner, repository, page, ...rest] = typed.slice(START.length).split("/");
  if (!/^[A-Za-z0-9_-]+$/.test(owner) || !/^[A-Za-z0-9._-]+$/.test(repository ?? "") || repository === "." || repository === "..") return null;
  // "blob" is a file's page; behind it stand the branch, tag or commit (which may hold slashes) and the file's path.
  if (page !== "blob" || rest.length < 2) return null;
  const parts = rest.map(part);
  if (parts.some((p) => p === null)) return null;
  const path = (parts as string[]).map(encodeURIComponent).join("/");
  const address = `${START}${owner}/${repository}/blob/${path}`;
  if (address.length > LONGEST) return null;
  return { address, raw: `https://raw.githubusercontent.com/${owner}/${repository}/${path}` };
}
