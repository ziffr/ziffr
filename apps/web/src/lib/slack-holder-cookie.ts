// The Slack "already connected" answer (spec 0112): the cookie that carries who holds the Slack workspace from the
// install callback to the Connections page. Only the callback sets it, for two minutes; the page re-checks it with the core.
/** The cookie's name; its value is JSON with `w` (a Workspace id) or `o` (an Organisation id). */
export const SLACK_HOLDER_COOKIE = "ziffr_slack_holder";
