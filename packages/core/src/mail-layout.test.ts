// Every email Ziffr sends is in Ziffr's layout (GLOSSARY: Delivery, Theme): whatever a caller hands over, the message
// for the wire carries it, and no other code of the app opens its own way to an SMTP server.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { LAYOUT_MARK, ziffrEmailHtml } from "./branded-email";
import { composed, smtpMessage, type OutgoingMail } from "./mail";

const settings = { ZIFFR_MAIL_FROM: "Ziffr <noreply@example.org>" } as Parameters<typeof smtpMessage>[1];
const mail: OutgoingMail = { to: "a@example.org", subject: "Hello", text: "Hello <b>there</b>." };
const wire = (m: OutgoingMail) => smtpMessage(m, settings);

describe("every email is in Ziffr's layout", () => {
  it.each([
    ["plain text only", mail],
    ["an HTML part of the caller's own", { ...mail, html: "<p>my own page</p>" }],
    ["words that imitate the mark", { ...mail, html: `<p>&lt;!--ziffr-layout--&gt;</p>`, text: LAYOUT_MARK }],
  ])("wraps %s, keeping the plain text", (_, m) => {
    for (const message of [wire(m), wire(composed(m))]) {
      expect(message.html).toContain(LAYOUT_MARK);
      expect(message.html).not.toContain("my own page");
      expect(message.text).toBe(m.text);
      expect((message.attachments as { cid?: string }[]).map((a) => a.cid)).toEqual(["ziffr-wordmark", "ziffr-wordmark-dark"]);
    }
  });

  it("keeps a page that is already in the layout", () => {
    const html = ziffrEmailHtml({ text: "Something else", heading: "Kept" });
    expect(wire({ ...mail, html }).html).toBe(html);
  });

  // A second transport would be a way round the layout.
  it("has one way to the SMTP server", () => {
    const root = join(__dirname, "../../..");
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? (/^(node_modules|\.next.*|dist|coverage)$/.test(e.name) ? [] : files(join(dir, e.name)))
        : /\.(ts|tsx|mjs|js)$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : []);
    const opening = ["packages", "ee", "apps/web/src", "extensions", "scripts", "docker"]
      .flatMap((d) => files(join(root, d)))
      .filter((f) => /createTransport\(|from "nodemailer"/.test(readFileSync(f, "utf8")) && !/import type [^\n]*"nodemailer"/.test(readFileSync(f, "utf8")))
      .map((f) => relative(root, f));
    expect(opening).toEqual(["packages/core/src/mail.ts"]);
  });
});
