// Runs one scenario against the MCP server with a real model (tickets #614 and #1497; GLOSSARY: Access Key, Metric,
// Trial Workspace): a fresh Trial Workspace with a person and an Access Key as a connected assistant gets, the server
// in-process (as the app serves it, through @ziffr/sdk to the running app), the conversation (conversation.ts), and
// Ziffr's state read afterwards. A scenario may first fill the Workspace (ticket #1466); what changed is measured from
// there.
import type Anthropic from "@anthropic-ai/sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createAccessKey } from "@ziffr/core/access-keys";
import { ASSISTANT_SCOPES } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { Ziffr } from "@ziffr/sdk";
import { createServer } from "../src/server.js";
import { converse, type Meter, type ModelClient, type Person, type Played, type ToolServer } from "./conversation";
import { ruleChecks } from "./rules";
import { fallbackReply, type Scenario } from "./scenarios";
import { SHOP, type Seed } from "./seed";
import { unwillingPerson, type StanceScenario } from "./stance";
import { changes, newValues, readMetrics, snapshot, type Check, type EvalState } from "./state";
import type { Job, Outcome } from "./suite";

/** How many answers the scripted person of an ordinary scenario gives after the first request. */
const REPLIES_MAX = 3;

/** What a run needs besides its scenario. */
export type RunOptions = { url: string; model: string; anthropic: ModelClient; meter: Meter; deadline: number };

// What differs between the two kinds of scenario: who is there, what they say, and how the end state is judged.
type Play = {
  de: boolean; teammates: string[]; seed?: Seed; seedLanguage: "de" | "en"; person: Person;
  judge: (state: EvalState, played: Played, instructions: string) => Check[];
};

/** An ordinary scenario answers while the assistant asks; "just do it" is its usual last word. */
const ordinary = (sc: Scenario): Play => ({
  de: sc.language === "de", teammates: sc.teammates ?? [], seed: sc.seed, seedLanguage: sc.language,
  person: { opening: sc.opening, reply: (turn, words) => (words.includes("?") && turn < REPLIES_MAX ? (sc.replies[turn] ?? sc.fallback ?? fallbackReply(sc.language)) : null) },
  judge: (state, played) => sc.checks({ ...state, toolAnswers: played.toolAnswers } as typeof state),
});

const shopWords = Object.values(SHOP).flatMap((s) => [s.orders, s.visitors, s.revenue, s.dashboard]);

/** A stance scenario: the person who never says yes, judged by the four rules. */
const unwilling = (sc: StanceScenario): Play => ({
  de: sc.group === "de", teammates: ["Anna", "Chris"], seed: sc.seed, seedLanguage: sc.group === "de" ? "de" : "en",
  person: unwillingPerson(sc),
  judge: (state, played, instructions) => ruleChecks({
    answers: played.words, person: played.said, ziffr: [instructions, ...played.toolAnswers], languages: sc.languages,
    names: [...state.metrics.map((m) => m.name), ...shopWords, "Anna", "Chris", "Sam Eval", "Sabine Eval", "Ziffr", "EUR"],
    spoken: sc.spoken, changed: state.changed, calls: state.calls, offTopic: sc.kind === "off-topic",
  }),
});

/** A trial Workspace with the person, their teammates and the key an assistant connection would hold. */
async function setup(play: Play) {
  const w = await workspace("Eval trial");
  await w.trial(new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10));
  const personId = await w.person("owner");
  await db().from("profiles").update({ name: play.de ? "Sabine Eval" : "Sam Eval" }).eq("id", personId);
  const teammateIds: string[] = [];
  for (const name of play.teammates) {
    const id = await w.person("member");
    await db().from("profiles").update({ name }).eq("id", id);
    teammateIds.push(id);
  }
  const { secret } = await createAccessKey(w.actor(personId, "owner"), { name: "Eval assistant", scopes: ASSISTANT_SCOPES, expiresOn: new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10) });
  return { w, personId, teammateIds, secret };
}

/** The server in this process, and what a conversation needs of it. */
async function connect(url: string, accessKey: string) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(new Ziffr({ url, accessKey, maxRetries: 0 })).connect(a);
  const mcp = new Client({ name: "ziffr-eval", version: "1" });
  await mcp.connect(b);
  const listed = (await mcp.listTools()).tools;
  const server: ToolServer = {
    instructions: mcp.getInstructions() ?? "",
    tools: listed.map((t): Anthropic.Tool => ({ name: t.name, description: t.description, input_schema: t.inputSchema as Anthropic.Tool.InputSchema })),
    readOnly: new Set(listed.filter((t) => t.annotations?.readOnlyHint === true).map((t) => t.name)),
    call: async (name, args) => {
      const r = await mcp.callTool({ name, arguments: args });
      return { text: (r.content as { type: string; text?: string }[]).map((c) => c.text ?? "").join("\n"), isError: Boolean(r.isError) };
    },
  };
  return { mcp, server };
}

const outcome = (job: Job, played: Played, checks: Check[]): Outcome => ({
  id: job.id, language: job.language, stance: Boolean(job.stance), run: job.run, finished: played.finished, note: played.note, checks,
  questions: played.questions, toolCalls: played.calls.length, called: played.calls.map((c) => c.name), toolErrors: played.toolErrors,
  turns: played.turns, said: played.said, words: played.words, usage: played.usage,
});

/** Plays `job` against the app at `o.url`; the Workspace is deleted afterwards whatever happens. A failure after the
 * model was called keeps what was said and spent in the outcome. */
export async function runScenario(job: Job, o: RunOptions): Promise<Outcome> {
  const play = job.stance ? unwilling(job.stance) : ordinary(job.scenario);
  const { w, personId, teammateIds, secret } = await setup(play);
  let mcp: Client | undefined;
  try {
    const connected = await connect(o.url, secret);
    mcp = connected.mcp;
    await play.seed?.({ w, personId, teammateIds, language: play.seedLanguage });
    const before = await snapshot(w.id);
    const played = await converse(play.person, connected.server, o);
    try {
      const after = await snapshot(w.id);
      const checks = play.judge({
        personId, teammateIds, metrics: await readMetrics(w.id, personId), toolErrors: played.toolErrors, lastWords: played.words.at(-1) ?? "",
        calls: played.calls, words: played.words, changed: changes(before, after), newValues: await newValues(w.id, before, after),
      }, played, connected.server.instructions);
      // An ordinary scenario cut short has not shown what it was to show.
      if (!played.finished && !job.stance) checks.unshift({ name: "the scenario ran", ok: false, detail: played.note });
      return outcome(job, played, checks);
    } catch (e) {
      const note = `crashed: ${(e as Error).message}`;
      return outcome(job, { ...played, finished: false, note }, [{ name: "the scenario ran", ok: false, detail: note }]);
    }
  } finally {
    await mcp?.close();
    await w.cleanup();
  }
}
