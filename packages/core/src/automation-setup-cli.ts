// The command whoever holds the server runs inside the app container to wire an automation tool to an Installation (GLOSSARY:
// Installation, Feed Key, Webhook): `docker compose exec app node docker/automation-setup.mjs --admin <email> --name n8n`.
// Bundled into docker/automation-setup.mjs by the image build. One JSON object goes to stdout; secrets appear there only when
// made in that run and are never logged.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkFeedKey, setUpAutomation, TEMPLATE_EVENTS, type AutomationRequest, type AutomationResult, type SendValue } from "./automation-setup";
import { WEBHOOK_EVENTS, type WebhookEvent } from "./webhooks";

/** The words shown for a wrong call. */
export const USAGE = `Usage: node docker/automation-setup.mjs --admin <email> [--name n8n] [--check] [--rotate]
  [--workspace <id>] [--workspace-name <name>] [--webhook-url https://…] [--events a,b]
--check sends a test value with the Feed Key made now, or with the one in ZIFFR_FEED_KEY (or piped in), and removes it again.
--rotate replaces the Feed Key (and the Webhook's secret).
The Webhook address may be given in ZIFFR_WEBHOOK_URL instead of --webhook-url.`;

/** A wrong call: exit 2 with the usage. */
export class Usage extends Error {}

/** Reads the arguments. */
export function parseArgs(args: string[]): AutomationRequest & { check: boolean } {
  const values: Record<string, string> = {};
  const flags = new Set<string>();
  const valued = ["--admin", "--name", "--workspace", "--workspace-name", "--webhook-url", "--events"];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--check" || a === "--rotate") flags.add(a);
    else if (valued.includes(a)) {
      const v = args[++i];
      if (a in values || v === undefined || v.startsWith("--")) throw new Usage(`${a} needs one value.`);
      values[a] = v;
    } else throw new Usage(`Unknown argument ${a}.`);
  }
  if (!values["--admin"]) throw new Usage("--admin <email> is needed.");
  const name = (values["--name"] ?? "n8n").trim().slice(0, 80);
  if (!name) throw new Usage("--name must not be empty.");
  const events = values["--events"]?.split(",").map((e) => e.trim());
  if (events?.some((e) => !WEBHOOK_EVENTS.includes(e as WebhookEvent))) throw new Usage(`--events takes: ${WEBHOOK_EVENTS.join(", ")} (default ${TEMPLATE_EVENTS.join(", ")}).`);
  return {
    admin: values["--admin"], name, workspaceId: values["--workspace"], workspaceName: values["--workspace-name"],
    webhookUrl: values["--webhook-url"] ?? (process.env.ZIFFR_WEBHOOK_URL?.trim() || undefined), events: events as WebhookEvent[] | undefined,
    check: flags.has("--check"), rotate: flags.has("--rotate"),
  };
}

// Over HTTP to the app in this container, so the check covers the running app, not only the database.
const sendOverHttp: SendValue = async (secret, item) => {
  const base = `http://127.0.0.1:${process.env.PORT ?? 3000}`;
  const res = await fetch(`${base}/api/v1/feed/observations`, {
    method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
    body: JSON.stringify({ items: [item] }), signal: AbortSignal.timeout(30_000),
  });
  const body = (await res.json().catch(() => null)) as { results?: { status: string; message?: string }[]; error?: { message?: string } } | null;
  return body?.results?.[0] ?? { status: "refused", message: body?.error?.message ?? `HTTP ${res.status}` };
};

async function piped(): Promise<string> {
  if (process.stdin.isTTY) return "";
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  return text.trim();
}

/** Runs the command and returns the exit code; `print` gets the one JSON line. */
export async function run(args: string[], print: (line: string) => void, send: SendValue = sendOverHttp): Promise<number> {
  const req = parseArgs(args);
  const out: AutomationResult = {};
  try {
    const actor = await setUpAutomation(req, out);
    if (req.check) {
      const secret = out.feedKey ?? (process.env.ZIFFR_FEED_KEY?.trim() || (await piped()));
      out.check = secret
        ? await checkFeedKey(actor, out.feed!.id, secret, send)
        : { ok: false, error: "The key is not stored: give it in ZIFFR_FEED_KEY, pipe it in, or add --rotate." };
    }
  } finally {
    if (Object.keys(out).length) print(JSON.stringify(out));
  }
  return out.check && !out.check.ok ? 1 : 0;
}

// `docker compose exec` skips the image's entrypoint, so the settings docker/init.mjs wrote are loaded by running through it once.
function throughEntrypoint(): number | null {
  const entry = "/app/docker/entrypoint.sh";
  if (process.env.SUPABASE_URL || !existsSync(entry)) return null;
  const child = spawnSync(entry, [process.execPath, fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: "inherit" });
  return child.status ?? 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const done = throughEntrypoint();
  if (done !== null) process.exit(done);
  run(process.argv.slice(2), (line) => console.log(line)).then(
    (code) => process.exit(code),
    (e) => {
      console.error(e instanceof Usage ? `${e.message}\n${USAGE}` : (e as Error).message);
      process.exit(e instanceof Usage ? 2 : 1);
    },
  );
}
