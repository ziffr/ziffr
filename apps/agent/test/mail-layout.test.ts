// Every mail of this service leaves in Ziffr's layout (spec 0099; GLOSSARY: Delivery): the transports its scripts make are
// wrapped, so a mail that brings only words is drawn in it, and this test fails for a script that sends unwrapped.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LAYOUT_MARK, inZiffrsLayout, mailPage } from "../src/mail-layout.ts";

type Mail = { subject: string; text: string; html?: string; attachments?: Array<{ filename: string; cid?: string }> };
const sent = async (mail: Mail): Promise<Mail> => {
  const got: Mail[] = [];
  await inZiffrsLayout<Mail>({ sendMail: async (m) => { got.push(m); } }).sendMail(mail);
  return got[0]!;
};

describe("every mail is in Ziffr's layout", () => {
  it("draws a plain-text mail, keeping its words and files", async () => {
    const m = await sent({ subject: "Hello", text: "One <b>\nTwo\n\nThree", attachments: [{ filename: "a.ics" }] });
    expect(m.text).toBe("One <b>\nTwo\n\nThree");
    expect(m.html).toContain(LAYOUT_MARK); expect(m.html).toContain("One &lt;b&gt;<br>Two"); expect(m.html).toContain("cid:ziffr-wordmark");
    expect(m.attachments!.map((a) => a.filename)).toEqual(["ziffr-wordmark.png", "ziffr-wordmark-dark.png", "a.ics"]);
  });
  it("draws a mail with a page of its own again, and keeps one of the layout", async () => {
    expect((await sent({ subject: "s", text: "words", html: "<p>own</p>" })).html).toContain(LAYOUT_MARK);
    const page = mailPage("t", "h", "<p>x</p>", "f");
    expect((await sent({ subject: "s", text: "words", html: page })).html).toBe(page);
  });
  it("has no script that makes an unwrapped transport", () => {
    for (const dir of ["../scripts/", "../src/"]) {
      for (const file of readdirSync(new URL(dir, import.meta.url))) {
        const code = readFileSync(new URL(dir + file, import.meta.url), "utf8");
        const made = code.match(/createTransport\(/g)?.length ?? 0, wrapped = code.match(/inZiffrsLayout\(nodemailer\.createTransport\(/g)?.length ?? 0;
        expect([file, made]).toEqual([file, wrapped]);
      }
    }
  });
});
