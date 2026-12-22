// The name a browser tab shows (GLOSSARY: Installation): "Ziffr" on the production address, and "Ziffr Admin", "Ziffr
// Demo", "Ziffr Next" or "Ziffr Dev" where Ziffr runs its own other addresses, so someone with several tabs open can tell
// them apart. Pure: it reads only the host name, so it needs no setting on any server. A Ziffr that someone else hosts is
// never at one of these names and keeps "Ziffr".

const NAMES: Record<string, string> = { admin: "Ziffr Admin", demo: "Ziffr Demo", next: "Ziffr Next", dev: "Ziffr Dev" };

/** The tab name for a request's host (port allowed) and whether it reached the Installation's Admin Address. */
export function environmentName(host: string | null | undefined, atAdmin = false): string {
  if (atAdmin) return NAMES.admin;
  const name = String(host ?? "").split(",")[0].trim().toLowerCase().replace(/:\d{1,5}$/, "").replace(/\.+$/, "");
  const m = /^([a-z0-9-]+)\.ziffr\.net$/.exec(name);
  return (m && Object.hasOwn(NAMES, m[1]) ? NAMES[m[1]] : null) ?? "Ziffr";
}
