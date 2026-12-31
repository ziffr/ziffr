// What a downloaded Automation Template needs so that a call can start it (GLOSSARY: Automation Template, start key):
// the random address, the start key and the signing secret of its own. Security: the repository files hold
// placeholders only and refuse every call; the values made here go into the one file that is downloaded, so they reach
// only the person who may download it, and Ziffr's logs and Audit Log never hold them.

// Web Crypto, not node:crypto: a trial's page fills its workflow in the browser.
const randomHex = (bytes: number) => [...globalThis.crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");

type Assignment = { name: string; value: unknown };
/** A node of a workflow file, as far as this module reads it. */
type FlowNode = { name?: unknown; type?: unknown; parameters?: Record<string, unknown> };

const PATH_BLANK = "REPLACE-WITH-A-LONG-RANDOM-STRING";
const BLANK = /^$|<fill in |^REPLACE-WITH/;
/** The webhook "Ziffr asks" (flows on a timer) and "Ziffr event" (flows that hear from Ziffr). */
const ASK = "Ziffr asks", EVENT = "Ziffr event";

const assignments = (n: FlowNode): Assignment[] => (n.parameters?.assignments as { assignments?: Assignment[] } | undefined)?.assignments ?? [];
/** The values of a flow that a call is checked against: in "Start keys", or as `startKey` in "Settings". */
const keys = (nodes: FlowNode[]) =>
  nodes.flatMap((n) => assignments(n).filter((a) => (n.name === "Start keys" && (a.name === "startKey" || a.name === "signingSecret")) || (n.name === "Settings" && a.name === "startKey")));
const webhooks = (nodes: FlowNode[], names: string[]) => nodes.filter((n) => n.type === "n8n-nodes-base.webhook" && names.includes(String(n.name)) && typeof n.parameters?.path === "string");

/**
 * Fills, in place, what is still blank: a new start key and signing secret, and a new random path for the start webhook.
 * `signingSecret` uses a secret Ziffr already keeps.
 *
 * `fromKit` is for a flow someone else wrote (a Starter Kit's): every start key, signing secret and "Ziffr asks" address
 * is replaced whatever the file holds, so that no value its author knows survives. The address of "Ziffr event" is then
 * left to the caller, who may have made a Webhook for it.
 */
export function fillFlowStart(nodes: FlowNode[], of: { signingSecret?: string; fromKit?: boolean } = {}): void {
  for (const a of keys(nodes)) {
    if (!of.fromKit && (typeof a.value !== "string" || !BLANK.test(a.value))) continue;
    a.value = a.name === "signingSecret" && of.signingSecret ? of.signingSecret : randomHex(32);
  }
  for (const n of webhooks(nodes, of.fromKit ? [ASK] : [ASK, EVENT])) {
    n.parameters!.path = of.fromKit ? `ziffr-ask-${randomHex(18)}` : (n.parameters!.path as string).replace(PATH_BLANK, randomHex(18));
  }
}

// The note is read as Ziffr's own instructions and the file may be someone else's: only values of the shapes made above
// are written into it, never other text of the file.
const PATH_SHAPE = /^[A-Za-z0-9_-]{1,80}$/;
const KEY_SHAPE = /^[0-9a-f]{64}$/;
const shaped = (value: unknown, shape: RegExp): value is string => typeof value === "string" && shape.test(value);

/** The part of a "Start here" note that says how to start this flow by a call, with its own values; null for a flow with no such start. */
export function flowStartText(nodes: FlowNode[], only?: typeof ASK | typeof EVENT): string | null {
  const [hook] = webhooks(nodes, only ? [only] : [ASK, EVENT]);
  // Where the caller vouches for one of the two, only that one's keys are read.
  const found = keys(only ? nodes.filter((n) => n.name === (only === ASK ? "Start keys" : "Settings")) : nodes);
  const startKey = found.find((a) => a.name === "startKey")?.value;
  const path = hook?.parameters?.path;
  if (!hook || !shaped(path, PATH_SHAPE) || !shaped(startKey, KEY_SHAPE)) return null;
  const ask = hook.name === ASK;
  const signing = found.find((a) => a.name === "signingSecret")?.value;
  return [
    "## Start it by a call",
    `${ask ? "" : "Another system can send the same message as Ziffr. "}POST to the Production URL of **${hook.name as string}**, which ends in \`/webhook/${path}\` (the workflow must be switched on).`,
    `Send the header \`Authorization: Bearer ${startKey}\`${shaped(signing, KEY_SHAPE) ? `, or Ziffr’s Webhook signature made with the signing secret \`${signing}\`` : ""}. Any other call does nothing. Keep these to yourself.`,
  ].join("\n");
}
