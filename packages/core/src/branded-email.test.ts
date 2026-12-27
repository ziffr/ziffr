// The email layout (tickets #542, #1649): escaping, links, dark-mode colours, the logo, Ziffr's own look and its wordmark.
import { describe, expect, it } from "vitest";
import { EMAIL_COLOURS, EMAIL_FONT_STACK, EMAIL_RADIUS } from "@ziffr/design-tokens/email";
import { emailHtml, emailLogo, emailLogoType, LOGO_CID, WORDMARK_CID, WORDMARK_SIZE, ziffrEmailHtml } from "./branded-email";
import { EMAIL_WORDMARK_PNG } from "./email-wordmark.generated";
import { sentByLine, smtpMessage } from "./mail";
import { themeLook } from "./theme-look";
import { STANDARD_THEMES, STARTER_THEME } from "./standard-themes";

const look = themeLook(STARTER_THEME, "Acme <Co>");
const PNG = "data:image/png;base64," + Buffer.from("png-bytes").toString("base64");

describe("emailHtml", () => {
  it("escapes everything people wrote, links only http(s) addresses, and quotes with > lines", () => {
    const html = emailHtml(look, { text: 'Hi <script>alert(1)</script> "x"\n\nSee https://a.example/p?x=1&y=2. Not javascript:alert(1)\n\n> quoted <b>', stop: { label: "Stop <now>", url: "https://a.example/u?a=1&b=2" } });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain('<a href="https://a.example/p?x=1&amp;y=2"');
    expect(html).not.toContain('href="javascript');
    expect(html).toContain("<blockquote");
    expect(html).toContain("Stop &lt;now&gt;");
    expect(html).toContain("Acme &lt;Co&gt;");
  });
  it("shows the name without a logo and the attached logo with one", () => {
    expect(emailHtml(look, { text: "Hi" })).not.toContain("cid:");
    expect(emailHtml(look, { text: "Hi" }, { logo: true })).toContain(`cid:${LOGO_CID}`);
  });
  it("has dark-mode colours for a light Theme, none for a dark one, and a forced scheme for previews", () => {
    expect(emailHtml(look, { text: "Hi" })).toContain("prefers-color-scheme: dark");
    const night = themeLook(STANDARD_THEMES.find((t) => t.key === "ziffr-dark"), "N");
    expect(emailHtml(night, { text: "Hi" })).not.toContain("prefers-color-scheme");
    const forced = emailHtml(look, { text: "Hi" }, { scheme: "dark" });
    expect(forced).not.toContain("prefers-color-scheme");
    expect(forced).toContain(EMAIL_COLOURS.dark.background);
  });
  it("shows the preheader and the footer lines", () => {
    const html = emailHtml({ ...look, footer: "Line one" }, { text: "Hi", preheader: "Short" });
    expect(html).toContain("Short");
    expect(html).toContain("Line one<br>Sent by Ziffr for Acme &lt;Co&gt;");
    // Ziffr's own line is fixed: the Theme's footer cannot replace it, and a caller may name the person behind it.
    expect(emailHtml(look, { text: "Hi", sentBy: "Sent by Ziffr for Ann (ann@x.test), who invited you to Acme." })).toContain("Sent by Ziffr for Ann (ann@x.test)");
  });
});

describe("emailLogo", () => {
  it("attaches only a small PNG or JPEG", () => {
    expect(emailLogoType({ logo: PNG })).toBe("image/png");
    expect(emailLogo({ logo: PNG })).toMatchObject({ contentType: "image/png" });
    expect(emailLogo({ logo: PNG })!.content.toString()).toBe("png-bytes");
    expect(emailLogoType({ logo: "data:image/svg+xml;base64,AAAA" })).toBeNull();
    expect(emailLogoType({ logo: "data:image/webp;base64,AAAA" })).toBeNull();
    expect(emailLogo({ logo: null })).toBeNull();
    expect(emailLogo({ logo: PNG }, 3)).toBeNull();
  });
});

describe("the generated email values (spec 0079)", () => {
  const { light, dark } = EMAIL_COLOURS;
  const hexes = (html: string) => [...new Set((html.match(/#[0-9a-f]{6}\b/gi) ?? []).map((c) => c.toLowerCase()))].sort();
  const content = { text: "Hi\n\n> quoted\n\nhttps://a.example/x", action: { label: "Open", url: "https://a.example/x" }, stop: { label: "Stop", url: "https://a.example/u" } };
  const used = (c: typeof light | typeof dark, onButton: string) => [...new Set([c.background, c.card, c.foreground, c.mutedForeground, c.border, c.chart1, onButton])].sort();

  it("draws Ziffr's own look in the generated colours, font stack and corners, and in no other colour", () => {
    const html = ziffrEmailHtml(content);
    const body = html.indexOf("<body");
    // The button's words are black or white, whichever reads on its colour.
    expect(hexes(html.slice(body))).toEqual(used(light, "#ffffff"));
    expect(hexes(html.slice(0, body))).toEqual(used(dark, "#000000"));
    expect(html).toContain(`font:16px/1.55 ${EMAIL_FONT_STACK};`);
    expect(html).toContain(`border-radius:${EMAIL_RADIUS.card}px`);
    expect(html).toContain(`border-radius:${EMAIL_RADIUS.control}px`);
    expect(html).toContain("Sent by Ziffr.");
  });

  it("gives a Workspace's email the generated dark colours and leaves its Theme the rest", () => {
    const html = emailHtml(look, content);
    for (const c of [dark.background, dark.card, dark.foreground, dark.mutedForeground, dark.border]) expect(html).toContain(`${c} !important`);
    for (const c of [look.canvas, look.surface, look.ink, look.accent]) expect(html).toContain(c);
    expect(html).toContain('Inter');
    expect(html).not.toContain(WORDMARK_CID.light);
  });

  it("shows the wordmark for the ground: the light one, with the dark one for a dark mail app", () => {
    const shown = (html: string) => [...html.matchAll(/src="cid:(ziffr-wordmark[a-z-]*)"[^>]*style="display:(block|none)/g)].map((m) => `${m[1]} ${m[2]}`);
    const html = ziffrEmailHtml({ text: "Hi" });
    expect(shown(html)).toEqual([`${WORDMARK_CID.light} block`, `${WORDMARK_CID.dark} none`]);
    expect(html).toContain(".mark-light { display: none !important; } .mark-dark { display: block !important; }");
    expect(shown(ziffrEmailHtml({ text: "Hi" }, { scheme: "light" }))).toEqual([`${WORDMARK_CID.light} block`]);
    expect(shown(ziffrEmailHtml({ text: "Hi" }, { scheme: "dark" }))).toEqual([`${WORDMARK_CID.dark} block`]);
  });

  it("attaches the wordmark pictures only when the layout names them, whatever the words say", () => {
    const attached = (html: string) => smtpMessage({ to: "a@example.test", subject: "S", text: "T", html }, {}).attachments?.map((a) => a.cid);
    expect(attached(ziffrEmailHtml({ text: "Hi" }))).toEqual([WORDMARK_CID.light, WORDMARK_CID.dark]);
    expect(attached(emailHtml(look, { text: `<img src="cid:${WORDMARK_CID.light}">` }))).toBeUndefined();
  });

  it("holds wordmark pictures in the shape the layout shows them", () => {
    for (const png of Object.values(EMAIL_WORDMARK_PNG)) {
      const bytes = Buffer.from(png, "base64");
      expect(bytes.subarray(1, 4).toString()).toBe("PNG");
      // Width and height, from the PNG's first block.
      expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([WORDMARK_SIZE.width * 3, WORDMARK_SIZE.height * 3]);
    }
  });
});

describe("names with an address in them", () => {
  const bad = "Acme https://evil.test/login www.evil.test";

  it("are no link and no address in the header, the footer or the line that says who sent it", () => {
    const sentBy = sentByLine({ name: bad, email: "eve@example.com", did: "uses Ziffr with" }, bad);
    const look = themeLook(STARTER_THEME, bad);
    for (const html of [emailHtml({ ...look, footer: bad }, { text: "Hello.", sentBy }), emailHtml(look, { text: "Hello." })]) {
      expect(html).not.toMatch(/evil\.test|www\.evil|https:\/\/evil/);
    }
    expect(sentBy).toContain("eve@example.com");
  });
});
