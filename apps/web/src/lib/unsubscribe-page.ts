// The small page of an unsubscribe link (spec 0004 #74, spec 0031 #368): static HTML under a strict policy, no
// script, never cached, that names no person, Workspace or Metric, so whoever holds a link learns nothing from it.
// It wears Ziffr's look from the same tokens and wordmark as the email that led here.
import { EMAIL_WORDMARK_PNG } from "@ziffr/core/email-wordmark.generated";
import { EMAIL_COLOURS, EMAIL_FONT_STACK } from "@ziffr/design-tokens/email";

/** Text as it may stand in such a page's body. */
export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const colours = (c: (typeof EMAIL_COLOURS)["light" | "dark"]) =>
  `--ground:${c.background};--card:${c.card};--ink:${c.foreground};--muted:${c.mutedForeground};--rule:${c.border};--field:${c.input};--accent:${c.chart1};--on-accent:${c.card}`;

const STYLE = `:root{color-scheme:light dark;${colours(EMAIL_COLOURS.light)}}@media (prefers-color-scheme:dark){:root{${colours(EMAIL_COLOURS.dark)}}}`
  + `body{margin:0;padding:3rem 1rem;background:var(--ground);color:var(--ink);font:16px/1.55 ${EMAIL_FONT_STACK};overflow-wrap:anywhere}`
  + `main{max-width:32rem;margin:0 auto;background:var(--card);border:1px solid var(--rule);border-top:4px solid var(--accent);border-radius:12px;padding:1.75rem}`
  + `img{display:block;height:48px;width:auto;margin:-8px 0 .75rem -9px}h1{font-size:1.4rem;line-height:1.3;margin:0 0 1rem}a{color:var(--accent)}`
  + `button{font:inherit;font-weight:600;min-height:44px;max-width:100%;padding:.5rem 1.25rem;border:0;border-radius:8px;background:var(--accent);color:var(--on-accent);cursor:pointer}`
  + `form{margin:1rem 0 0}input,textarea{font:inherit;color:inherit;background:var(--card);border:1px solid var(--field);border-radius:8px;padding:.5rem;box-sizing:border-box}`
  + `input{width:8rem;max-width:100%;min-height:44px;margin-right:.5rem}textarea{display:block;width:100%;margin-top:.25rem}`
  + `blockquote{margin:1rem 0;padding-left:1rem;border-left:3px solid var(--rule);white-space:pre-wrap}`
  + `footer{margin-top:1.5rem;padding-top:1rem;border-top:1px solid var(--rule);font-size:.875rem}footer a{display:inline-block;padding:.65rem 0}`;

const WORDMARK = `<picture><source srcset="data:image/png;base64,${EMAIL_WORDMARK_PNG.dark}" media="(prefers-color-scheme:dark)"><img src="data:image/png;base64,${EMAIL_WORDMARK_PNG.light}" alt="Ziffr"></picture>`;

/** A page with a title and a body, with the headers an unsubscribe page needs. `preferences` adds the way to the Emails
 * page: only for a kind of email that goes to people who sign in, never to a Contact. */
export const unsubscribePage = (title: string, body: string, status = 200, { preferences = false } = {}) => new Response(
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>`
  + `<style>${STYLE}</style></head><body><main>${WORDMARK}<h1>${title}</h1>${body}${preferences ? `<footer><a href="/settings/emails">Email preferences</a></footer>` : ""}</main></body></html>`,
  { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'self'; frame-ancestors 'none'", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" } },
);
