// The reader of a Metric File (GLOSSARY: Metric File; spec 0115): pure, so no database.
import { describe, expect, it } from "vitest";
import { METRIC_FILE_LIMITS, readMetricFile, type MetricFileRowOk } from "./metrics-from-file";

const ok = (text: string | Uint8Array) => {
  const r = readMetricFile(text);
  if (!r.ok) throw new Error(`refused: ${r.message}`);
  return r;
};
const first = (text: string) => {
  const row = ok(text).rows[0];
  if (!row.ok) throw new Error(`problem: ${row.message}`);
  return row as MetricFileRowOk;
};

describe("readMetricFile: the file", () => {
  it("reads a comma file with CRLF line ends and quoted cells", () => {
    const r = ok('Name,Description\r\n"Deals, won","Said ""yes""\r\nand more"\r\nChurn,\r\n');
    expect(r.delimiter).toBe(",");
    expect(r.rows.map((x) => x.name)).toEqual(["Deals, won", "Churn"]);
    expect((r.rows[0] as MetricFileRowOk).input.description).toBe('Said "yes"\nand more');
    expect(r.rows.map((x) => x.row)).toEqual([2, 3]);
  });

  it("reads semicolons and tabs from the header row, and a decimal comma in them", () => {
    const semi = first("Name;Target from;Decimals\nMargin;1,5;2\n");
    expect(semi.input).toMatchObject({ name: "Margin", targetMin: 1.5, decimals: 2 });
    expect(ok("Name\tUnit\nDeals\tdeals\n").delimiter).toBe("\t");
    // In a comma file a comma is a separator, so "1,5" quoted is not a number.
    const bad = ok('Name,Target from\nMargin,"1,5"\n').rows[0];
    expect(bad).toMatchObject({ ok: false, column: "Target from" });
  });

  it("drops a leading byte order mark, from text and from bytes", () => {
    expect(first("﻿Name\nDeals\n").name).toBe("Deals");
    expect(ok(new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode("Name\nDeals\n")])).rows).toHaveLength(1);
  });

  it("refuses bytes that are not UTF-8, and text with the replacement character", () => {
    expect(readMetricFile(new Uint8Array([0x4e, 0x0a, 0xff, 0xfe]))).toMatchObject({ ok: false, reason: "not_utf8" });
    expect(readMetricFile("Name\nCaf�\n")).toMatchObject({ ok: false, reason: "not_utf8" });
    expect((readMetricFile(new Uint8Array([0xff])) as { message: string }).message).toContain("CSV UTF-8");
  });

  it("refuses an empty file, a header without rows, and anything that is not text", () => {
    expect(readMetricFile("")).toMatchObject({ ok: false, reason: "empty" });
    expect(readMetricFile("  \n \n")).toMatchObject({ ok: false, reason: "empty" });
    expect(readMetricFile("Name\n\n,\n")).toMatchObject({ ok: false, reason: "no_rows" });
    expect(readMetricFile(42 as unknown as string)).toMatchObject({ ok: false, reason: "not_text" });
    expect(readMetricFile(null as unknown as string)).toMatchObject({ ok: false, reason: "not_text" });
  });

  it("refuses a file over 256 KB, and one with more than 200 rows", () => {
    expect(readMetricFile(`Name\n${"x".repeat(METRIC_FILE_LIMITS.bytes)}`)).toMatchObject({ ok: false, reason: "too_large" });
    expect(readMetricFile(new Uint8Array(METRIC_FILE_LIMITS.bytes + 1))).toMatchObject({ ok: false, reason: "too_large" });
    const rows = (n: number) => `Name\n${Array.from({ length: n }, (_, i) => `M${i}`).join("\n")}\n`;
    expect(ok(rows(200)).rows).toHaveLength(200);
    expect(readMetricFile(rows(201))).toMatchObject({ ok: false, reason: "too_many_rows" });
  });

  it("refuses more than 20 columns", () => {
    const head = Array.from({ length: 21 }, (_, i) => (i ? `c${i}` : "Name")).join(",");
    expect(readMetricFile(`${head}\nA\n`)).toMatchObject({ ok: false, reason: "too_many_columns" });
  });
});

describe("readMetricFile: the header", () => {
  it("matches words in any order, case and spacing aside", () => {
    const row = first("  UNIT ,name, how  often \ndeals,Deals,Weekly\n");
    expect(row.input).toMatchObject({ name: "Deals", unit: "deals", period: "week" });
  });

  it("names an unknown column and ignores it", () => {
    const r = ok("Name,Colour\nDeals,red\n");
    expect(r.unknownColumns).toEqual(["Colour"]);
    expect(r.rows[0]).toMatchObject({ ok: true, name: "Deals" });
  });

  it("refuses a file with no Name column, or one column twice", () => {
    expect(readMetricFile("Unit\ndeals\n")).toMatchObject({ ok: false, reason: "no_name_column" });
    expect(readMetricFile("Name,name\nA,B\n")).toMatchObject({ ok: false, reason: "repeated_column", column: "Name" });
  });
});

describe("readMetricFile: the rows", () => {
  it("takes the form's defaults for a row with only a name", () => {
    const row = first("Name\nDeals won\n");
    expect(row.input).toEqual({ name: "Deals won" });
    expect(row.ownerEmail).toBeNull();
    expect(row.submitterEmails).toBeNull();
  });

  it("reads every column", () => {
    const row = first(
      "Name,Description,Owner email,How often,Number style,Unit,Unit position,Decimals,Which way is good,Target from,Target to,Periods add up as,If a period gets several values,Who submits,Ways to send values,Ask for a note,How progress is judged,How it is calculated,Other names\n" +
      'Revenue,Money in,Lena@Example.com,Quarterly,Currency,EUR,Before,2,Closer to target is better,10,20.5,Last value,Last (keep all),"a@x.io; B@x.io;a@x.io",Web form; Email;slack,Only when off target or unusual,By distance,From the books,Umsatz; Sales\n',
    );
    expect(row.input).toEqual({
      name: "Revenue", description: "Money in", period: "quarter", format: "currency", unit: "EUR", unitPosition: "before", decimals: 2,
      polarity: "target", targetMin: 10, targetMax: 20.5, aggregation: "last", submissionRule: "keep_both",
      sources: ["web_form", "mail", "slack"], askNote: "off_target_or_unusual", attainmentMethod: "distance", calculationNote: "From the books", otherNames: ["Umsatz", "Sales"],
    });
    expect(row.ownerEmail).toBe("lena@example.com");
    expect(row.submitterEmails).toEqual(["a@x.io", "b@x.io"]);
  });

  it("maps each submission rule word", () => {
    const rule = (w: string) => first(`Name,If a period gets several values\nA,${w}\n`).input.submissionRule;
    expect([rule("First"), rule("Last"), rule("Sum"), rule("Last (keep all)")]).toEqual(["reject", "overwrite", "add", "keep_both"]);
  });

  it("makes a problem of a missing Name, naming the column and the row", () => {
    const rows = ok("Name,Unit\nDeals,d\n,x\n").rows;
    expect(rows[1]).toMatchObject({ ok: false, row: 3, column: "Name", message: "A Metric needs a name." });
    expect(rows[0].ok).toBe(true);
  });

  it("makes a problem of each bad cell, in plain words, without hiding the other rows", () => {
    const bad = (head: string, cell: string) => {
      const r = ok(`Name,${head}\nA,${cell}\nB,\n`);
      expect(r.rows[1].ok).toBe(true);
      return r.rows[0];
    };
    for (const [head, cell] of [
      ["Target from", "abc"], ["Target to", "Infinity"], ["Target from", "0x10"], ["Target to", "NaN"], ["Decimals", "5"], ["Decimals", "-1"], ["Decimals", "1.5"],
      ["How often", "hourly"], ["Number style", "money"], ["Unit position", "above"], ["Which way is good", "bigger"], ["Periods add up as", "median"],
      ["If a period gets several values", "newest"], ["Ways to send values", "Web form; fax"], ["Ask for a note", "sometimes"], ["How progress is judged", "by feel"],
    ] as const) {
      const row = bad(head, cell);
      expect(row, `${head}=${cell}`).toMatchObject({ ok: false, column: head });
      expect((row as { message: string }).message).toContain(head);
    }
  });

  it("refuses text longer than the form takes, by the character", () => {
    const long = (head: string, n: number) => ok(`Name,${head}\nA,${"é".repeat(n)}\n`).rows[0];
    expect(long("Unit", 21)).toMatchObject({ ok: false, column: "Unit" });
    expect(long("Unit", 20).ok).toBe(true);
    expect(long("Description", 2001)).toMatchObject({ ok: false, column: "Description" });
    expect(long("How it is calculated", 2001)).toMatchObject({ ok: false, column: "How it is calculated" });
    expect(ok(`Name\n${"n".repeat(121)}\n`).rows[0]).toMatchObject({ ok: false, column: "Name" });
    expect(ok(`Name,Description\nA,${"x".repeat(METRIC_FILE_LIMITS.cell + 1)}\n`).rows[0]).toMatchObject({ ok: false, column: "Description" });
  });

  it("refuses other names the form refuses", () => {
    expect(ok(`Name,Other names\nA,${Array.from({ length: 11 }, (_, i) => `n${i}`).join(";")}\n`).rows[0]).toMatchObject({ ok: false, column: "Other names" });
  });

  it("notes an owner or submitter that is not an email address, and keeps the row", () => {
    const row = first('Name,Owner email,Who submits\nA,Lena,"ok@x.io;nobody"\n');
    expect(row.ownerEmail).toBeNull();
    expect(row.submitterEmails).toEqual(["ok@x.io"]);
    expect(row.notes).toHaveLength(2);
  });

  it("keeps a formula cell as text", () => {
    const row = first(`Name,Description\n"=cmd|' /C calc'!A0","=HYPERLINK(""http://x"",""y"")"\n`);
    expect(row.name).toBe("=cmd|' /C calc'!A0");
    expect(row.input.description).toBe('=HYPERLINK("http://x","y")');
    expect(first("Name\n-1 day churn\n").name).toBe("-1 day churn");
  });

  it("leaves repeated names to the operation, and reads both rows", () => {
    const r = ok("Name\nSales\nsales\n");
    expect(r.rows.map((x) => x.ok)).toEqual([true, true]);
  });

  it("skips blank lines but counts the rows as a spreadsheet does", () => {
    const r = ok("Name\nA\n\n,\nB\n");
    expect(r.rows.map((x) => x.row)).toEqual([2, 5]);
  });

  it("never throws on odd input", () => {
    for (const text of ['Name\n"unclosed', "\u0000\u0000", 'Name\n"""', ";;;\n;;;", "Name,Name\n", "Name\n" + "😀".repeat(500)]) expect(() => readMetricFile(text)).not.toThrow();
  });
});

describe("readMetricFile: hostile input (fix round 1)", () => {
  const timed = <T,>(f: () => T) => {
    const t = performance.now();
    const v = f();
    return { v, ms: performance.now() - t };
  };

  it("reads a file of quotes in linear time", () => {
    const a = timed(() => readMetricFile("Name\n" + "a" + '"'.repeat(262143 - 5)));
    expect(a.ms).toBeLessThan(1500);
    const b = timed(() => readMetricFile("Name\n" + " ".repeat(131072 - 5) + "a" + '"'.repeat(131071)));
    expect(b.ms).toBeLessThan(1500);
    // Correctness: the quotes after a letter are text, so the cell is too long and that row is refused, not lost.
    expect(a.v.ok && a.v.rows[0].ok).toBe(false);
  });

  it("is quick with long cells that would reach the email and number patterns", () => {
    const long = "a@" + ".".repeat(2090) + " ";
    const t = timed(() => readMetricFile(`Name,Owner email,Who submits,Target from\n${"M,".repeat(0)}A,${long},${long},${"1".repeat(2090)}x\n`));
    expect(t.ms).toBeLessThan(1500);
    const row = t.v.ok ? t.v.rows[0] : null;
    expect(row && row.ok).toBe(false);
  });

  it("refuses __proto__ and constructor as a header or a cell without harm", () => {
    const r = ok("Name,__proto__,constructor\nA,x,y\n");
    expect(r.unknownColumns).toEqual(["__proto__", "constructor"]);
    for (const cell of ["__proto__", "constructor", "toString", "hasOwnProperty"]) {
      const row = ok(`Name,How often,Ways to send values\nA,${cell},web form\n`).rows[0];
      expect(row.ok).toBe(false);
      const ways = ok(`Name,Ways to send values\nA,${cell}\n`).rows[0];
      expect(ways.ok).toBe(false);
    }
  });

  it("reads CR-only line ends", () => {
    expect(ok("Name\rA\rB\r").rows.map((x) => x.name)).toEqual(["A", "B"]);
  });

  it("refuses a NUL or control character in a cell with a plain message, and keeps line breaks in a Description", () => {
    const nul = ok("Name,Unit\nA\u0000B,x\n").rows[0];
    expect(nul.ok).toBe(false);
    const unit = ok("Name,Unit\nA,x\u0007\n").rows[0];
    expect(unit.ok).toBe(false);
    const desc = first('Name,Description\nA,"one\ntwo\tthree"\n');
    expect(desc.input.description).toBe("one\ntwo\tthree");
    expect(ok('Name\n"A\nB"\n').rows[0].ok).toBe(false);
  });

  it("reads a file that is all delimiters as no rows", () => {
    expect(readMetricFile(",".repeat(1000)).ok).toBe(false);
    expect(readMetricFile("\t".repeat(1000)).ok).toBe(false);
    expect(readMetricFile(";".repeat(1000) + "\n" + ";".repeat(1000)).ok).toBe(false);
  });

  it("refuses a string with a lone surrogate", () => {
    const r = readMetricFile("Name\nA\uD800B\n");
    expect(r.ok).toBe(false);
  });

  it("refuses an email written with the Kelvin sign instead of folding it", () => {
    const row = first("Name,Owner email,Who submits\nA,\u212Aate@x.io,\"k@x.io;\u212Aate@x.io\"\n");
    expect(row.ownerEmail).toBeNull();
    expect(row.submitterEmails).toEqual(["k@x.io"]);
    expect(row.notes).toHaveLength(2);
  });

  it("refuses a name that createMetric would cut, counting UTF-16 units", () => {
    const fits = ok(`Name\n${"a".repeat(120)}\n`).rows[0];
    expect(fits.ok).toBe(true);
    expect(ok(`Name\n${"a".repeat(121)}\n`).rows[0].ok).toBe(false);
    expect(ok(`Name\n${"😀".repeat(120)}\n`).rows[0].ok).toBe(false);
    expect(ok(`Name\n${"😀".repeat(60)}\n`).rows[0].ok).toBe(true);
  });
});
