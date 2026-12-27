// Ziffr's email layout for the Sales Agent's mails (spec 0099; GLOSSARY: Theme, Delivery): the same frame as every mail of
// the app (packages/core/src/branded-email.ts, which this service cannot load: it runs TypeScript without a build), with
// the colours, font stack and corners of the Design Tokens and the app's own wordmark pictures. Pure functions that return
// HTML text. Anything a visitor typed is passed through `esc`; the only pictures are the wordmark, attached inside the mail
// (cid, never a remote image); inline styles plus a dark-mode block; no tracking. `inZiffrsLayout` wraps a transport, so a
// mail that brings no page of this layout is drawn in it before it leaves.
import { EMAIL_COLOURS, EMAIL_FONT_STACK, EMAIL_RADIUS } from "../../../packages/design-tokens/generated/email.ts";
import { EMAIL_WORDMARK_PNG } from "../../../packages/core/src/email-wordmark.generated.ts";

/** The mark every page of the layout carries, the same as the app's (branded-email.ts). */
export const LAYOUT_MARK = "<!--ziffr-layout-->";

const L = EMAIL_COLOURS.light, D = EMAIL_COLOURS.dark;
/** The colours a mail draws with, light; the dark ones are applied by the classes in the page's style block. */
export const INK = L.foreground, MUTED = L.mutedForeground, RULE = L.border, CARD = L.card, GROUND = L.background, ACCENT = L.chart1;
/** The corner radii, in pixels. */
export const RADIUS = EMAIL_RADIUS;

/** HTML-escapes text that came from a visitor or from anywhere outside this file. */
export const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** The font stack of every Ziffr mail (web fonts do not load in mail apps). */
export const FONT = EMAIL_FONT_STACK;

/** A small upper-case label above a block. */
export const label = (t: string): string => `<p class="muted" style="margin:0 0 6px;font-size:12px;font-weight:600;letter-spacing:.8px;text-transform:uppercase;color:${MUTED}">${esc(t)}</p>`;

/** A paragraph of body text; `html` must already be escaped. */
export const para = (html: string): string => `<p class="ink" style="margin:0 0 14px;font-size:16px;line-height:1.55;color:${INK}">${html}</p>`;

/** A button-looking link (readable in light and dark); `href` is escaped here, only pass an address you built yourself. */
export const button = (href: string, text: string): string => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td class="b1" align="center" bgcolor="${ACCENT}" style="background-color:${ACCENT};border-radius:8px"><a class="btn1" href="${esc(href)}" style="display:inline-block;padding:10px 20px;font:600 15px/1.2 ${FONT};color:#ffffff;text-decoration:none;border-radius:8px">${esc(text)}</a></td></tr></table>`;

/** A block with a coloured left edge for something that needs attention; `html` must already be escaped. */
export const note = (html: string): string => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px"><tr><td class="warn" bgcolor="#fff4e0" style="background-color:#fff4e0;border-left:4px solid #c77700;border-radius:8px;padding:12px 16px;font-size:15px;line-height:1.5;color:${INK}">${html}</td></tr></table>`;

/** A rounded card on the page-grey ground; `html` must already be escaped. */
export const card = (html: string): string => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px"><tr><td class="inner" bgcolor="${GROUND}" style="background-color:${GROUND};border:1px solid ${RULE};border-radius:12px;padding:16px 18px">${html}</td></tr></table>`;

/** A two-column table of label and value rows; cells must already be escaped. */
export function figureTable(rows: Array<[string, string]>): string {
  const tr = rows.map(([k, v], i) => `<tr><td class="rule muted" style="padding:8px 0;${i ? `border-top:1px solid ${RULE};` : ""}font-size:14px;color:${MUTED}">${k}</td><td class="rule ink" align="right" style="padding:8px 0;${i ? `border-top:1px solid ${RULE};` : ""}font-size:15px;font-weight:600;color:${INK}">${v}</td></tr>`).join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px">${tr}</table>`;
}

const picture = (ground: "light" | "dark"): string => `<img class="mark-${ground} ink" src="cid:ziffr-wordmark${ground === "dark" ? "-dark" : ""}" alt="Ziffr" width="90" height="48" style="display:${ground === "light" ? "block" : "none;mso-hide:all"};width:90px;height:48px;border:0;font:600 20px/48px ${FONT};color:${INK}">`;

/** The whole page: the accent line, the wordmark, the words and a footer line. `body` and `footer` must already be escaped. */
export function mailPage(title: string, heading: string, body: string, footer: string): string {
  return `<!doctype html>
${LAYOUT_MARK}
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(title)}</title>
<style>:root{color-scheme:light dark;supported-color-schemes:light dark}
@media (prefers-color-scheme: dark){.bg{background-color:${D.background} !important}.card{background-color:${D.card} !important}.inner{background-color:${D.popover} !important;border-color:${D.border} !important}.ink{color:${D.foreground} !important}.muted{color:${D.mutedForeground} !important}.rule{border-color:${D.border} !important}.accent{border-color:${D.chart1} !important}.bar{background-color:${D.chart1} !important}.lnk{color:${D.chart1} !important}.warn{background-color:${D.warnGround} !important;border-color:${D.warn} !important;color:${D.foreground} !important}
.b1{background-color:${D.chart1} !important}.btn1{color:${D.card} !important}.b2{background-color:${D.card} !important;border-color:${D.input} !important}.btn2{color:${D.foreground} !important}.mark-light{display:none !important}.mark-dark{display:block !important}}</style></head>
<body class="bg" style="margin:0;padding:0;background-color:${GROUND}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg" style="background-color:${GROUND}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="card" style="max-width:560px;background-color:${CARD};border-radius:${RADIUS.card}px;overflow:hidden;font-family:${FONT}">
<tr><td class="bar" height="4" style="height:4px;line-height:4px;font-size:4px;background-color:${ACCENT}">&nbsp;</td></tr>
<tr><td style="padding:16px 20px 0">${picture("light")}<!--[if !mso]><!-->${picture("dark")}<!--<![endif]--></td></tr>
<tr><td class="ink" style="padding:8px 28px 24px;font-size:16px;line-height:1.55;color:${INK}">
${heading ? `<h1 class="ink" style="margin:0 0 16px;font-size:22px;line-height:1.3;font-weight:600;color:${INK}">${esc(heading)}</h1>\n` : ""}${body}
</td></tr>
<tr><td class="rule muted" style="padding:16px 28px;border-top:1px solid ${RULE};font-size:12px;line-height:1.5;color:${MUTED}">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}

/** A picture a mail carries inside it. */
export interface InlinePicture { filename: string; content: Buffer; contentType: string; cid: string; contentDisposition: "inline" }

/** The wordmark pictures the layout shows, light and dark, the app's own. */
export function wordmarkAttachments(): InlinePicture[] {
  return (["light", "dark"] as const).map((ground) => {
    const cid = ground === "dark" ? "ziffr-wordmark-dark" : "ziffr-wordmark";
    return { filename: `${cid}.png`, content: Buffer.from(EMAIL_WORDMARK_PNG[ground], "base64"), contentType: "image/png", cid, contentDisposition: "inline" };
  });
}

// Plain words as a page: blank lines end a paragraph.
const fromText = (subject: string, text: string): string =>
  mailPage(subject, "", text.trim().split(/\n{2,}/).map((block) => para(esc(block).replace(/\n/g, "<br>"))).join(""), "Sent by Ziffr.");

/** A transport that sends every mail in the layout: one without a page of it gets one from its plain text, which stays. */
export function inZiffrsLayout<M extends { subject?: unknown; text?: unknown; html?: unknown; attachments?: unknown }>(transport: { sendMail(mail: M): Promise<unknown> }): { sendMail(mail: M): Promise<unknown> } {
  return {
    sendMail(mail: M) {
      if (typeof mail.html === "string" && mail.html.includes(LAYOUT_MARK)) return transport.sendMail(mail);
      const own = Array.isArray(mail.attachments) ? mail.attachments.filter((a: { cid?: string }) => !a.cid) : [];
      return transport.sendMail({ ...mail, html: fromText(String(mail.subject ?? "Ziffr"), String(mail.text ?? "")), attachments: [...wordmarkAttachments(), ...own] });
    },
  };
}
