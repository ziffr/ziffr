// Whether a node of a flow is a Code node Ziffr itself ships (spec 0142; GLOSSARY: Automation Template, Starter Kit), so
// that a Starter Kit built from an unchanged template is not warned about for Ziffr's own code. Pure: no Node, no network.
// Security: the flow is untrusted. Nothing it says about itself (name, notes, id) is read. The code must be byte for byte
// one of the shipped ones, and the node must hold nothing else that decides how it runs (only the keys listed below); anything else is warned about as
// any code. A shipped Code node calls no address itself (a test says so): where data goes is decided by the other nodes,
// which the flow report reads as always.
import { SHIPPED_CODE } from "./ziffr-template-code.js";

const PRIMES: number[] = [];
for (let n = 2; PRIMES.length < 64; n++) if (PRIMES.every((p) => n % p)) PRIMES.push(n);
const fraction = (x: number) => ((x % 1) * 2 ** 32) >>> 0;
const rotate = (x: number, by: number) => (x >>> by) | (x << (32 - by));

/** SHA-256 of a text, as hex. Written out because the flow report answers at once and runs in a browser too, where the
 * built-in digest only answers later. */
export function sha256Hex(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const blocks = new DataView(new ArrayBuffer(Math.ceil((bytes.length + 9) / 64) * 64));
  new Uint8Array(blocks.buffer).set(bytes);
  blocks.setUint8(bytes.length, 0x80);
  blocks.setUint32(blocks.byteLength - 8, Math.floor(bytes.length / 2 ** 29));
  blocks.setUint32(blocks.byteLength - 4, (bytes.length * 8) >>> 0);
  const k = PRIMES.map((p) => fraction(Math.cbrt(p)));
  const state = PRIMES.slice(0, 8).map((p) => fraction(Math.sqrt(p)));
  const w = new Array<number>(64);
  for (let at = 0; at < blocks.byteLength; at += 64) {
    for (let i = 0; i < 64; i++) {
      if (i < 16) w[i] = blocks.getUint32(at + i * 4);
      else {
        const x = w[i - 15]!;
        const y = w[i - 2]!;
        w[i] = (w[i - 16]! + (rotate(x, 7) ^ rotate(x, 18) ^ (x >>> 3)) + w[i - 7]! + (rotate(y, 17) ^ rotate(y, 19) ^ (y >>> 10))) | 0;
      }
    }
    let [a, b, c, d, e, f, g, h] = state as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const one = (h + (rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25)) + ((e & f) ^ (~e & g)) + k[i]! + w[i]!) | 0;
      const two = ((rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [h, g, f, e, d, c, b, a] = [g, f, e, (d + one) | 0, c, b, a, (one + two) | 0];
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => (state[i] = (state[i]! + v) | 0));
  }
  return state.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
}

/** All a shipped node may hold. An allow list, so that any setting that decides how it runs (switched off, what happens
 * on an error, retries, run once) is warned about, also one n8n adds later. */
const NODE_KEYS = new Set(["id", "name", "type", "typeVersion", "position", "parameters", "notes", "notesInFlow"]);

/** Whether a node is one of Ziffr's own Code nodes, unchanged: the same code, the version the templates use, and no
 * other setting. */
export function isZiffrCode(node: Record<string, unknown>): boolean {
  const p = node.parameters;
  if (node.type !== "n8n-nodes-base.code" || node.typeVersion !== 2 || !p || typeof p !== "object" || !Object.keys(node).every((key) => NODE_KEYS.has(key))) return false;
  const { jsCode } = p as { jsCode?: unknown };
  return Object.keys(p).join() === "jsCode" && typeof jsCode === "string" && SHIPPED_CODE.has(sha256Hex(jsCode));
}
