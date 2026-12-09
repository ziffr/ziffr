// Refreshes content/disposable-domains.txt from the community list (disposable-email-domains, CC0). The service never fetches it
// at run time: it reads the committed file, so a change is a reviewed commit. Run: `pnpm --filter @ziffr/agent build:disposable`.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const URL_LIST = "https://raw.githubusercontent.com/disposable-email-domains/disposable-email-domains/main/disposable_email_blocklist.conf";
const out = join(dirname(fileURLToPath(import.meta.url)), "../content/disposable-domains.txt");

const res = await fetch(URL_LIST, { signal: AbortSignal.timeout(30_000) });
if (!res.ok) throw new Error(`Download failed: ${res.status}`);
const domains = [...new Set((await res.text()).split("\n").map((l) => l.trim().toLowerCase()).filter((l) => /^[a-z0-9.-]+\.[a-z0-9-]+$/.test(l)))].sort();
// A list far smaller than the real one (about 4,000 to 5,000 domains) means a broken download: keep the old file.
if (domains.length < 1000) throw new Error(`Only ${domains.length} domains: refusing to overwrite the list`);
writeFileSync(out, `${domains.join("\n")}\n`);
console.log(`${domains.length} domains written to content/disposable-domains.txt (source: ${URL_LIST})`);
