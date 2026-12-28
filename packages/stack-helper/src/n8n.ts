// The few calls of n8n's public API the stack helper makes (spec 0142, ticket #3812; GLOSSARY: Automation). Everything
// that comes back is data written by whoever used that n8n, never instructions.
import type { Workflow } from "./automation.js";
import { send } from "./net.js";
import type { Target } from "./settings.js";

/** A workflow as n8n gives it. */
export type LiveWorkflow = Workflow & { id: string; active: boolean; isArchived?: boolean; versionId?: string; activeVersionId?: string | null };

/** A credential as n8n lists it: never its data. */
export type CredentialRef = { id: string; name: string; type: string };

/** n8n refused a request. */
export class N8nError extends Error {
  /** Keeps the status, so a caller can tell a missing workflow from a refusal. */
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** An id of n8n as it may go into a path. */
export function assertId(id: string): string {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error("That is not an id of n8n.");
  return id;
}

/** n8n's public API on one target, with the target's key. */
export function n8n(target: Target) {
  if (!target.n8nUrl || !target.n8nApiKey) throw new Error(`The target "${target.name}" has no n8n in the helper's settings.`);
  const n8nUrl: string = target.n8nUrl;
  const n8nApiKey: string = target.n8nApiKey;
  /** `quiet` keeps n8n's words out of the error, for requests whose body holds secrets: n8n may quote them back. */
  async function call<T>(method: string, path: string, body?: unknown, quiet = false): Promise<T> {
    const { status, text } = await send(`${n8nUrl}/api/v1${path}`, {
      method,
      headers: { "X-N8N-API-KEY": n8nApiKey, accept: "application/json", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    if (status < 200 || status >= 300) {
      const message = (json as { message?: unknown } | undefined)?.message;
      const said = !quiet && typeof message === "string" ? ` n8n said: ${JSON.stringify(message.slice(0, 200))}` : "";
      const hint = status === 401 ? " Check the n8n API key in the helper's settings." : "";
      throw new N8nError(status, `n8n of "${target.name}" answered ${status} to ${method} ${path.split("?")[0]}.${hint}${said}`);
    }
    if (json === undefined) throw new Error(`n8n of "${target.name}" did not answer with JSON. Check its address in the helper's settings.`);
    return json as T;
  }

  async function all<T>(path: string): Promise<T[]> {
    const rows: T[] = [];
    let cursor: string | null | undefined;
    for (let page = 0; page < 20; page++) {
      const answer: { data: T[]; nextCursor?: string | null } = await call("GET", `${path}?limit=250${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      rows.push(...answer.data);
      cursor = answer.nextCursor;
      if (!cursor) break;
    }
    return rows;
  }

  return {
    workflows: () => all<LiveWorkflow>("/workflows"),
    workflow: (id: string) => call<LiveWorkflow>("GET", `/workflows/${assertId(id)}`),
    create: (body: unknown) => call<LiveWorkflow>("POST", "/workflows", body),
    update: (id: string, body: unknown) => call<LiveWorkflow>("PUT", `/workflows/${assertId(id)}`, body),
    activate: (id: string) => call<LiveWorkflow>("POST", `/workflows/${assertId(id)}/activate`),
    deactivate: (id: string) => call<LiveWorkflow>("POST", `/workflows/${assertId(id)}/deactivate`),
    credentials: async (): Promise<CredentialRef[]> => (await all<CredentialRef>("/credentials")).map((c) => ({ id: c.id, name: c.name, type: c.type })),
    credentialSchema: (type: string) => {
      if (!/^[A-Za-z0-9]{1,100}$/.test(type)) throw new Error("That is not a credential type.");
      return call<{ properties?: Record<string, { type?: string; enum?: string[] }>; required?: string[] }>("GET", `/credentials/schema/${type}`);
    },
    createCredential: async (body: { name: string; type: string; data: Record<string, unknown> }): Promise<CredentialRef> => {
      const made = await call<CredentialRef>("POST", "/credentials", body, true);
      return { id: made.id, name: made.name, type: made.type };
    },
    deleteCredential: async (id: string): Promise<void> => {
      await call("DELETE", `/credentials/${assertId(id)}`, undefined, true);
    },
  };
}

/** The calls of one target. */
export type N8n = ReturnType<typeof n8n>;
