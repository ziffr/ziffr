// The Marketplace contract (spec 0059, #1192): answers a service may send, and a table of answers it may not, held to
// the check a service and Ziffr share; and the published schema, generated from the definitions the checks run.
// UPDATE_REFERENCE=1 writes it.
import { PACK_LIMITS } from "./pack.js";
import { generateKeyPairSync, sign } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  checkHandOverStatus, listedExtras, marketplaceSearchPath, UNSTATED_ZIFFR, checkMarketplaceAnswer, checkRevocation, checkWithdrawal, marketplaceKeyId, marketplacePackPath, marketplaceReportPath, marketplaceVersionPath, MARKETPLACE_CONTRACT, MARKETPLACE_SCHEMA,
  packSha256, REVOCATION_FORMAT, STATEMENT_FORMAT, statusFindings, verifyPackStatement, WITHDRAWAL_FORMAT, type MarketplaceAnswerKind, type MarketplaceKeys,
} from "./marketplace.js";
import { checkSchema } from "./json-check.js";
import { packWithHandle } from "./marketplace-publish.js";
import { run } from "./run.js";

/** A key pair as a Marketplace would hold one: the public key as readers take it, its id, and a way to sign a text. */
function keyPair() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const raw = publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("base64");
  return { raw, id: marketplaceKeyId(raw)!, sign: (text: string) => sign(null, Buffer.from(text, "utf8"), privateKey).toString("base64") };
}

const SIGNING = keyPair();
const RESERVE = keyPair();
const STRANGER = keyPair();
const KEYS: MarketplaceKeys = { signing: [SIGNING.raw], reserve: [RESERVE.raw] };

const PACK = {
  format: "ziffr.pack/1", id: "someone/shop", name: "Shop", version: "1.0.0", summary: "Orders and revenue.", author: { name: "Someone" }, license: "MIT",
  contents: { metrics: [{ key: "orders", metric: { format: "ziffr.metric/1", name: "Orders", period: "week", aggregation: "sum", polarity: "higher" } }] },
};
const FILE = JSON.stringify(PACK);
const ASKED = { id: "someone/shop", version: "1.0.0" };

/** A signed statement about FILE, with what a test changes. */
function signed(change: Record<string, unknown> = {}, key = SIGNING) {
  const statement = JSON.stringify({ format: STATEMENT_FORMAT, ...ASKED, sha256: packSha256(FILE), key: key.id, signed: "2026-11-26T09:00:00Z", reviewed: false, ...change });
  return { statement, signature: key.sign(statement) };
}
/** A revocation of `target`, signed by `by`. */
function revocation(target = SIGNING.id, by = RESERVE, change: Record<string, unknown> = {}) {
  const statement = JSON.stringify({ format: REVOCATION_FORMAT, key: target, signed: "2026-11-26T09:00:00Z", ...change });
  return { statement, signature: by.sign(statement) };
}

/** A withdrawal of another Pack, signed by `by`, with what a test changes. */
function withdrawal(change: Record<string, unknown> = {}, by = SIGNING) {
  const statement = JSON.stringify({ format: WITHDRAWAL_FORMAT, id: "other/club", state: "withdrawn", reason: "It copied another Pack.", sequence: 7, key: by.id, signed: "2026-11-26T09:00:00Z", ...change });
  return { statement, signature: by.sign(statement) };
}
const restored = (change: Record<string, unknown> = {}, by = SIGNING) => withdrawal({ state: "restored", reason: undefined, ...change }, by);

const LISTING = { id: "someone/shop", name: "Shop", summary: "Orders and revenue.", author: "Someone", license: "MIT", version: "1.0.0" };
const KEY = "k".repeat(43);
const ABOUT = { ...ASKED, sha256: packSha256(FILE) };
const status = (state: string, more: Record<string, unknown> = {}) => ({ state, ...ABOUT, ...more });
const FINDING = { path: "contents.metrics[0]", line: 3, message: "needs the field “name”." };

const GOOD: [MarketplaceAnswerKind, string, unknown][] = [
  ["packs", "no Pack", { packs: [] }],
  ["packs", "a listing, with a new creator's mark and a field a reader does not know", { packs: [{ ...LISTING, newCreator: true, later: 1 }] }],
  ["version", "a signed file", { file: FILE, ...signed() }],
  ["version", "a file a moderator looked at", { file: FILE, ...signed({ reviewed: true }) }],
  ["download", "a signed download", { format: "ziffr.pack-download/1", file: FILE, ...signed() }],
  ["version", "a file signed by the reserve key after it revoked the signing key", { file: FILE, ...signed({}, RESERVE), revocations: [revocation()] }],
  ["updates", "nothing newer", { updates: [] }],
  ["updates", "a newer version and a withdrawal", { updates: [{ id: "someone/shop", version: "1.1.0" }], withdrawals: [withdrawal()] }],
  ["updates", "a withdrawal taken back, beside an update of that Pack", { updates: [{ id: "other/club", version: "1.1.0" }], withdrawals: [restored()] }],
  ["updates", "a withdrawal signed by the reserve key after it revoked the signing key", { updates: [], withdrawals: [withdrawal({}, RESERVE)], revocations: [revocation()] }],
  ["updatesRequest", "what an Installation sends", { ziffr: "0.50.0", installed: [ASKED] }],
  ["statusRequest", "a Status Key and nothing else", { statusKey: KEY }],
  ["status", "a version that waits for the person", status("waiting-for-person")],
  ["status", "a first version whose handle is not chosen yet", status("waiting-for-person", { id: "unpublished/shop" })],
  ["status", "a version that waits for the signer", status("waiting-for-signer")],
  ["status", "a version of Ziffr's own that waits for its release", status("waiting-for-release", { id: "ziffr/shop" })],
  ["status", "a held version", status("held", { reasons: ["The first Pack of a new creator."] })],
  ["status", "a refused version, with a finding with a line and one without", status("refused", { findings: [FINDING, { path: "", message: "Bad <name>, see https://x.example." }] })],
  ["status", "a published version", status("published")],
  ["status", "a withdrawn version", status("withdrawn", { reason: "It copied another Pack." })],
  ["status", "a hand-over that expired", { state: "expired" }],
];

const BAD: [MarketplaceAnswerKind, string, unknown, string][] = [
  ["packs", "no list", {}, "needs the field “packs”"],
  ["packs", "too many", { packs: Array.from({ length: MARKETPLACE_CONTRACT.results + 1 }, (_, n) => ({ ...LISTING, id: `a/b${n}` })) }, "at most 50"],
  ["packs", "an id that is a path", { packs: [{ ...LISTING, id: "../../etc/passwd" }] }, "packs[0].id"],
  ["packs", "markup in a name", { packs: [{ ...LISTING, name: "<script>alert(1)</script>" }] }, "packs[0].name"],
  ["packs", "an address in a summary", { packs: [{ ...LISTING, summary: "Go to evil.com now" }] }, "packs[0].summary"],
  ["packs", "a paid Pack", { packs: [{ ...LISTING, license: "Ziffr-Pack-1.0" }] }, "only free or priced Starter Kits"],
  ["packs", "a Pack listed twice", { packs: [LISTING, LISTING] }, "listed twice"],
  ["packs", "a mark that is not true or false", { packs: [{ ...LISTING, newCreator: "yes" }] }, "newCreator"],
  ["version", "only a file", { file: FILE }, "needs the field “statement”"],
  ["version", "the signature over the file, as before", { file: FILE, signature: SIGNING.sign(FILE) }, "needs the field “statement”"],
  ["version", "a file with half a character, signed as its replacement", { file: `${FILE}\uD800`, ...signed({ sha256: packSha256(`${FILE}\uFFFD`) }) }, "lone surrogate"],
  ["version", "a file that is no Pack", { file: "{}", ...signed({ sha256: packSha256("{}") }) }, "is not a Starter Kit"],
  ["version", "another hash", { file: FILE, ...signed({ sha256: "0".repeat(64) }) }, "not the SHA-256"],
  ["version", "a statement about another version", { file: FILE, ...signed({ version: "2.0.0" }) }, "are not the file's"],
  ["version", "a statement of an unknown format", { file: FILE, ...signed({ format: "ziffr.pack-signature/2" }) }, "statement.format"],
  ["version", "a statement with a field of its own", { file: FILE, ...signed({ trusted: true }) }, "statement.trusted"],
  ["version", "a statement without a time", { file: FILE, ...signed({ signed: "yesterday" }) }, "statement.signed"],
  ["version", "a changed statement", { file: FILE, ...signed(), statement: signed({ reviewed: true }).statement }, "does not hold (signature)"],
  ["version", "another key", { file: FILE, ...signed({}, STRANGER) }, "does not hold (signature)"],
  ["version", "a statement naming another key", { file: FILE, ...signed({ key: RESERVE.id }) }, "does not hold (statement)"],
  ["version", "a revoked key", { file: FILE, ...signed(), revocations: [revocation()] }, "does not hold (revoked)"],
  ["version", "the reserve key before any revocation", { file: FILE, ...signed({}, RESERVE) }, "does not hold (reserve)"],
  ["updates", "a withdrawal without a signature", { updates: [], withdrawals: [{ id: "a/b", reason: "Spam." }] }, "needs the field “statement”"],
  ["updates", "a withdrawal without a reason", { updates: [], withdrawals: [withdrawal({ reason: undefined })] }, "needs the field “reason”"],
  ["updates", "an empty reason", { updates: [], withdrawals: [withdrawal({ reason: "" })] }, "statement.reason"],
  ["updates", "a reason too long", { updates: [], withdrawals: [withdrawal({ reason: "x".repeat(201) })] }, "at most 200"],
  ["updates", "a reason with a link", { updates: [], withdrawals: [withdrawal({ reason: "See https://evil.example" })] }, "statement.reason"],
  ["updates", "a restoration that gives a reason", { updates: [], withdrawals: [restored({ reason: "Sorry." })] }, "statement.reason"],
  ["updates", "a withdrawal without a sequence", { updates: [], withdrawals: [withdrawal({ sequence: undefined })] }, "needs the field “sequence”"],
  ["updates", "a sequence that is not a whole number", { updates: [], withdrawals: [withdrawal({ sequence: 1.5 })] }, "statement.sequence"],
  ["updates", "two statements about one Pack", { updates: [], withdrawals: [withdrawal(), restored({ sequence: 8 })] }, "listed twice"],
  ["updates", "an update for a withdrawn Pack", { updates: [{ id: "other/club", version: "2.0.0" }], withdrawals: [withdrawal()] }, "has none"],
  ["updates", "a withdrawal signed by a stranger", { updates: [], withdrawals: [withdrawal({}, STRANGER)] }, "may sign"],
  ["updates", "a withdrawal signed by the reserve key before any revocation", { updates: [], withdrawals: [withdrawal({}, RESERVE)] }, "may sign"],
  ["updates", "a withdrawal signed by a revoked key", { updates: [], withdrawals: [withdrawal()], revocations: [revocation()] }, "may sign"],
  ["updates", "a revocation by the signing key", { updates: [], revocations: [revocation(RESERVE.id, SIGNING)] }, "signed by a reserve key"],
  ["updatesRequest", "a Workspace's name beside the list", { ziffr: "0.50.0", installed: [], workspace: "Acme" }, "workspace"],
  ["updatesRequest", "a Workspace beside a Pack", { ziffr: "0.50.0", installed: [{ ...ASKED, workspace: "Acme" }] }, "installed[0].workspace"],
  ["statusRequest", "no key", {}, "needs the field “statusKey”"],
  ["statusRequest", "a short key", { statusKey: "k".repeat(42) }, "statusKey"],
  ["statusRequest", "a key that is a path", { statusKey: `../${"k".repeat(40)}` }, "statusKey"],
  ["statusRequest", "a Workspace beside the key", { statusKey: KEY, workspace: "Acme" }, "workspace"],
  ["status", "no state", ABOUT, "state"],
  ["status", "a state nobody knows", status("approved"), "state"],
  ["status", "a state without the file's fingerprint", { state: "published", ...ASKED }, "needs the field “sha256”"],
  ["status", "an address beside a state", status("waiting-for-release", { id: "ziffr/shop", url: "https://evil.example" }), "url"],
  ["status", "an id that is a path", status("published", { id: "../../etc/passwd" }), "id"],
  ["status", "an expired hand-over that still names a file", status("expired"), "id"],
  ["status", "a hold without a reason", status("held"), "needs the field “reasons”"],
  ["status", "an empty list of reasons", status("held", { reasons: [] }), "reasons"],
  ["status", "too many reasons", status("held", { reasons: Array.from({ length: MARKETPLACE_CONTRACT.reasons + 1 }, () => "Spam.") }), "reasons"],
  ["status", "a reason with a link", status("held", { reasons: ["See https://evil.example"] }), "reasons[0]"],
  ["status", "markup in a withdrawal's reason", status("withdrawn", { reason: "<b>Spam</b>" }), "reason"],
  ["status", "a refusal without a finding", status("refused", { findings: [] }), "findings"],
  ["status", "too many findings", status("refused", { findings: Array.from({ length: MARKETPLACE_CONTRACT.findings + 1 }, () => FINDING) }), "findings"],
  ["status", "a control character in a finding", status("refused", { findings: [{ ...FINDING, message: "a\u001Bb" }] }), "findings[0].message"],
  ["status", "a finding too long", status("refused", { findings: [{ ...FINDING, message: "x".repeat(MARKETPLACE_CONTRACT.findingMessage + 1) }] }), "findings[0].message"],
  ["status", "a finding with a field of its own", status("refused", { findings: [{ ...FINDING, html: "x" }] }), "findings[0].html"],
  ["status", "a line that is no line", status("refused", { findings: [{ ...FINDING, line: 0 }] }), "findings[0].line"],
  ["status", "a published version without a handle", status("published", { id: "unpublished/shop" }), "no handle yet"],
  ["status", "a wait for a release outside Ziffr's own", status("waiting-for-release"), "“ziffr/” only"],
];

describe("the Marketplace's answers", () => {
  it.each(GOOD)("%s: takes %s", (kind, _name, value) => {
    expect(checkMarketplaceAnswer(kind, JSON.stringify(value), KEYS)).toEqual({ ok: true, value });
  });
  it.each(BAD)("%s: refuses %s", (kind, _name, value, message) => {
    const res = checkMarketplaceAnswer(kind, JSON.stringify(value), KEYS);
    expect(res.ok ? "" : res.problems.map((p) => `${p.path} ${p.message}`).join("\n")).toContain(message);
  });
  it("refuses what is not JSON, too big, too deep or says a field twice", () => {
    for (const text of ["<html>", "x".repeat(MARKETPLACE_CONTRACT.listBytes + 1), `{"packs":${"[".repeat(20)}${"]".repeat(20)}}`, '{"packs":[],"packs":[]}']) expect(checkMarketplaceAnswer("packs", text).ok).toBe(false);
  });
});

/** A listing with everything spec 0072 added. */
const FOUND = {
  ...LISTING, description: "The moderator’s words.", audience: { functions: ["sales"], industries: ["saas"] }, tags: ["Sales", "B2B"], firstSteps: true, topics: ["money"],
  featured: { rank: 1, line: "A good place to start." },
};
const listings = (...packs: unknown[]) => checkMarketplaceAnswer("packs", JSON.stringify({ packs }));

describe("finding Packs (spec 0072)", () => {
  it("takes an old listing and a new one", () => {
    expect(listings(LISTING, { ...FOUND, id: "someone/other" }).ok).toBe(true);
    expect(listings({ ...LISTING, audience: { industries: ["added-later"], laterPart: ["x"] }, topics: ["added-later"] }).ok).toBe(true);
  });
  it("is read by an older reader, which knows none of the new fields", () => {
    const now = MARKETPLACE_SCHEMA.$defs!.packs!.properties!.packs!.items!;
    const added = ["description", "audience", "tags", "madeFor", "firstSteps", "topics", "featured"];
    const properties = Object.fromEntries(Object.entries(now.properties!).filter(([name]) => !added.includes(name)));
    expect(checkSchema({ ...now, properties }, FOUND)).toEqual([]);
  });
  it.each([
    ["too many tags", { tags: ["aa", "bb", "cc", "dd", "ee", "ff"] }, "tags"],
    ["a description that is too long", { description: "x".repeat(PACK_LIMITS.summary + 1) }, "description"],
    ["a description with a web address", { description: "See https://example.com" }, "description"],
    ["an empty description", { description: "" }, "description"],
    ["a tag twice", { tags: ["Sales", "sales"] }, "tags[1]"],
    ["a fourth rank", { featured: { rank: 4, line: "x" } }, "featured.rank"],
    ["a featured line that is too long", { featured: { rank: 1, line: "x".repeat(141) } }, "featured.line"],
    ["a featured line with a web address", { featured: { rank: 1, line: "See https://example.com" } }, "featured.line"],
    ["a featured Pack without a line", { featured: { rank: 1 } }, "featured"],
  ])("a service may not send %s", (_name, change, path) => {
    const r = listings({ ...LISTING, ...change });
    expect(!r.ok && r.problems.some((p) => p.path.startsWith(`packs[0].${path}`))).toBe(true);
  });
  it("a service may not give a rank to two Packs", () => {
    expect(listings(FOUND, { ...FOUND, id: "someone/other" }).ok).toBe(false);
  });
  it("a reader keeps what it knows and drops the rest, never the listing", () => {
    expect(listedExtras(FOUND)).toEqual({ description: FOUND.description, audience: FOUND.audience, tags: FOUND.tags, firstSteps: true, topics: ["money"], featured: FOUND.featured });
    expect(listedExtras({
      audience: { industries: ["saas", "added-later", 3], functions: "sales", laterPart: ["x"] }, tags: ["<b>", "ok tag"], firstSteps: "yes",
      topics: [1, "x".repeat(41), "money", "money"], featured: { rank: 1, line: "Read https://example.com" },
    })).toEqual({ audience: { industries: ["saas"] }, tags: ["ok tag"], topics: ["money"] });
    for (const description of ["", "<b>x</b>", "x".repeat(PACK_LIMITS.summary + 1), 7, null]) expect(listedExtras({ description })).toEqual({});
    for (const odd of [null, 3, "x", [], { audience: null, tags: {}, topics: "money", featured: [] }]) expect(listedExtras(odd)).toEqual({});
  });
  it("a search is a request of its own, with nothing but its parameters", () => {
    const asks = (value: unknown) => checkMarketplaceAnswer("searchRequest", JSON.stringify(value)).ok;
    expect(asks({})).toBe(true);
    expect(asks({ q: "sales", ziffr: UNSTATED_ZIFFR, function: "sales", industry: "saas", size: "11-50", customer: "b2b", tag: "B2B", firstSteps: "true" })).toBe(true);
    expect(asks({ workspace: "x" })).toBe(false);
    expect(asks({ tag: "<x>" })).toBe(false);
    expect(asks({ firstSteps: "false" })).toBe(false);
  });
  it("builds the address of a search with every value encoded, and only what is given", () => {
    expect(marketplaceSearchPath({})).toBe("v1/packs?q=");
    expect(marketplaceSearchPath({ q: "a&tag=x #", ziffr: "0.22.0", tag: "B2B SaaS", industry: "", firstSteps: false }))
      .toBe("v1/packs?q=a%26tag%3Dx%20%23&ziffr=0.22.0&tag=B2B%20SaaS");
    expect(marketplaceSearchPath({ q: "half \ud800", size: "11-50", customer: "b2b", function: "sales", firstSteps: true }))
      .toBe("v1/packs?q=half%20%EF%BF%BD&function=sales&size=11-50&customer=b2b&firstSteps=true");
  });
});

describe("the status of a hand-over", () => {
  const FIRST = JSON.stringify({ ...PACK, id: "unpublished/shop" }, null, 2);
  const answer = (about: Record<string, unknown>, state = "waiting-for-signer") => JSON.stringify({ state, id: "someone/shop", version: "1.0.0", sha256: packSha256(FILE), ...about });
  it("is taken for the file that was handed over", () => {
    expect(checkHandOverStatus(answer({}), FILE)).toMatchObject({ ok: true, file: FILE });
    expect(checkHandOverStatus(JSON.stringify({ state: "expired" }), FILE)).toMatchObject({ ok: true, file: FILE });
  });
  it("takes a handle put in the place of the one not chosen yet, and answers with the file as it is now", () => {
    expect(checkHandOverStatus(answer({ id: "unpublished/shop", sha256: packSha256(FIRST) }, "waiting-for-person"), FIRST)).toMatchObject({ ok: true, file: FIRST });
    const named = packWithHandle(FIRST, "someone")!;
    expect(checkHandOverStatus(answer({ sha256: packSha256(named) }), FIRST)).toMatchObject({ ok: true, file: named });
  });
  it.each([
    ["another Pack", FILE, { id: "someone/other" }, "id"],
    ["another handle", FILE, { id: "thief/shop" }, "id"],
    ["another name under a new handle", FIRST, { id: "someone/other" }, "id"],
    ["another version", FILE, { version: "1.0.1" }, "version"],
    ["another file", FILE, { sha256: "0".repeat(64) }, "sha256"],
    ["the old fingerprint under a new handle", FIRST, { sha256: packSha256(FIRST) }, "sha256"],
  ])("is refused about %s", (_name, file, about, path) => {
    const res = checkHandOverStatus(answer(about), file);
    expect(res.ok ? "" : res.problems[0].path).toBe(path);
  });
  it("carries the problems of a file cut to the contract's lengths", () => {
    const many = Array.from({ length: 60 }, () => ({ path: "p".repeat(500), line: null, message: `\u0000${"\u{1F600}".repeat(500)}` }));
    const findings = statusFindings(many);
    expect(findings).toHaveLength(MARKETPLACE_CONTRACT.findings);
    expect(findings[0]).not.toHaveProperty("line");
    expect(checkHandOverStatus(answer({ findings }, "refused"), FILE).ok).toBe(true);
    // The longest answer the contract allows fits its limit, with every character escaped.
    const longest = statusFindings(Array.from({ length: 50 }, () => ({ path: "\\".repeat(200), line: Number.MAX_SAFE_INTEGER, message: "\\".repeat(300) })));
    expect(checkHandOverStatus(answer({ findings: longest }, "refused"), FILE).ok).toBe(true);
  });
});

describe("the signed statement", () => {
  const verify = (answer: { statement: string; signature: string }, keys = KEYS, revoked: { key: string; by: string }[] = [], file = FILE, asked = ASKED) => {
    const res = verifyPackStatement({ file, ...answer }, asked, keys, revoked);
    return res.ok ? "holds" : res.refusal;
  };
  it("holds for the file, id and version it names, signed by a trusted key", () => {
    expect(verify(signed())).toBe("holds");
  });
  it("fails for another file, id or version", () => {
    expect(verify(signed(), KEYS, [], `${FILE} `)).toBe("other-file");
    expect(verify(signed(), KEYS, [], FILE, { ...ASKED, id: "someone/other" })).toBe("other-file");
    expect(verify(signed(), KEYS, [], FILE, { ...ASKED, version: "1.0.1" })).toBe("other-file");
  });
  it("refuses a file that is not whole text before hashing it: it would share its hash with another file", () => {
    expect(packSha256(`${FILE}\uD800`)).toBe(packSha256(`${FILE}\uFFFD`));
    for (const half of ["\uD800", "\uDFFF"]) expect(verify(signed({ sha256: packSha256(`${FILE}\uFFFD`) }), KEYS, [], `${FILE}${half}`)).toBe("file");
    // A whole pair is one character, and counts as any other.
    expect(verify(signed({ sha256: packSha256(`${FILE}\u{1F600}`) }), KEYS, [], `${FILE}\u{1F600}`)).toBe("holds");
  });
  it("fails with no trusted key, and reads a statement only after its signature held", () => {
    expect(verify(signed(), { signing: [], reserve: [] })).toBe("signature");
    expect(verify({ statement: "not json", signature: SIGNING.sign("other") })).toBe("signature");
    expect(verify({ statement: "not json", signature: SIGNING.sign("not json") })).toBe("statement");
    expect(verify({ statement: signed().statement, signature: "x" })).toBe("signature");
  });
  it("takes the reserve key only once it revoked a signing key", () => {
    expect(verify(signed({}, RESERVE))).toBe("reserve");
    const done = [checkRevocation(revocation(), KEYS)!];
    expect(done).toEqual([{ key: SIGNING.id, by: RESERVE.id, signed: "2026-11-26T09:00:00Z" }]);
    expect(verify(signed({}, RESERVE), KEYS, done)).toBe("holds");
    expect(verify(signed(), KEYS, done)).toBe("revoked");
  });
});

describe("a revocation", () => {
  it("counts only from a reserve key, about a key that is not one", () => {
    expect(checkRevocation(revocation(SIGNING.id, SIGNING), KEYS)).toBeNull();
    expect(checkRevocation(revocation(SIGNING.id, STRANGER), KEYS)).toBeNull();
    expect(checkRevocation(revocation(RESERVE.id, RESERVE), KEYS)).toBeNull();
    expect(checkRevocation(revocation(SIGNING.id, RESERVE, { format: "ziffr.key-revocation/2" }), KEYS)).toBeNull();
    expect(checkRevocation({ ...revocation(), statement: revocation(STRANGER.id).statement }, KEYS)).toBeNull();
    // A statement about a Pack is never read as a revocation, whoever signed it.
    expect(checkRevocation(signed({}, RESERVE), KEYS)).toBeNull();
  });
});

describe("a withdrawal statement", () => {
  const done = () => [checkRevocation(revocation(), KEYS)!];
  it("holds only for a key that may sign, and for the exact text signed", () => {
    expect(checkWithdrawal(withdrawal(), KEYS, [])).toMatchObject({ id: "other/club", state: "withdrawn", sequence: 7, reason: "It copied another Pack." });
    expect(checkWithdrawal(restored(), KEYS, [])).toMatchObject({ state: "restored", sequence: 7 });
    expect(checkWithdrawal({ ...withdrawal(), statement: restored().statement }, KEYS, [])).toBeNull();
    expect(checkWithdrawal(withdrawal({ key: RESERVE.id }), KEYS, [])).toBeNull();
    expect(checkWithdrawal(withdrawal(), { signing: [], reserve: [] }, [])).toBeNull();
    expect(checkWithdrawal(withdrawal({}, RESERVE), KEYS, [])).toBeNull();
    expect(checkWithdrawal(withdrawal({}, RESERVE), KEYS, done())).not.toBeNull();
    expect(checkWithdrawal(withdrawal(), KEYS, done())).toBeNull();
    for (const nonsense of [null, {}, { statement: 1, signature: "x" }]) expect(checkWithdrawal(nonsense as never, KEYS, [])).toBeNull();
  });
  it("is never read as a statement about a file or as a revocation, nor either of those as it", () => {
    expect(verifyPackStatement({ file: FILE, ...withdrawal({}, SIGNING) }, ASKED, KEYS, [])).toEqual({ ok: false, refusal: "statement" });
    expect(checkRevocation(withdrawal({}, RESERVE), KEYS)).toBeNull();
    expect(checkWithdrawal(signed(), KEYS, [])).toBeNull();
    expect(checkWithdrawal(revocation(), KEYS, done())).toBeNull();
  });
});

describe("the addresses", () => {
  it("are built from checked parts only", () => {
    expect(marketplaceVersionPath("a/b", "1.0.0")).toBe("v1/packs/a/b/versions/1.0.0");
    expect(marketplacePackPath("a/b")).toBe("packs/a/b");
    expect(marketplaceReportPath("a/b", "1.0.0")).toBe("packs/a/b/report?version=1.0.0");
    for (const [id, version] of [["a/b/../c", "1.0.0"], ["//evil.example/x", "1.0.0"], ["a/b?x=1", "1.0.0"], ["a/b", "1.0.0&to=x"], ["a/b", "latest"]]) {
      expect(marketplaceVersionPath(id, version)).toBeNull();
      expect(marketplaceReportPath(id, version)).toBeNull();
    }
    expect(marketplacePackPath("a")).toBeNull();
  });
});

describe("ziffr-pack check-answer", () => {
  const answer = JSON.stringify({ file: FILE, ...signed() });
  it("checks the status question and its answer", () => {
    expect(run(["check-answer", "status-request", "s.json"], () => JSON.stringify({ statusKey: KEY })).code).toBe(0);
    expect(run(["check-answer", "status", "s.json"], () => JSON.stringify(status("published"))).code).toBe(0);
    expect(run(["check-answer", "status", "s.json"], () => JSON.stringify(status("approved"))).code).toBe(1);
  });
  it("checks one answer, with the keys given", () => {
    expect(run(["check-answer", "version", "v.json", "--key", SIGNING.raw], () => answer)).toEqual({ out: ["v.json: a valid version answer."], code: 0 });
    expect(run(["check-answer", "version", "v.json", "--key", STRANGER.raw], () => answer).code).toBe(1);
    expect(run(["check-answer", "packs", "v.json"], () => answer).out[0]).toContain("needs the field “packs”");
    expect(run(["check-answer", "constructor", "v.json"], () => answer).code).toBe(2);
    expect(run(["check-answer", "version", "v.json"], () => { throw new Error("ENOENT"); }).code).toBe(2);
  });
});

describe("the published schema", () => {
  it("docs/reference/marketplace.schema.json is the one the checks run", () => {
    const path = fileURLToPath(new URL("../../../docs/reference/marketplace.schema.json", import.meta.url));
    const generated = `${JSON.stringify(MARKETPLACE_SCHEMA, null, 2)}\n`;
    if (process.env.UPDATE_REFERENCE) writeFileSync(path, generated);
    expect(readFileSync(path, "utf8")).toBe(generated);
  });
});
