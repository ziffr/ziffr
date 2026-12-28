// The email layout (GLOSSARY: Theme, Delivery; tickets #542, #1649): one layout for every email Ziffr sends. For a
// Workspace it is drawn from its default Theme: logo (or the Workspace's name), colours, fonts, footer. An email that
// carries no Workspace's brand is in Ziffr's own look: the wordmark, and colours and font stack from the generated email
// values of the Design Tokens, which also give every email its corners and dark colours (spec 0079). Table layout with
// inline styles, a web-safe font stack, colours that stay readable when the reader's mail app is dark (a media query for
// the clients that honour it, and light colours already checked for contrast for the ones that do not). Everything a person
// wrote is escaped, and a link is made only from an https: or http: address. No whole address is shown as text: the
// action the caller names is a button, and every address in the words shows where it leads, cut short (mail-links.ts).
// The plain-text part is the caller's own text and is always sent too. Pure.
import { EMAIL_COLOURS, EMAIL_FONT_STACK, EMAIL_RADIUS } from "@ziffr/design-tokens/email";
import { aroundAction, mailName, shownTarget, type MailAction } from "./mail-links";
import { contrastRatio, onFill, readableOn, type ThemeLook } from "./theme-look";
import { fontOf } from "./themes";

/** The content id the logo is attached under; the layout refers to it as cid:ziffr-logo. */
export const LOGO_CID = "ziffr-logo";

/** The content ids Ziffr's wordmark is attached under, for light and for dark grounds (email-wordmark.generated.ts). */
export const WORDMARK_CID = { light: "ziffr-wordmark", dark: "ziffr-wordmark-dark" } as const;

/** The size an email shows either wordmark picture at, its clear space included (scripts/app-icons.mjs). */
export const WORDMARK_SIZE = { width: 90, height: 48 } as const;

/** The mark every page of this layout carries. An HTML part without it is not Ziffr's layout, and no mail leaves with
 * one (mail.ts). Words people wrote cannot make it: they are escaped. */
export const LAYOUT_MARK = "<!--ziffr-layout-->";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// The colours the layout draws with.
type Palette = Pick<ThemeLook, "canvas" | "surface" | "ink" | "muted" | "rule" | "accent">;

// The generated email values under the names the layout uses. The accent is the blue, as in the Theme Ziffr Light.
const palette = (c: Record<"background" | "card" | "foreground" | "mutedForeground" | "border" | "chart1", string>): Palette =>
  ({ canvas: c.background, surface: c.card, ink: c.foreground, muted: c.mutedForeground, rule: c.border, accent: c.chart1 });
const OWN = palette(EMAIL_COLOURS.light);
// Colours for the reader's dark mode; a Workspace's email keeps its own accent, made readable on them.
const NIGHT = palette(EMAIL_COLOURS.dark);

/** The type of a logo that an email client can show: a PNG or JPEG of at most `max` bytes. SVG and WebP are not drawn by
 * most email clients, so they give null and the email shows the name instead. */
export function emailLogoType(look: Pick<ThemeLook, "logo">, max = 150_000): "image/png" | "image/jpeg" | null {
  const m = /^data:(image\/(?:png|jpeg));base64,([a-z0-9+/=]+)$/i.exec(look.logo ?? "");
  return m && m[2].length * 0.75 <= max ? (m[1].toLowerCase() as "image/png" | "image/jpeg") : null;
}

/** The logo as bytes and a type for an attachment, or null (see emailLogoType). */
export function emailLogo(look: Pick<ThemeLook, "logo">, max = 150_000): { content: Buffer; contentType: string } | null {
  const contentType = emailLogoType(look, max);
  if (!contentType) return null;
  const content = Buffer.from(look.logo!.slice(look.logo!.indexOf(",") + 1), "base64");
  return content.length > 0 && content.length <= max ? { content, contentType } : null;
}

/** What an email says, besides the brand: its paragraphs (the plain text, blank lines between them), the stop link for
 * its footer, and a short line shown before it opens (the preheader). */
export type EmailContent = { text: string;
  /** A one-time code that stands on a paragraph of its own in the text: drawn large, bold and spaced. */
  code?: string;
  /** A heading above the words. */
  heading?: string;
  /** One picture under the heading, at an http(s) address, never an attachment of the words' own. */
  picture?: { src: string; alt: string };
  /** Further links under the button, or after the words without one, such as a film; never the button. */
  more?: { url: string; label: string; video?: boolean; button?: boolean }[];
  /** A few words above those links. */
  moreHeading?: string;
  /** The one-click stop link Ziffr added, shown in the footer as the words `link` (else `label`). */
  stop?: { label: string; url: string; link?: string }; preheader?: string;
  /** This Ziffr's Emails page, only for a recipient who signs in: a footer link beside the stop link. */
  preferences?: string;
  /** This Ziffr's Your channels page, beside it in the footer. */
  channels?: string;
  /** The button, where the line of the text that ends with its address stood. Only an address Ziffr itself added:
   * without one there is no button, whatever the text holds. */
  action?: MailAction;
  /** Who is really behind the message, in Ziffr's own words; a fixed line in the footer that no Theme can change or remove. */
  sentBy?: string };

// An address is linked only when it starts with https:// or http://.
const safeUrl = (u: string) => /^https?:\/\//i.test(u) ? u : "#";

// Text becomes paragraphs; an address becomes a link that shows where it leads; a "> " line is a quote.
function paragraphs(text: string, accent: string, rule: string, code?: string): string {
  const link = (line: string) => line.split(/(<https?:\/\/[^\s<>"']+>|https?:\/\/[^\s<>"']+)/g).map((part, i) => {
    if (i % 2 === 0) return esc(part);
    const bracketed = part.startsWith("<");
    const url = bracketed ? part.slice(1, -1) : part.replace(/[.,;:!?)]+$/, "");
    const rest = bracketed ? "" : part.slice(url.length);
    return `<a href="${esc(url)}" class="accent" style="color:${accent};text-decoration:underline;word-break:break-word;">${esc(shownTarget(url))}</a>${esc(rest)}`;
  }).join("");
  return text.replace(/\r\n?/g, "\n").trim().split(/\n{2,}/).filter(Boolean).map((block) => {
    if (block === code) return `<p style="margin:0 0 20px;font-size:32px;line-height:1.3;font-weight:700;letter-spacing:6px;">${esc(block)}</p>`;
    const lines = block.split("\n");
    const quoted = lines.every((l) => l.startsWith(">"));
    const inner = lines.map((l) => link(quoted ? l.replace(/^>\s?/, "") : l)).join("<br>");
    return quoted
      ? `<blockquote class="rule" style="margin:0 0 16px;padding:0 0 0 12px;border-left:3px solid ${rule};">${inner}</blockquote>`
      : `<p style="margin:0 0 16px;">${inner}</p>`;
  }).join("");
}

/** The email as HTML for a Workspace's look. `scheme` forces the light or the dark colours (the preview on the Themes
 * page); a real email leaves it out and the reader's app chooses. The logo is shown as cid:ziffr-logo only when `logo`
 * says it is attached (emailLogo); otherwise the Workspace's name stands in its place. */
export function emailHtml(look: ThemeLook, content: EmailContent, opts: { logo?: boolean; scheme?: Scheme } = {}): string {
  const heading = quoted(fontOf(look.fontHeading)?.stack ?? EMAIL_FONT_STACK);
  const width = Math.min(look.logoWidth, 200);
  const height = Math.max(16, Math.min(56, Math.round(width / look.logoRatio)));
  // A name people chose is never a link in the header or the footer, also not one a mail app would make by itself.
  const name = mailName(look.name);
  return layout({
    name,
    light: { canvas: look.canvas, surface: look.surface, ink: look.ink, muted: look.muted, rule: look.rule, accent: look.accent },
    night: { ...NIGHT, accent: readableOn(look.accent, NIGHT.surface) },
    heading, body: quoted(fontOf(look.fontBody)?.stack ?? EMAIL_FONT_STACK),
    header: (base) => opts.logo
      ? `<img src="cid:${LOGO_CID}" alt="${esc(name)}" height="${height}" style="display:block;height:${height}px;width:auto;max-width:200px;border:0;">`
      : `<span class="ink" style="font:600 20px/1.2 ${heading};color:${base.ink};">${esc(name)}</span>`,
    headerPadding: "24px 28px 8px",
    // Ziffr's own identity stays in every email: whatever the Theme's footer says, this line says who sent it and through what.
    footer: [mailName(look.footer, 500), content.sentBy ?? `Sent by Ziffr for ${name}`],
  }, content, opts.scheme);
}

/** The email as HTML in Ziffr's own look, for one that carries no Workspace's brand: the wordmark (attached under
 * WORDMARK_CID) and the generated email values. `scheme` forces the light or the dark colours, as in emailHtml. */
export function ziffrEmailHtml(content: EmailContent, opts: { scheme?: Scheme } = {}): string {
  const font = quoted(EMAIL_FONT_STACK);
  const { width, height } = WORDMARK_SIZE;
  const picture = (base: Palette, ground: Scheme, shown: boolean) =>
    `<img class="mark-${ground} ink" src="cid:${WORDMARK_CID[ground]}" alt="Ziffr" width="${width}" height="${height}" style="display:${shown ? "block" : "none"};${shown ? "" : "mso-hide:all;"}width:${width}px;height:${height}px;border:0;font:600 20px/${height}px ${font};color:${base.ink};">`;
  return layout({
    name: "Ziffr", light: OWN, night: NIGHT, heading: font, body: font,
    // The light picture has a ground of its own, so it reads also where a mail app darkens an email by itself and
    // keeps the pictures. Where the dark colours below apply, the dark one takes its place; Outlook never sees it.
    header: (base) => opts.scheme
      ? picture(base, opts.scheme, true)
      : `${picture(base, "light", true)}<!--[if !mso]><!-->${picture(base, "dark", false)}<!--<![endif]-->`,
    // Less than a Workspace's header by the clear space inside the picture, so the mark lines up with the words.
    headerPadding: "16px 20px 0",
    nightCss: ".mark-light { display: none !important; } .mark-dark { display: block !important; }",
    footer: [content.sentBy ?? "Sent by Ziffr."],
  }, content, opts.scheme);
}

type Scheme = "light" | "dark";

// Quoted font names inside a style attribute use single quotes.
const quoted = (stack: string) => stack.replace(/"/g, "'");

// What differs between a Workspace's email and one in Ziffr's own look. `name` and `footer` are plain words, escaped here.
type Frame = { name: string; light: Palette; night: Palette; heading: string; body: string; header: (base: Palette) => string; headerPadding: string; nightCss?: string; footer: string[] };

function layout(frame: Frame, content: EmailContent, scheme: Scheme | undefined): string {
  const { name, night, heading, body } = frame;
  // A Theme that is itself dark keeps its own colours: no override for a reader's dark mode, it already is.
  const themeIsDark = contrastRatio(frame.light.surface, "#FFFFFF") > contrastRatio(frame.light.surface, "#000000");
  const base = scheme === "dark" ? night : frame.light;
  const footer = frame.footer.filter(Boolean);
  const css = `
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    ${themeIsDark || scheme ? "" : `@media (prefers-color-scheme: dark) {
      .bg { background-color: ${night.canvas} !important; }
      .card { background-color: ${night.surface} !important; }
      .ink { color: ${night.ink} !important; }
      .muted { color: ${night.muted} !important; }
      .accent { color: ${night.accent} !important; }
      .bar { background-color: ${night.accent} !important; }
      .btn { color: ${onFill(night.accent)} !important; }
      .rule { border-color: ${night.rule} !important; }
      ${frame.nightCss ?? ""}
    }`}`;
  const { action } = content;
  const prose = (text: string) => paragraphs(text, base.accent, base.rule, content.code);
  // A button every mail app draws: the colour is the table cell's, and so is the padding for Outlook, which ignores a
  // link's own; a reader's dark mode changes the colours through the classes.
  const corners = `border-radius:${EMAIL_RADIUS.control}px`;
  const button = (a: MailAction) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px;border-collapse:separate;"><tr><td class="bar" align="center" bgcolor="${base.accent}" style="background-color:${base.accent};${corners};mso-padding-alt:14px 28px;"><a href="${esc(safeUrl(a.url))}" class="btn" style="display:inline-block;padding:14px 28px;font:600 16px/1.2 ${heading};color:${onFill(base.accent)};text-decoration:none;${corners};">${esc(a.label)}</a></td></tr></table>`;
  let words: string;
  // Straight under the button: a film belongs with it, not below the closing words.
  // The quieter buttons all look alike and stand side by side, wrapping on a narrow screen. A video's carries a play sign
  // in YouTube's red, drawn in the text itself: nothing is loaded from the video's site.
  const play = `<span style="display:inline-block;padding:2px 7px;border-radius:5px;background-color:#ff0000;color:#ffffff;font-size:10px;line-height:14px;vertical-align:2px;">&#9654;&#65038;</span>&nbsp; `;
  const quiet = (m: { url: string; label: string; video?: boolean }) => {
    const site = m.video && !/youtube/i.test(m.label) ? `<strong>YouTube</strong>&nbsp;&middot;&nbsp;` : "";
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="display:inline-table;margin:0 8px 8px 0;border-collapse:separate;vertical-align:top;"><tr><td class="rule" align="center" style="border:1px solid ${base.rule};${corners};mso-padding-alt:12px 18px;"><a href="${esc(safeUrl(m.url))}" class="ink" style="display:inline-block;padding:12px 18px;font-weight:600;font-size:15px;line-height:20px;color:${base.ink};text-decoration:none;">${m.video ? play : ""}${site}${esc(m.label)}</a></td></tr></table>`;
  };
  const extra = content.more ?? [];
  const boxed = extra.filter((m) => m.video || m.button);
  const plain = extra.filter((m) => !m.video && !m.button)
    .map((m) => `<p style="margin:0 0 16px;"><a href="${esc(safeUrl(m.url))}" class="accent" style="color:${base.accent};text-decoration:underline;">${esc(m.label)}</a></p>`).join("");
  const above = content.moreHeading ? `<p class="muted" style="margin:12px 0 8px;font-size:13px;font-weight:600;color:${base.muted};">${esc(content.moreHeading)}</p>` : "";
  const links = `${extra.length ? above : ""}${boxed.length ? `<div style="margin:0 0 12px;">${boxed.map(quiet).join("")}</div>` : ""}${plain}`;
  if (action) {
    const { before, after } = aroundAction(content.text, action.url);
    words = `${prose(before)}${button(action)}${links}${prose(after)}`;
  } else words = `${prose(content.text)}${links}`;
  const { picture } = content;
  if (picture) words = `<img src="${esc(safeUrl(picture.src))}" alt="${esc(picture.alt)}" width="504" class="ink" style="display:block;width:100%;max-width:504px;height:auto;border:0;margin:0 0 16px;color:${base.ink};">${words}`;
  if (content.heading) words = `<h1 class="ink" style="margin:0 0 16px;font:600 22px/1.3 ${heading};color:${base.ink};overflow-wrap:break-word;">${esc(content.heading)}</h1>${words}`;
  const stop = content.stop ? `<p style="margin:0 0 8px;font-size:13px;"><a href="${esc(safeUrl(content.stop.url))}" class="muted" style="color:${base.muted};text-decoration:underline;">${esc(content.stop.link ?? content.stop.label)}</a></p>` : "";
  const own = [[content.channels, "Your channels"], [content.preferences, "Email preferences"]]
    .flatMap(([url, label]) => url ? [`<a href="${esc(safeUrl(url))}" class="muted" style="color:${base.muted};text-decoration:underline;">${label}</a>`] : []);
  const preferences = own.length ? `<p style="margin:0 0 8px;font-size:13px;">${own.join(" &nbsp;&middot;&nbsp; ")}</p>` : "";
  return `<!doctype html>
${LAYOUT_MARK}
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(name)}</title><style>${css}</style></head>
<body class="bg" style="margin:0;padding:0;background-color:${base.canvas};">
${content.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(content.preheader)}</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg" style="background-color:${base.canvas};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="card" style="max-width:560px;background-color:${base.surface};border-radius:${EMAIL_RADIUS.card}px;overflow:hidden;">
<tr><td class="bar" height="4" style="height:4px;line-height:4px;font-size:4px;background-color:${base.accent};">&nbsp;</td></tr>
<tr><td style="padding:${frame.headerPadding};">${frame.header(base)}</td></tr>
<tr><td class="ink" style="padding:8px 28px 24px;font:16px/1.55 ${body};color:${base.ink};">${words}</td></tr>
<tr><td class="rule muted" style="padding:16px 28px;border-top:1px solid ${base.rule};font:12px/1.5 ${body};color:${base.muted};">${stop}${preferences}${footer.map(esc).join("<br>")}</td></tr>
</table></td></tr></table></body></html>`;
}
