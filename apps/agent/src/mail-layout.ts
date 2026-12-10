// The look of the mails the Sales Agent sends to the Ziffr team (spec 0099): the same colours, font stack and always-dark logo band as the booking mail
// (booking-mail.ts), so every mail from Ziffr looks alike. Pure functions that return HTML text. Anything a visitor typed is passed through `esc`;
// the only picture is the logo attached inside the mail (cid, never a remote image); inline styles plus a dark-mode block; no tracking.
// Contrast (WCAG 2.x): ink #1c1b18 on #ffffff 17.2:1, #f0eee8 on #1c1b18 14.8:1; muted #625f55 on #ffffff 6.2:1, #aaa698 on #262521 5.4:1;
// link #2457c5 on #ffffff 6.5:1, #7fa6f0 on #1c1b18 7.1:1; button text #ffffff on #2457c5 6.5:1, #1c1b18 on #7fa6f0 7.1:1.

/** HTML-escapes text that came from a visitor or from anywhere outside this file. */
export const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** The font stack of the app's mails (web fonts do not load in mail apps). */
export const FONT = "-apple-system,'Segoe UI','Roboto','Helvetica','Arial',sans-serif";

/** A small upper-case label above a block. */
export const label = (t: string): string => `<p class="muted" style="margin:0 0 6px;font-size:12px;font-weight:600;letter-spacing:.8px;text-transform:uppercase;color:#625f55">${esc(t)}</p>`;

/** A paragraph of body text; `html` must already be escaped. */
export const para = (html: string): string => `<p class="ink" style="margin:0 0 14px;font-size:16px;line-height:1.55;color:#1c1b18">${html}</p>`;

/** A button-looking link (readable in light and dark); `href` is escaped here, only pass an address you built yourself. */
export const button = (href: string, text: string): string => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td class="b1" align="center" bgcolor="#2457c5" style="background-color:#2457c5;border-radius:8px"><a class="btn1" href="${esc(href)}" style="display:inline-block;padding:10px 20px;font:600 15px/1.2 ${FONT};color:#ffffff;text-decoration:none;border-radius:8px">${esc(text)}</a></td></tr></table>`;

/** A block with a coloured left edge for something that needs attention; `html` must already be escaped. */
export const note = (html: string): string => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px"><tr><td class="warn" bgcolor="#fff4e0" style="background-color:#fff4e0;border-left:4px solid #c77700;border-radius:8px;padding:12px 16px;font-size:15px;line-height:1.5;color:#1c1b18">${html}</td></tr></table>`;

/** A rounded card on the page-grey ground; `html` must already be escaped. */
export const card = (html: string): string => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px"><tr><td class="inner" bgcolor="#f4f3ef" style="background-color:#f4f3ef;border:1px solid #e3e1d9;border-radius:12px;padding:16px 18px">${html}</td></tr></table>`;

/** A two-column table of label and value rows; cells must already be escaped. */
export function figureTable(rows: Array<[string, string]>): string {
  const tr = rows.map(([k, v], i) => `<tr><td class="rule muted" style="padding:8px 0;${i ? "border-top:1px solid #e3e1d9;" : ""}font-size:14px;color:#625f55">${k}</td><td class="rule ink" align="right" style="padding:8px 0;${i ? "border-top:1px solid #e3e1d9;" : ""}font-size:15px;font-weight:600;color:#1c1b18">${v}</td></tr>`).join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px">${tr}</table>`;
}

/** The whole page: dark logo band, white body with a heading, and a footer line. `body` and `footer` must already be escaped. */
export function ownerMailPage(title: string, body: string, footer: string): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(title)}</title>
<style>:root{color-scheme:light dark;supported-color-schemes:light dark}
@media (prefers-color-scheme: dark){.bg{background-color:#131210 !important}.card{background-color:#1c1b18 !important}.inner{background-color:#262521 !important;border-color:#34322b !important}.ink{color:#f0eee8 !important}.muted{color:#aaa698 !important}.rule{border-color:#34322b !important}.lnk{color:#7fa6f0 !important}.warn{background-color:#3a2c12 !important;border-color:#e0a040 !important;color:#f0eee8 !important}
.b1{background-color:#7fa6f0 !important}.btn1{color:#1c1b18 !important}}
@media (max-width:480px){.pad{padding-left:20px !important;padding-right:20px !important}}</style></head>
<body class="bg" style="margin:0;padding:0;background-color:#f4f3ef"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg" style="background-color:#f4f3ef"><tr><td align="center" style="padding:20px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;border-radius:12px;overflow:hidden;font-family:${FONT}">
<tr><td bgcolor="#1c1b18" style="background-color:#1c1b18;padding:14px 28px" class="pad"><img src="cid:ziffr-logo" width="120" height="52" alt="Ziffr" style="display:block;border:0;width:120px;height:52px;font:600 22px/52px ${FONT};color:#f0eee8"></td></tr>
<tr><td class="card pad" bgcolor="#ffffff" style="background-color:#ffffff;padding:24px 28px 8px">
<h1 class="ink" style="margin:0 0 16px;font-size:22px;line-height:1.3;font-weight:700;color:#1c1b18">${esc(title)}</h1>
${body}
</td></tr>
<tr><td class="card pad" bgcolor="#ffffff" style="background-color:#ffffff;padding:12px 28px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="rule muted" style="border-top:1px solid #e3e1d9;padding-top:16px;font-size:12px;line-height:1.6;color:#625f55">${footer}</td></tr></table></td></tr>
</table></td></tr></table></body></html>`;
}
