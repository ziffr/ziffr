// Says which of Ziffr's own Starter Kits in packs/ differ from what the Marketplace publishes (spec 0143): a kit that is
// not published in the version packs/ holds, or whose published file is not the same bytes. Exits 1 then. It only reads,
// with plain GETs and nothing of an Installation; the answer is compared, never run. Each version read counts as one
// download on the Marketplace, so it runs when packs/ changes and once a week, not on every pull request.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const base = (process.env.MARKETPLACE_URL ?? "https://marketplace.ziffr.net").replace(/\/+$/, "");
const ID = /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9][a-z0-9-]{0,59}$/;
const VERSION = /^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$/;

const differs = [];
const files = readdirSync(join(root, "packs")).filter((f) => f.endsWith(".pack.json")).sort();
for (const name of files) {
  const file = readFileSync(join(root, "packs", name), "utf8");
  const { id, version } = JSON.parse(file);
  if (!ID.test(id) || !VERSION.test(version)) throw new Error(`packs/${name}: no id and version.`);
  const answer = await fetch(`${base}/v1/packs/${id}/versions/${version}`, { signal: AbortSignal.timeout(20_000), redirect: "error" });
  if (answer.status === 404) differs.push(`${id} ${version}: not published`);
  else if (!answer.ok) throw new Error(`${id} ${version}: the Marketplace answered ${answer.status}.`);
  else if ((await answer.json()).file !== file) differs.push(`${id} ${version}: the published file is another one; raise the version and publish it`);
}
for (const line of differs) console.log(process.env.GITHUB_ACTIONS ? `::error::${line}` : line);
console.log(differs.length ? `${differs.length} of ${files.length} Starter Kits differ from ${base}.` : `All ${files.length} Starter Kits are published as they are in packs/.`);
process.exitCode = differs.length ? 1 : 0;
