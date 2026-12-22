// Writing one file to an SFTP server (GLOSSARY: Scheduled Export; spec 0132, ticket #3519; ADR 0023), with the maintained
// `ssh2` library, loaded only when used.
// SECURITY: the outbound guard (ADR 0007) is applied here: the name is looked up once, every address it has must be public
// unless the Installation names the exact host, and the connection goes to a checked address (no rebinding). The server's
// host key is pinned: the login is sent only after the key matched the fingerprint a person confirmed. Only the login given
// here is used: no agent, no key file, nothing from ~/.ssh or the environment. What the server sends is bounded in size and
// time, and none of it is passed on or logged; a failure is one of the fixed problems below. Nothing is listed or deleted.
import { createHash, randomBytes } from "node:crypto";
import { connect, isIP, type Socket } from "node:net";
import type { SFTPWrapper } from "ssh2";
import { mailHostResolver, privateAddress } from "./mail-hosts";
import { OUTBOUND_TIMEOUT_MS, UPLOAD_MAX_MS } from "./outbound-request";
import { refuseWayOutInShowcaseOnly } from "./showcase-switch";

/** Where and with what a file is written. `hostKey` is the confirmed fingerprint; without one nothing is sent. */
export type SftpTarget = {
  host: string;
  port: number;
  user: string;
  password?: string;
  privateKey?: string;
  passphrase?: string;
  hostKey: string | null;
  hostKeyType: string | null;
};

/** A server's host key: the fingerprint as OpenSSH writes it (`SHA256:…`) and the key's type. */
export type HostKey = { fingerprint: string; type: string };

/** Why a file did not arrive. */
export type SftpProblem = "unreachable" | "sftp_login" | "sftp_write" | "sftp_host_key" | "sftp_unconfirmed";

/** Each problem in words that say what to do and nothing about the server's network. */
export const SFTP_PROBLEM_WORDS: Record<Exclude<SftpProblem, "unreachable">, string> = {
  sftp_login: "The SFTP server refused the login. Check the user name and the password or private key.",
  sftp_write: "The SFTP server did not let Ziffr write. Check that the login may make folders, create files and rename them in this folder.",
  sftp_host_key: "The host key of the SFTP server has changed, so Ziffr sent nothing. This can mean that somebody else is answering in its place. Ask who runs the server; if the change is expected, save the destination again, test the connection and confirm the new key.",
  sftp_unconfirmed: "The host key of the SFTP server has not been confirmed, so Ziffr sends nothing. Test the connection and confirm the fingerprint.",
};

const CHUNK = 32_768;
const AT_ONCE = 16;
/** What a server may send in one connection, besides its short answer to each piece written. */
const MOST_FROM_SERVER = 1024 * 1024;
/** The most bcrypt rounds a private key's passphrase may ask for; more would hold up the whole server while it is opened. */
const MOST_KDF_ROUNDS = 200;
const RSA = ["rsa-sha2-512", "rsa-sha2-256", "ssh-rsa"];

/** The fingerprint of a host key as OpenSSH writes it. */
export const hostKeyFingerprint = (key: Buffer): string => `SHA256:${createHash("sha256").update(key).digest("base64").replace(/=+$/, "")}`;

const keyType = (key: Buffer): string => (key.length < 4 ? "" : key.subarray(4, 4 + Math.min(key.readUInt32BE(0), 100)).toString("latin1"));

/** The bcrypt rounds an OpenSSH private key names, 0 for every other key. */
function kdfRounds(key: string): number {
  const body = /-----BEGIN OPENSSH PRIVATE KEY-----([\s\S]*?)-----END/.exec(key)?.[1];
  if (!body) return 0;
  const data = Buffer.from(body, "base64");
  let at = "openssh-key-v1\0".length;
  const next = () => {
    const length = data.readUInt32BE(at);
    const found = data.subarray(at + 4, at + 4 + length);
    at += 4 + length;
    return found;
  };
  try {
    next(); // cipher
    if (next().toString("latin1") !== "bcrypt") return 0;
    const options = next();
    return options.readUInt32BE(4 + options.readUInt32BE(0));
  } catch {
    return Infinity;
  }
}

/** What is wrong with a private key and its passphrase, in words for the person, or null. */
export async function privateKeyProblem(key: string, passphrase?: string): Promise<string | null> {
  if (kdfRounds(key) > MOST_KDF_ROUNDS) return `Ziffr does not open a private key with more than ${MOST_KDF_ROUNDS} passphrase rounds. Make one with ssh-keygen -a 100.`;
  const { utils } = (await import("ssh2")).default;
  const parsed = utils.parseKey(key, passphrase);
  const first = Array.isArray(parsed) ? parsed[0] : parsed;
  return first instanceof Error || !first?.isPrivateKey()
    ? "That private key could not be read. Give it whole, in OpenSSH or PEM form, with its passphrase if it has one."
    : null;
}

/** The addresses to connect to, all checked: none when the name has none or any of them is refused. */
async function checkedAddresses(host: string, privateHosts: readonly string[]): Promise<string[]> {
  const found = isIP(host) ? [host] : (await mailHostResolver.lookup(host)).map((a) => a.address);
  if (!privateHosts.includes(host) && found.some((a) => privateAddress(a))) return [];
  return found.slice(0, 4);
}

function open(address: string, port: number): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const sock = connect({ host: address, port });
    sock.setTimeout(OUTBOUND_TIMEOUT_MS, () => sock.destroy(new Error("idle")));
    sock.once("error", reject);
    sock.once("connect", () => resolve(sock));
  });
}

type Outcome<T> = { done: T } | { problem: SftpProblem | "time"; seen?: HostKey };

/** One connection: looked up, checked, the host key judged, logged in, `act` run, closed. All of it ends after `ms` at the
 * latest, or at `until`. With `peek` the key is read and the connection ended before any login is sent. */
async function session<T>(target: SftpTarget, privateHosts: readonly string[], until: number, ms: number, peek: boolean, act: (sftp: SFTPWrapper) => Promise<T>, writes = 0): Promise<Outcome<T>> {
  // On a Showcase-only Installation nothing leaves.
  refuseWayOutInShowcaseOnly();
  const left = until - Date.now();
  if (left <= 0) return { problem: "time" };
  const { Client } = (await import("ssh2")).default;
  const client = new Client();
  let sock: Socket | undefined;
  let seen: HostKey | undefined;
  let over = false;
  let timer: NodeJS.Timeout | undefined;
  let fail: (e: Error & { level?: string }) => void = () => {};
  const failed = new Promise<never>((_, reject) => { fail = reject; });
  failed.catch(() => {});
  try {
    timer = setTimeout(() => { fail(new Error("deadline")); sock?.destroy(); }, Math.min(ms, left, UPLOAD_MAX_MS));
    const connected = (async () => {
      const addresses = await checkedAddresses(target.host, privateHosts);
      for (const [i, address] of addresses.entries()) {
        try {
          return await open(address, target.port);
        } catch (e) {
          if (i === addresses.length - 1) throw e;
        }
      }
      throw new Error("no address");
    })();
    // A lookup or connection that answers after the deadline is closed again.
    connected.then((s) => { if (over) s.destroy(); }, () => {});
    sock = await Promise.race([connected, failed]);
    const socket = sock;
    socket.on("error", (e) => fail(e));
    socket.on("close", () => fail(new Error("closed")));
    client.on("error", (e) => fail(e));
    client.on("close", () => fail(new Error("closed")));
    client.on("keyboard-interactive", (_n, _i, _l, prompts, answer) => answer(prompts.length === 1 && target.password !== undefined ? [target.password] : []));
    const ready = new Promise<SFTPWrapper>((resolve, reject) => {
      client.on("ready", () => client.sftp((e, sftp) => (e ? reject(e) : resolve(sftp))));
    });
    const type = peek ? null : target.hostKeyType;
    client.connect({
      sock: socket,
      username: target.user,
      ...(peek ? {} : target.privateKey !== undefined
        ? { privateKey: target.privateKey, ...(target.passphrase !== undefined ? { passphrase: target.passphrase } : {}) }
        : { password: target.password, tryKeyboard: true }),
      readyTimeout: Math.min(OUTBOUND_TIMEOUT_MS, ms),
      // Ask for the key of the pinned type, so that a server that adds another type does not look changed.
      ...(type ? { algorithms: { serverHostKey: (type === "ssh-rsa" ? RSA : [type]) as never } } : {}),
      hostVerifier: (key: Buffer) => {
        seen = { fingerprint: hostKeyFingerprint(key), type: keyType(key) };
        return !peek && seen.fingerprint === target.hostKey;
      },
    });
    let read = 0;
    socket.on("data", (c: Buffer) => {
      read += c.length;
      // Every piece written is answered, so the bound grows with what is sent (500 MB is some 16,000 answers).
      if (read > MOST_FROM_SERVER + Math.ceil(writes / CHUNK) * 256) { fail(new Error("too much")); socket.destroy(); }
    });
    const sftp = await Promise.race([ready, failed]);
    return { done: await Promise.race([act(sftp), failed]) };
  } catch (e) {
    const error = e as Error & { level?: string };
    if (seen && (peek || seen.fingerprint !== target.hostKey)) return { problem: "sftp_host_key", seen };
    // The server no longer offers a key of the pinned type.
    if (!seen && error.level === "handshake" && /host key/i.test(error.message)) return { problem: "sftp_host_key" };
    if (error.level === "client-authentication") return { problem: "sftp_login" };
    if (error instanceof WriteRefused) return { problem: "sftp_write" };
    // The timer may fire a few milliseconds early.
    return { problem: Date.now() >= until - 50 ? "time" : "unreachable" };
  } finally {
    over = true;
    clearTimeout(timer);
    client.end();
    sock?.destroy();
  }
}

/** The server answered a write, a folder or a rename with no. */
class WriteRefused extends Error {}

const step = <T = void>(run: (cb: (e: Error | null | undefined, v?: T) => void) => void): Promise<T> =>
  new Promise((resolve, reject) => run((e, v) => (e ? reject(new WriteRefused()) : resolve(v as T))));

/** Writes `body` under `path`; `flags` "wx" never overwrites. */
async function writeAt(sftp: SFTPWrapper, path: string, body: Buffer, flags: "w" | "wx"): Promise<void> {
  const handle = await step<Buffer>((cb) => sftp.open(path, flags, cb));
  let at = 0;
  const lane = async () => {
    while (at < body.length) {
      const from = at;
      const length = Math.min(CHUNK, body.length - from);
      at += length;
      await step((cb) => sftp.write(handle, body, from, length, from, cb));
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, lane));
  await step((cb) => sftp.close(handle, cb));
}

/** Makes each folder of a path; one that is already there answers with an error, which the write after it judges. */
async function folders(sftp: SFTPWrapper, path: string): Promise<void> {
  const parts = path.split("/").slice(0, -1);
  for (let i = 1; i <= parts.length; i += 1) {
    const dir = parts.slice(0, i).join("/");
    if (dir) await step((cb) => sftp.mkdir(dir, cb)).catch(() => {});
  }
}

const fileTime = (bytes: number) => OUTBOUND_TIMEOUT_MS + 5_000 + bytes / 100;

/** Reads the server's host key without logging in; "unreachable" or "time" when there is none to read. */
export async function readSftpHostKey(target: SftpTarget, privateHosts: readonly string[], until = Infinity): Promise<HostKey | "unreachable" | "time"> {
  const got = await session(target, privateHosts, until, OUTBOUND_TIMEOUT_MS, true, async () => {});
  if ("problem" in got) return got.seen ?? (got.problem === "time" ? "time" : "unreachable");
  return "unreachable";
}

/** Writes `body` to `path` (relative to the login's folder, or absolute), making its folders. Null when it arrived, else the
 * problem; "time" when `until` (ms since 1970) ended it. The file is written under a temporary name and renamed, so it is
 * never there half. A file of that name is never overwritten: one of the same size is from an earlier attempt and counts
 * as arrived. `overwrite` is for the object of Test connection only, which is written straight over. */
export async function putSftpFile(target: SftpTarget, path: string, body: string, privateHosts: readonly string[], until = Infinity, overwrite = false): Promise<SftpProblem | "time" | null> {
  if (!target.hostKey) return "sftp_unconfirmed";
  const bytes = Buffer.from(body, "utf8");
  const got = await session(target, privateHosts, until, fileTime(bytes.length), false, async (sftp) => {
    await folders(sftp, path);
    if (overwrite) return writeAt(sftp, path, bytes, "w");
    const there = await step<{ size: number }>((cb) => sftp.stat(path, cb)).catch(() => null);
    if (there) {
      if (there.size !== bytes.length) throw new WriteRefused();
      return;
    }
    const temporary = `${path}.part-${randomBytes(6).toString("hex")}`;
    await writeAt(sftp, temporary, bytes, "wx");
    // SFTP's rename refuses a name that is already there.
    await step((cb) => sftp.rename(temporary, path, cb));
  }, bytes.length);
  return "problem" in got ? got.problem : null;
}
