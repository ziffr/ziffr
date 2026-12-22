// The Installation Settings of Scheduled Exports (GLOSSARY: Scheduled Export; spec 0132, ticket #3515): whether files may be
// pushed out, how long an Export Run's files are kept, how large one file may be and which private hosts a destination may
// name. Pure: the callers give the settings in effect (settingsInEffect). The runs and destinations read them (#3516, #3518).

/** A whole number with its range and its default. */
export type ExportNumber = { name: string; min: number; max: number; default: number };

/** Hours an Export Run's files are kept. */
export const EXPORT_KEEP_HOURS: ExportNumber = { name: "ZIFFR_EXPORT_KEEP_HOURS", min: 1, max: 720, default: 48 };
/** The largest file an Export Run writes, in MB. */
export const EXPORT_MAX_MB: ExportNumber = { name: "ZIFFR_EXPORT_MAX_MB", min: 1, max: 500, default: 50 };
const MOST_HOSTS = 20;
const HOST = /^(?=[a-z0-9_.-]{1,253}$)[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?(\.[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?)*$/i;

type Settings = Readonly<Record<string, string | undefined>>;

const inRange = (n: ExportNumber, v: string) => /^\d{1,6}$/.test(v) && Number(v) >= n.min && Number(v) <= n.max;

/** What is wrong with a number typed on the page, or null. */
export function exportNumberProblem(n: ExportNumber, v: string): string | null {
  return inRange(n, v.trim()) ? null : `Give a whole number from ${n.min} to ${n.max}.`;
}

/** The number in effect: a value outside the range, as only the server can set one, gives the default. */
export function exportNumber(n: ExportNumber, settings: Settings): number {
  const v = settings[n.name]?.trim() ?? "";
  return inRange(n, v) ? Number(v) : n.default;
}

/** Whether Scheduled Exports may push files to storage: unless switched off; anything but "true" or nothing is off. */
export function exportPushAllowed(settings: Settings): boolean {
  const v = settings.ZIFFR_EXPORT_PUSH?.trim();
  return !v || v === "true";
}

const hostList = (v: string) => v.split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);

/** What is wrong with a list of private hosts, or null: exact host names, no address ranges, ports or wildcards. */
export function exportHostsProblem(v: string): string | null {
  const hosts = hostList(v);
  if (hosts.length > MOST_HOSTS) return `Name at most ${MOST_HOSTS} hosts.`;
  return hosts.every((h) => HOST.test(h)) ? null : "Give exact host names separated by commas, such as minio.internal: no scheme, port, path or wildcard.";
}

/** The private hosts a destination may name; entries that are not plain host names are left out. */
export function exportPrivateHosts(settings: Settings): string[] {
  return hostList(settings.ZIFFR_EXPORT_PRIVATE_HOSTS ?? "").filter((h) => HOST.test(h)).slice(0, MOST_HOSTS);
}
