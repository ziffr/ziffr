// Publishing a Pack (spec 0073): what a page sends as a Hand-over and a service reads, which `message` event a page
// takes a Status Key from, and the one change a Marketplace makes to a file.
import { describe, expect, it } from "vitest";
import {
  HAND_OVER_FORMAT, HAND_OVER_LIMITS, handOverFields, isHandOverOrigin, newToken, packNaming, packWithHandle, readHandOver, readStatusKeyMessage, statusKeyMessage,
} from "./marketplace-publish.js";

const ORIGIN = "https://ziffr.acme.example";
const NONCE = newToken();
const KEY = newToken();
const FILE = '{\n  "id": "unpublished/shop",\n  "version": "1.0.0",\n  "name": "Büro \u{1F600}"\r\n}\n';
const fields = (file = FILE, origin = ORIGIN) => {
  const made = handOverFields(file, origin, NONCE);
  if (!made.ok) throw new Error(made.problems[0].message);
  return made.value;
};
const body = (change: Record<string, string> = {}) => new URLSearchParams({ ...fields(), ...change }).toString();
const base64url = (bytes: number[] | string) => Buffer.from(bytes as string).toString("base64url");

describe("a nonce and a Status Key", () => {
  it("are 43 characters of base64url, new each time", () => {
    expect(NONCE).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(KEY).not.toBe(NONCE);
  });
});

describe("the origin a hand-over names", () => {
  it.each(["https://acme.example", "https://acme.example:8443", "https://[2001:db8::1]", "http://localhost:3000", "http://127.0.0.1:3000", "http://[::1]:3000"])("takes %s", (origin) => {
    expect(isHandOverOrigin(origin)).toBe(true);
  });
  it.each([
    "http://acme.example", "http://192.168.1.5:3000", "http://localhost.evil.example", "https://acme.example/", "https://acme.example:443", "https://ACME.example",
    "https://user@acme.example", "https://acme.example?x=1", "https://acme.example:99999", "null", "", "*", "file://", "javascript:alert(1)", `https://${"a".repeat(400)}.example`,
  ])("refuses %s", (origin) => {
    expect(isHandOverOrigin(origin)).toBe(false);
  });
});

describe("a hand-over", () => {
  it("arrives byte for byte, with line breaks, a byte order mark and characters beyond ASCII", () => {
    for (const file of [FILE, `﻿${FILE}`, "a\r\nb\rc\nd"]) {
      expect(readHandOver(new URLSearchParams(fields(file)).toString(), ORIGIN)).toEqual({ ok: true, value: { file, origin: ORIGIN, nonce: NONCE } });
    }
  });
  it("fits the largest file from the longest origin", () => {
    const origin = `https://${"a".repeat(HAND_OVER_LIMITS.origin - "https://:65535".length)}:65535`;
    const file = "x".repeat(HAND_OVER_LIMITS.fileBytes);
    const sent = new URLSearchParams(fields(file, origin)).toString();
    expect(sent.length).toBeLessThanOrEqual(HAND_OVER_LIMITS.bodyBytes);
    expect(readHandOver(sent, origin).ok).toBe(true);
  });
  it("is not made of a file too big, empty or not whole text, from an origin or with a nonce it may not name", () => {
    for (const file of ["", "x".repeat(HAND_OVER_LIMITS.fileBytes + 1), "ü".repeat(HAND_OVER_LIMITS.fileBytes / 2 + 1), "\uD800"]) expect(handOverFields(file, ORIGIN, NONCE).ok).toBe(false);
    expect(handOverFields(FILE, "http://acme.example", NONCE).ok).toBe(false);
    expect(handOverFields(FILE, ORIGIN, "short").ok).toBe(false);
  });
  it.each([
    ["no Origin header", body(), null, "origin"],
    ["the Origin a sandboxed page has", body(), "null", "origin"],
    ["another site's Origin", body(), "https://evil.example", "origin"],
    ["an origin over plain http", body({ origin: "http://acme.example" }), "http://acme.example", "origin"],
    ["an origin with a path", body({ origin: `${ORIGIN}/` }), `${ORIGIN}/`, "origin"],
    ["a field twice", `${body()}&nonce=${NONCE}`, ORIGIN, ""],
    ["a field twice in place of another", `format=${HAND_OVER_FORMAT}&pack=eA&nonce=${NONCE}&nonce=${NONCE}`, ORIGIN, ""],
    ["a field of its own", `${body()}&cookie=1`, ORIGIN, ""],
    ["very many fields", "a&".repeat(10_000), ORIGIN, ""],
    ["a field missing", `format=${HAND_OVER_FORMAT}&pack=eA&origin=${encodeURIComponent(ORIGIN)}`, ORIGIN, ""],
    ["another format", body({ format: "ziffr.pack-hand-over/2" }), ORIGIN, "format"],
    ["base64 with padding", body({ pack: "eA==" }), ORIGIN, "pack"],
    ["a second spelling of the same bytes", body({ pack: "eB" }), ORIGIN, "pack"],
    ["a length base64 cannot have", body({ pack: "e" }), ORIGIN, "pack"],
    ["bytes that are not UTF-8", body({ pack: base64url([0xff, 0xfe]) }), ORIGIN, "pack"],
    ["half a character in UTF-8", body({ pack: base64url([0xed, 0xa0, 0x80]) }), ORIGIN, "pack"],
    ["a file one byte too big", body({ pack: base64url("x".repeat(HAND_OVER_LIMITS.fileBytes + 1)) }), ORIGIN, "pack"],
    ["a body too big", `pack=${"A".repeat(HAND_OVER_LIMITS.bodyBytes)}`, ORIGIN, ""],
  ])("is refused with %s", (_name, sent, header, path) => {
    const res = readHandOver(sent, header);
    expect(res.ok).toBe(false);
    if (!res.ok && path) expect(res.problems[0].path).toBe(path);
  });
  it("counts the body in bytes, not characters", () => {
    const sent = `pack=${"\u00fc".repeat(HAND_OVER_LIMITS.bodyBytes / 2)}`;
    expect(sent.length).toBeLessThanOrEqual(HAND_OVER_LIMITS.bodyBytes);
    expect(readHandOver(sent, ORIGIN)).toMatchObject({ ok: false, problems: [{ path: "", message: expect.stringContaining("bytes") }] });
  });
});

describe("the Status Key message", () => {
  const popup = {};
  const waiting = { marketplace: "https://marketplace.example/", window: popup, nonce: NONCE };
  const event = (change: Partial<{ origin: string; source: unknown; data: unknown }> = {}) => ({ origin: "https://marketplace.example", source: popup, data: statusKeyMessage(NONCE, KEY), ...change });
  it("gives the key to the page that is waiting for it, whatever path the Marketplace's address has", () => {
    expect(readStatusKeyMessage(event(), waiting)).toBe(KEY);
    expect(readStatusKeyMessage(event(), { ...waiting, marketplace: "https://marketplace.example/deep/" })).toBe(KEY);
  });
  it.each([
    ["from another window", event({ source: {} })],
    ["from no window", event({ source: null })],
    ["from another origin", event({ origin: "https://evil.example" })],
    ["from a look-alike origin", event({ origin: "https://marketplace.example.evil.example" })],
    ["over plain http", event({ origin: "http://marketplace.example" })],
    ["as an object", event({ data: JSON.parse(statusKeyMessage(NONCE, KEY)) })],
    ["for another hand-over", event({ data: statusKeyMessage(newToken(), KEY) })],
    ["with a short key", event({ data: statusKeyMessage(NONCE, "short") })],
    ["with a field of its own", event({ data: statusKeyMessage(NONCE, KEY).replace("{", '{"url":"x",') })],
    ["with a key twice", event({ data: statusKeyMessage(NONCE, KEY).replace("{", `{"statusKey":"${KEY}",`) })],
    ["too long", event({ data: `${statusKeyMessage(NONCE, KEY)}${" ".repeat(HAND_OVER_LIMITS.messageBytes)}` })],
    ["that is not JSON", event({ data: "ready" })],
  ])("is not taken %s", (_name, e) => {
    expect(readStatusKeyMessage(e, waiting)).toBeNull();
  });
  it("is not taken when no window was opened, or the Marketplace's address has no origin of its own", () => {
    expect(readStatusKeyMessage(event({ source: null }), { ...waiting, window: null })).toBeNull();
    expect(readStatusKeyMessage(event({ origin: "null" }), { ...waiting, marketplace: "data:text/html,x" })).toBeNull();
    expect(readStatusKeyMessage(event(), { ...waiting, marketplace: "not an address" })).toBeNull();
  });
});

describe("the handle a Marketplace puts in", () => {
  it("changes the id and no other byte", () => {
    const changed = packWithHandle(FILE, "someone")!;
    expect(changed).toBe(FILE.replace("unpublished/shop", "someone/shop"));
    expect(packNaming(changed)).toEqual({ id: "someone/shop", version: "1.0.0" });
  });
  it.each([
    ["a handle that is none", FILE, "Some One"],
    ["a handle with a path", FILE, "a/b"],
    ["the handle that stands for none", FILE, "unpublished"],
    ["a file whose handle is chosen", FILE.replace("unpublished", "other"), "someone"],
    ["an id written twice", FILE.replace('"name": "', '"summary": "unpublished/shop", "name": "'), "someone"],
    ["an id written with an escape", FILE.replace("unpublished/shop", "unpublished\\/shop"), "someone"],
    ["a text that is no JSON", "unpublished/shop", "someone"],
  ])("is refused: %s", (_name, file, handle) => {
    expect(packWithHandle(file, handle)).toBeNull();
  });
});
