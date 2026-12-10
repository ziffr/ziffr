// Tests of the Showcase bundle (GLOSSARY: Showcase File): a good folder round-trips to one digest in both shapes, and hostile bodies are refused.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "fflate";
import { BUNDLE_LIMITS, digestOf, packBundle, readBundle, type BundleRead } from "./bundle.js";
import { readZip } from "./bundle-zip.js";

const enc = new TextEncoder();
const GOOD = enc.encode('{"format":"ziffr.showcase/1"}');

type Spec = { name: string; data?: Uint8Array; method?: number; flags?: number; madeBy?: number; ext?: number; usize?: number; csize?: number; crc?: number; localName?: string; comment?: Uint8Array; offsetShift?: number };

function crc(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; }
  return (c ^ 0xffffffff) >>> 0;
}
const latin1 = (s: string) => Uint8Array.from([...s].map((ch) => ch.charCodeAt(0) & 0xff));

/** Builds a zip by hand so each hostile field can be set to a lie. */
function zip(specs: Spec[], tail: { comment?: Uint8Array; zip64?: boolean } = {}): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const s of specs) {
    const data = s.data ?? new Uint8Array();
    const method = s.method ?? 8;
    const packed = method === 8 ? deflateSync(data) : data;
    const name = latin1(s.name);
    const localName = latin1(s.localName ?? s.name);
    const local = new Uint8Array(30 + localName.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(8, method, true); lv.setUint16(26, localName.length, true);
    local.set(localName, 30);
    const head = new Uint8Array(46 + name.length);
    const cv = new DataView(head.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, s.madeBy ?? 20, true); cv.setUint16(8, s.flags ?? 0, true); cv.setUint16(10, method, true);
    cv.setUint32(16, s.crc ?? crc(data), true); cv.setUint32(20, s.csize ?? packed.length, true); cv.setUint32(24, s.usize ?? data.length, true);
    cv.setUint16(28, name.length, true); cv.setUint32(38, s.ext ?? 0, true); cv.setUint32(42, offset + (s.offsetShift ?? 0), true);
    head.set(name, 46);
    parts.push(local, packed);
    central.push(head);
    offset += local.length + packed.length;
  }
  const cd = central.reduce((n, c) => n + c.length, 0);
  const comment = tail.comment ?? new Uint8Array();
  const end = new Uint8Array(22 + comment.length);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, tail.zip64 ? 0xffff : specs.length, true); ev.setUint16(10, tail.zip64 ? 0xffff : specs.length, true);
  ev.setUint32(12, cd, true); ev.setUint32(16, offset, true); ev.setUint16(20, comment.length, true); end.set(comment, 22);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}

const good = (extra: Spec[] = []) => zip([{ name: "showcase.json", data: GOOD }, ...extra]);
const codes = (r: BundleRead) => (r.ok ? [] : r.errors.map((e) => e.code));
const read = (b: Uint8Array) => readBundle(b, "application/zip");
const json = (files: Record<string, unknown>) => enc.encode(JSON.stringify({ files }));
const readJson = (files: Record<string, unknown>) => readBundle(json(files), "application/json");

describe("a good folder", () => {
  const dir = fileURLToPath(new URL("../../../docs/guides/examples/showcases/fund", import.meta.url));
  const files = new Map<string, Uint8Array>();
  for (const f of readdirSync(dir)) if (f.endsWith(".json") || f.endsWith(".md")) files.set(f, readFileSync(join(dir, f)));
  for (const f of readdirSync(join(dir, "logo"))) files.set(`logo/${f}`, readFileSync(join(dir, "logo", f)));

  it("reads from a zip and from JSON to the same files and the same digest", async () => {
    const z = readBundle(packBundle(files, "zip"), "application/zip");
    const j = readBundle(packBundle(files, "json"), "application/json");
    if (!z.ok || !j.ok) throw new Error("expected both to read");
    expect([...z.files.keys()]).toEqual([...files.keys()].sort());
    const a = await digestOf(z.files);
    expect(a).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(await digestOf(j.files)).toBe(a);
    expect(await digestOf(files)).toBe(a);
  });
  it("packs the same files to the same bytes, and the digest changes with one byte or one name", async () => {
    expect(packBundle(files, "zip")).toEqual(packBundle(new Map([...files].reverse()), "zip"));
    const d = await digestOf(files);
    const other = new Map(files);
    other.set("brief.md", enc.encode("changed"));
    expect(await digestOf(other)).not.toBe(d);
    expect(await digestOf(new Map([["a", enc.encode("bc")]]))).not.toBe(await digestOf(new Map([["ab", enc.encode("c")]])));
  });
  it("sniffs the shape when no content type is given, and ignores content type parameters", () => {
    expect(readBundle(packBundle(files, "zip")).ok).toBe(true);
    expect(readBundle(packBundle(files, "json")).ok).toBe(true);
    expect(readBundle(packBundle(files, "json"), "Application/JSON; charset=utf-8").ok).toBe(true);
  });
  it("reports files the format does not name instead of keeping them", () => {
    const r = read(good([{ name: "README.md" }, { name: ".DS_Store" }, { name: "brief-interview.md" }, { name: "__MACOSX/._x" }, { name: "docs/" }]));
    expect(r.ok && r.ignored).toEqual([".DS_Store", "README.md", "__MACOSX/._x", "brief-interview.md"]);
    expect(r.ok && [...r.files.keys()]).toEqual(["showcase.json"]);
  });
});

describe("paths", () => {
  const bad: [string, string][] = [
    ["../evil.json", "path_traversal"], ["logo/../../x", "path_traversal"], ["a/../b", "path_traversal"],
    ["/etc/passwd", "path_absolute"], ["C:/x.json", "path_drive"], ["c:x", "path_drive"], ["logo\\a.png", "path_backslash"], ["..\\x", "path_backslash"],
    ["a\u0000b.json", "path_control"], ["a\nb", "path_control"], ["a\u007fb", "path_control"], ["caf\u00e9.json", "path_ascii"], ["a//b", "path_segment"], ["./showcase.json", "path_segment"],
    ["a".repeat(101), "path_long"],
  ];
  it.each(bad)("a zip entry named %j is refused (%s)", (name, code) => {
    expect(codes(read(good([{ name }])))).toContain(code);
  });
  it.each(bad.filter(([n]) => n.length > 0))("a JSON key named %j is refused (%s)", (name, code) => {
    expect(codes(readJson({ "showcase.json": "{}", [name]: "x" }))).toContain(code);
  });
  it("refuses an empty name and a folder entry that climbs out", () => {
    expect(codes(readJson({ "showcase.json": "{}", "": "x" }))).toContain("path_empty");
    expect(codes(read(good([{ name: "../up/" }])))).toContain("path_traversal");
  });
  it("refuses a name made of non-ASCII bytes whatever its flags say", () => {
    expect(codes(read(good([{ name: "\u00c3\u00a9.md", flags: 0x800 }])))).toContain("path_ascii");
  });
  it("shows a hostile name in a sentence only as plain characters", () => {
    const r = read(good([{ name: "evil\u0001\u00ff" }]));
    expect(!r.ok && r.errors[0].message).not.toMatch(/[\u0000-\u001f\u007f-\u2000]/);
    expect(!r.ok && r.errors[0].path).not.toMatch(/[\u0000-\u001f\u007f-\u2000]/);
  });
  it("refuses duplicates, and names that differ only in case", () => {
    expect(codes(read(zip([{ name: "showcase.json", data: GOOD }, { name: "showcase.json", data: GOOD }])))).toContain("duplicate");
    expect(codes(read(zip([{ name: "showcase.json", data: GOOD }, { name: "Showcase.json", data: GOOD }])))).toContain("case_collision");
    expect(codes(read(good([{ name: "logo/a.png" }, { name: "logo/A.png" }])))).toContain("case_collision");
    expect(codes(readJson({ "showcase.json": "{}", "BRIEF.md": "x", "brief.md": "y" }))).toContain("case_collision");
  });
  it("refuses names the format almost names", () => {
    expect(codes(readJson({ "showcase.json": "{}", "Showcase.JSON": "{}" }))).toContain("case_collision");
    expect(codes(readJson({ "Showcase.json": "{}" }))).toContain("name");
    expect(codes(read(good([{ name: "logo/Fund.PNG" }])))).toContain("name");
    expect(codes(read(good([{ name: "logo/sub/a.png" }])))).toContain("name");
    expect(codes(read(good([{ name: "logo/.png" }])))).toContain("name");
    expect(codes(read(good([{ name: `logo/${"a".repeat(70)}.png` }])))).toContain("name");
  });
  it("asks for the contents of the folder when the zip holds the folder itself", () => {
    const r = read(zip([{ name: "fund/showcase.json", data: GOOD }]));
    expect(codes(r)).toEqual(["no_showcase_json"]);
    expect(!r.ok && r.errors[0].fix).toContain("not the folder itself");
    expect(codes(read(zip([])))).toEqual(["no_showcase_json"]);
  });
});

describe("a zip's structure", () => {
  it("refuses links and other special files", () => {
    expect(codes(read(good([{ name: "logo/a.png", madeBy: 0x031e, ext: 0xa1ff << 16 }])))).toContain("symlink");
    expect(codes(read(good([{ name: "x.txt", madeBy: 0x031e, ext: 0x1000 << 16 }])))).toContain("special_file");
    expect(codes(read(good([{ name: "d/", madeBy: 0x031e, ext: 0xa000 << 16 }])))).toContain("symlink");
    expect(read(good([{ name: "readme.md", madeBy: 0x031e, ext: 0x81a4 << 16 }])).ok).toBe(true);
  });
  it("refuses encrypted entries, other methods and zip64", () => {
    expect(codes(read(good([{ name: "a.md", flags: 1 }])))).toContain("encrypted");
    expect(codes(read(good([{ name: "a.md", method: 9 }])))).toContain("method");
    expect(codes(read(zip([{ name: "showcase.json", data: GOOD }], { zip64: true })))).toContain("zip64");
    expect(codes(read(good([{ name: "a.md", usize: 0xffffffff }])))).toContain("zip64");
  });
  it("refuses a body that is not a zip, a cut zip and a fake end record in a comment", () => {
    expect(codes(read(enc.encode("not a zip at all")))).toContain("not_zip");
    expect(codes(read(good().subarray(0, 40)))).toContain("not_zip");
    const fake = good().subarray(-22);
    expect(codes(read(zip([{ name: "showcase.json", data: GOOD }], { comment: fake })))).not.toContain("bomb");
    expect(read(zip([{ name: "showcase.json", data: GOOD }], { comment: fake })).ok).toBe(true);
  });
  it("refuses a local header that names another file, overlapping entries and a directory that points elsewhere", () => {
    expect(codes(read(good([{ name: "a.md", localName: "b.md" }])))).toContain("corrupt");
    expect(codes(read(zip([{ name: "showcase.json", data: GOOD }, { name: "a.md", data: GOOD, offsetShift: -5 }])))).toEqual(expect.arrayContaining(["corrupt"]));
    const two = zip([{ name: "a.md", data: GOOD }, { name: "a.md", data: GOOD }]);
    const v = new DataView(two.buffer);
    const cdAt = v.getUint32(two.length - 6, true);
    const second = cdAt + 46 + "a.md".length;
    v.setUint32(second + 42, 0, true);
    expect(codes(read(two))).toContain("overlap");
  });
  it("refuses a wrong checksum and a size that is not the size", () => {
    expect(codes(read(good([{ name: "a.md", data: GOOD, crc: 1 }])))).toContain("corrupt");
    expect(codes(read(good([{ name: "a.md", data: GOOD, usize: 3 }])))).toContain("bomb");
    expect(codes(read(good([{ name: "a.md", data: GOOD, usize: 5000 }])))).toContain("corrupt");
    expect(codes(read(good([{ name: "a.md", data: GOOD, method: 0, csize: 3 }])))).toContain("corrupt");
  });
  it("refuses a directory entry that holds content", () => {
    expect(codes(read(good([{ name: "d/", usize: 10 }])))).toContain("corrupt");
  });
});

describe("sizes, counts and bombs", () => {
  it("refuses too many entries in a zip and too many keys in JSON", () => {
    const many = Array.from({ length: BUNDLE_LIMITS.files + 1 }, (_, i) => ({ name: `f${i}.md` }));
    expect(codes(read(zip([{ name: "showcase.json", data: GOOD }, ...many.slice(1)])))).toContain("too_many_files");
    const obj: Record<string, string> = { "showcase.json": "{}" };
    for (let i = 0; i < BUNDLE_LIMITS.files; i++) obj[`f${i}.md`] = "x";
    expect(codes(readJson(obj))).toContain("too_many_files");
    delete obj["f0.md"];
    expect(readJson(obj).ok).toBe(true);
  });
  it("refuses a real zip bomb by its ratio, before inflating it", () => {
    const bomb = deflateSync(new Uint8Array(1_900_000));
    expect(bomb.length).toBeLessThan(5_000);
    expect(codes(read(zip([{ name: "showcase.json", data: GOOD }, { name: "a.md", data: new Uint8Array(1_900_000) }])))).toContain("ratio");
  });
  it("refuses a file over the file cap, packed or declared", () => {
    expect(codes(read(zip([{ name: "showcase.json", data: GOOD }, { name: "a.md", data: new Uint8Array(BUNDLE_LIMITS.fileBytes + 1) }])))).toContain("file_too_big");
    expect(codes(read(good([{ name: "a.md", usize: 0x7fffffff }])))).toContain("file_too_big");
  });
  it("stops inflating at the declared size when the header lies about a big file", () => {
    const lie = zip([{ name: "showcase.json", data: GOOD }, { name: "a.md", data: new Uint8Array(1_500_000), usize: 70_000, csize: undefined }]);
    expect(codes(read(lie))).toContain("bomb");
  });
  it("holds the total and the ratio floor to the caps it is given", () => {
    const caps = { entries: 10, fileBytes: 100, totalBytes: 150, ratio: 100, ratioFloor: 65_536 };
    const z = zip([{ name: "a.md", data: new Uint8Array(100).fill(7), method: 0 }, { name: "b.md", data: new Uint8Array(100).fill(7), method: 0 }]);
    const r = readZip(z, caps);
    expect(!r.ok && r.fault.code).toBe("too_big");
    expect(readZip(z, { ...caps, totalBytes: 200 }).ok).toBe(true);
    const small = zip([{ name: "a.md", data: new Uint8Array(500) }]);
    expect(!readZip(small, { ...caps, ratio: 2, ratioFloor: 100, fileBytes: 1000, totalBytes: 1000 }).ok).toBe(true);
  });
  it("refuses a body over the cap and one of a content type it does not know", () => {
    expect(codes(readBundle(new Uint8Array(BUNDLE_LIMITS.bodyBytes + 1), "application/zip"))).toEqual(["body_too_big"]);
    expect(codes(readBundle(good(), "text/plain"))).toEqual(["content_type"]);
    expect(codes(readBundle(good(), "application/json"))).toEqual(["json"]);
  });
});

describe("text and JSON", () => {
  it("refuses a showcase.json that is not UTF-8 or holds a NUL, in a zip", () => {
    expect(codes(read(zip([{ name: "showcase.json", data: Uint8Array.of(0x7b, 0xff, 0xfe, 0x7d) }])))).toContain("not_utf8");
    expect(codes(read(zip([{ name: "showcase.json", data: GOOD }, { name: "brief.md", data: Uint8Array.of(0x61, 0, 0x62) }])))).toContain("nul");
    expect(codes(read(zip([{ name: "showcase.json", data: GOOD }, { name: "brief.md", data: Uint8Array.of(0xc3, 0x28) }])))).toContain("not_utf8");
  });
  it("refuses a NUL, a lone surrogate and a non-string in JSON", () => {
    expect(codes(readJson({ "showcase.json": "{\u0000}" }))).toContain("nul");
    expect(codes(readBundle(enc.encode('{"files":{"showcase.json":"{\\ud800}"}}'), "application/json"))).toContain("not_utf8");
    expect(codes(readJson({ "showcase.json": 5 }))).toContain("json_value");
    expect(codes(readJson({ "showcase.json": { a: 1 } }))).toContain("json_value");
  });
  it("refuses a JSON body that is not UTF-8, not JSON or too deep, without throwing", () => {
    expect(codes(readBundle(Uint8Array.of(0x7b, 0xff, 0x7d), "application/json"))).toEqual(["json"]);
    expect(codes(readBundle(enc.encode("{nope"), "application/json"))).toEqual(["json"]);
    expect(codes(readBundle(enc.encode("[".repeat(1_000_000)), "application/json"))).toEqual(["json"]);
    expect(codes(readBundle(enc.encode(`{"files":${"[".repeat(900_000)}`), "application/json"))).toEqual(["json"]);
  });
  it("refuses a body of the wrong shape", () => {
    for (const body of ["[]", "null", "5", '"x"', '{"files":[]}', '{"files":"x"}', '{"files":{},"extra":1}', "{}"]) expect(codes(readBundle(enc.encode(body), "application/json"))).toEqual(["json_shape"]);
  });
  it("refuses oversize JSON text, and a text file over the cap", () => {
    expect(codes(readBundle(new Uint8Array(BUNDLE_LIMITS.bodyBytes + 1).fill(0x20), "application/json"))).toEqual(["body_too_big"]);
    expect(codes(readJson({ "showcase.json": "x".repeat(BUNDLE_LIMITS.fileBytes + 1) }))).toContain("file_too_big");
    expect(codes(readJson({ "showcase.json": "\u00e9".repeat(BUNDLE_LIMITS.fileBytes / 2 + 1) }))).toContain("file_too_big");
  });
  it("accepts a logo as strict base64 only", () => {
    const png = btoa("\u0089PNG");
    expect(readJson({ "showcase.json": "{}", "logo/a.png": png }).ok).toBe(true);
    for (const v of ["not base64!", "abc", "====", btoa("x").slice(0, 3), " " + png]) expect(codes(readJson({ "showcase.json": "{}", "logo/a.png": v }))).toContain("base64");
    expect(codes(readJson({ "showcase.json": "{}", "logo/a.png": "QUJD".repeat(BUNDLE_LIMITS.fileBytes / 3 + 10) }))).toContain("base64");
  });
  it("treats a __proto__ key as a plain file name and pollutes nothing", () => {
    const r = readBundle(enc.encode('{"files":{"showcase.json":"{}","__proto__":"x"}}'), "application/json");
    expect(r.ok && r.ignored).toEqual(["__proto__"]);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });
});

describe("packBundle", () => {
  it("throws on files the server would refuse", () => {
    expect(() => packBundle(new Map([["showcase.json", GOOD], ["../x", GOOD]]), "zip")).toThrow(/valid bundle/);
    expect(() => packBundle(new Map([["brief.md", GOOD]]), "json")).toThrow(/showcase\.json/);
    expect(() => packBundle({ "showcase.json": Uint8Array.of(0xff) }, "json")).toThrow();
  });
});
