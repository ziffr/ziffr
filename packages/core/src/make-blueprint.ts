// A Make scenario that sends values to a Feed (GLOSSARY: Feed, Feed Key, Automation Template; docs/guides/feeds.md):
// one HTTP "Make a request" module posting to /api/v1/feed/observations, in the blueprint format Make's "Import
// Blueprint" reads (a name, a flow of modules and metadata). Pure. The Authorization header holds the Feed Key only
// when the caller passes one just made (the file is then a secret); otherwise a placeholder the person replaces in Make
// (or a Make keychain). Redirects are not followed, so the header goes to this address only. Like the Zapier blocks,
// the body is not valid JSON until each value is filled in, so a scenario run before that records nothing.

/** What the list of Make templates shows of one; the same shape as an n8n template's. */
export type MakeTemplateInfo = { id: string; label: string; reads: string; needs: string; rows: boolean };

/** The Make templates this repository ships. Only the generic one: reading other systems needs those systems' own Make modules, which a person adds before this one. */
export const MAKE_TEMPLATES: MakeTemplateInfo[] = [
  {
    id: "send-values",
    label: "Send values to a Feed",
    reads: "Nothing: it only sends. Add the module that reads your system in front of it and put its number where the file says REPLACE-WITH-NUMBER.",
    needs: "A Make account, and the Feed Key (shown once when you download).",
    rows: false,
  },
];

/** The placeholder a person replaces with the Feed Key; it is not a key and never looks like one. */
export const MAKE_KEY_PLACEHOLDER = "Bearer REPLACE-WITH-YOUR-FEED-KEY";
/** The text a person replaces with a number from the previous module. */
export const MAKE_VALUE_PLACEHOLDER = "REPLACE-WITH-NUMBER";

/** The blueprint for these Metric slugs (the caller has checked them against the slug rule and the address). */
export function makeFeedBlueprint({ siteUrl, metricSlugs, steps = [], key }: { siteUrl: string; metricSlugs: string[]; steps?: string[]; /** A Feed Key made for this very download; left out, the placeholder stands. */ key?: string }) {
  const items = metricSlugs.map((slug) => `{"metric":${JSON.stringify(slug)},"value":${MAKE_VALUE_PLACEHOLDER}}`);
  return {
    name: "Send values to Ziffr",
    flow: [
      {
        id: 1,
        module: "http:ActionSendData",
        version: 3,
        parameters: { handleErrors: true },
        mapper: {
          url: `${siteUrl.replace(/\/+$/, "")}/api/v1/feed/observations`,
          method: "post",
          qs: [],
          headers: [{ name: "Authorization", value: key ? `Bearer ${key}` : MAKE_KEY_PLACEHOLDER }],
          authUser: "",
          authPass: "",
          timeout: "",
          shareCookies: false,
          rejectUnauthorized: true,
          followRedirect: false,
          useQuerystring: false,
          gzip: true,
          bodyType: "raw",
          contentType: "application/json",
          data: `{"items":[${items.join(",")}]}`,
          parseResponse: false,
        },
        metadata: { designer: { x: 0, y: 0, ...(steps.length ? { messages: [{ category: "last", severity: "warning", message: steps.join("\n") }] } : {}) } },
      },
    ],
    metadata: {
      version: 1,
      scenario: { roundtrips: 1, maxErrors: 3, autoCommit: true, sequential: false, confidential: false, dataloss: false, dlq: false },
      designer: { orphans: [] },
    },
  };
}
