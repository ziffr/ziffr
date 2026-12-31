// "Ziffr asks": the start trigger every flow that reads on a timer has (spec 0149, "Every flow we provide can be started
// by a call"). Ziffr, with its Webhook signature, or any other system, with the flow's own start key, calls it and the
// flow does its normal run once. The flows that already start by a webhook take the start key in their own check.
import { readFileSync } from "node:fs";

const read = (name) => readFileSync(new URL(`code/${name}.js`, import.meta.url), "utf8");

/** The code every signature check of the shipped flows starts from: no module, so a stock n8n runs it. */
export const HMAC = read("hmac").trimEnd();
/** The values shipped in place of the two secrets; while they stand, a call is refused. */
export const START_KEY_PLACEHOLDER = "REPLACE-WITH-A-LONG-RANDOM-START-KEY";
const SIGNING_PLACEHOLDER = "REPLACE-WITH-THE-SIGNING-SECRET";

const NOTE = `Ziffr asks (start this flow by a call)

POST the address of the webhook Ziffr asks (its Production URL; the workflow must be active) to run the flow once. Only a call with one of these starts it:
- the header Authorization: Bearer <startKey>, for any system;
- Ziffr's Webhook signature (x-ziffr-timestamp and x-ziffr-signature) made with signingSecret.
Anything else does nothing, and the answer is the same. Many calls within a minute end in one run.

startKey and signingSecret are in the node Start keys. A file downloaded in Ziffr holds fresh ones and a new address. A file from the repository refuses every call until you put long random values of your own there (24 characters or more) and in the path of Ziffr asks.`;

/** Adds the start trigger to a flow that starts on a schedule, in front of what the schedule starts. `nid` makes node ids. */
export function addStartTrigger(w, nid) {
  const schedule = w.nodes.find((n) => n.type === "n8n-nodes-base.scheduleTrigger" && !/alive/i.test(n.name) && w.conn[n.name]);
  if (!schedule) throw new Error(`${w.key}: no schedule to start beside`);
  const work = w.nodes.filter((n) => n.type !== "n8n-nodes-base.stickyNote");
  const y = Math.max(...work.map((n) => n.position[1])) + 420;
  let x = -660;
  const next = () => (x += 220);
  w.add("Ziffr asks", "n8n-nodes-base.webhook", { httpMethod: "POST", path: "ziffr-ask-REPLACE-WITH-A-LONG-RANDOM-STRING", responseMode: "onReceived", options: { rawBody: true } }, next(), y, 2, { webhookId: nid(w.key, "ask-hook") });
  w.add("Start keys", "n8n-nodes-base.set", { assignments: { assignments: [["startKey", START_KEY_PLACEHOLDER], ["signingSecret", SIGNING_PLACEHOLDER]].map(([name, value]) => ({ id: nid(w.key, "ask-" + name), name, value, type: "string" })) }, includeOtherFields: true, options: { stripBinary: false } }, next(), y, 3.4);
  w.code("Check the call", read("start-check").replace("@@HMAC@@", () => HMAC), next(), y);
  w.add("One ask a minute", "n8n-nodes-base.removeDuplicates", { operation: "removeItemsSeenInPreviousExecutions", dedupeValue: "={{ Math.floor(Date.now() / 60000) }}", options: { historySize: 100 } }, next(), y, 2);
  w.add("Wait for other asks", "n8n-nodes-base.wait", { amount: "={{ 65 - (Math.floor(Date.now() / 1000) % 60) }}", unit: "seconds" }, next(), y, 1.1, { webhookId: nid(w.key, "ask-wait") });
  w.code("Start the run", "// Nothing the caller sent goes further.\nreturn [{ json: {} }];\n", next(), y);
  const chain = ["Ziffr asks", "Start keys", "Check the call", "One ask a minute", "Wait for other asks", "Start the run"];
  for (let i = 1; i < chain.length; i++) w.link(chain[i - 1], chain[i]);
  for (const to of w.conn[schedule.name].main[0]) w.link("Start the run", to.node);
  w.add("Note Ziffr asks", "n8n-nodes-base.stickyNote", { content: NOTE, width: 520, height: 380 }, -1000, y - 80);
  return w;
}
