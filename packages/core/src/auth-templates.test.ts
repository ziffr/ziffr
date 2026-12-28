// The emails Supabase Auth words itself when the Send Email Hook is off (ADR 0003; GLOSSARY: Delivery): the files in
// supabase/templates are Ziffr's layout with the words of auth-email.ts. This test writes them: after a change to the
// layout or the words, run it with `-u`.
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AUTH_CODE_LEAD, AUTH_ENDING, AUTH_WORDS, authMail } from "./auth-email";
import { LAYOUT_MARK, WORDMARK_CID, ziffrEmailHtml } from "./branded-email";

const LINK = "https://link.invalid/here";
// Auth cannot attach a picture, so the wordmark comes from the app's own address. It strips comments, so nothing hangs on one.
const forAuth = (html: string) => html
  .replaceAll(LINK, "{{ .ConfirmationURL }}")
  .replaceAll(`cid:${WORDMARK_CID.dark}`, "{{ .SiteURL }}/brand/ziffr-wordmark-dark.png")
  .replaceAll(`cid:${WORDMARK_CID.light}`, "{{ .SiteURL }}/brand/ziffr-wordmark.png")
  .replace(/height="48"/g, "")
  .replace(/height:48px;/g, "height:auto;");

const linked = (lead: string, button: string, code?: string) => authMail("a@example.org", "", lead, button, LINK, code).html;
const TOKEN = "{{ .Token }}";

const templates = {
  magic_link: linked(AUTH_WORDS.magiclink.lead, AUTH_WORDS.magiclink.button, TOKEN),
  confirmation: linked(AUTH_WORDS.signup.lead, AUTH_WORDS.signup.button, TOKEN),
  recovery: linked(AUTH_WORDS.recovery.lead, AUTH_WORDS.recovery.button, TOKEN),
  invite: linked(AUTH_WORDS.invite.lead, AUTH_WORDS.invite.button),
  email_change: linked("Someone asked to change the address of your Ziffr account from {{ .Email }} to {{ .NewEmail }}. Confirm only if this was you:", "Confirm the new address"),
  reauthentication: ziffrEmailHtml({ text: `Type this code in Ziffr to confirm that it is you:\n\n{{ .Token }}\n\n${AUTH_ENDING.replace("The link", "The code").replace("without the link", "without it")}`, sentBy: "Sent by Ziffr because this address was used to sign in." }),
};

describe("Supabase Auth's email templates", () => {
  it.each(Object.entries(templates))("%s is in Ziffr's layout", async (name, html) => {
    expect(html).toContain(LAYOUT_MARK);
    // The longer content id is replaced first: the other is its beginning.
    expect(forAuth(html)).toContain("/brand/ziffr-wordmark-dark.png\"");
    await expect(forAuth(html)).toMatchFileSnapshot(join(__dirname, "../../../supabase/templates", `${name}.html`));
  });

  it("carry the code where the sign-in screen asks for one", () => {
    for (const name of ["magic_link", "confirmation", "recovery"] as const) {
      expect(templates[name]).toContain(TOKEN);
      expect(templates[name]).toContain(AUTH_CODE_LEAD);
    }
    expect(templates.invite).not.toContain(TOKEN);
  });

  it("are all named in config.toml", async () => {
    const config = (await import("node:fs")).readFileSync(join(__dirname, "../../../supabase/config.toml"), "utf8");
    for (const name of Object.keys(templates)) expect(config).toContain(`[auth.email.template.${name}]`);
  });
});
