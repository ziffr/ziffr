// The trail every page shows above its title: the path from the root, one step per address segment (GLOSSARY: Route Tier
// names the same pages). One pure function so the whole app draws the same trail; no page makes its own.
import { ROUTE_LAYOUTS, ROUTE_TIERS } from "@/lib/route-tiers";

/** One step of the trail: its words, and where it leads (null when no page lives at that address, or it is the page that is open). */
export type Step = { label: string; href: string | null };

// Words where the address segment is not the plain words of the page.
const WORDS: Record<string, string> = {
  new: "New metric",
  "from-file": "From a file",
  "from-starter-kit": "From a Starter Kit",
  "connect-github": "Connect GitHub",
  "connect-google-sheet": "Connect Google Sheet",
  "connect-excel": "Connect Excel",
  "starter-kits": "Starter Kits",
  "your-webhooks": "Your webhooks",
  "own-powerpoint": "Own PowerPoint",
  "coming-in": "Coming in",
  send: "Send values with a Feed",
  feeds: "Feeds",
  "going-out": "Going out",
  "who-gets-what": "Who gets what",
  "make-room": "Make room",
  "form-links": "Form links",
  "release-lists": "Release Lists",
  organisation: "Organisation",
  "paste-values": "Paste values",
};

// Addresses whose last segment means something else than the word above says.
const AT: Record<string, string> = {
  "/installation/start": "Start-up",
  "/developer-tools/packs": "Starter Kits",
  "/hierarchies/new": "New Hierarchy",
  "/hierarchies/values": "Send values from a file",
  "/connectors/going-out/exports": "Scheduled Exports",
  "/connectors/going-out/exports/new": "New Scheduled Export",
  "/server/connect": "Connect",
  "/server/logs": "Logs",
  "/server/backups": "Backups",
  "/server/settings": "Updates and export",
  "/server/access": "Access",
};

const split = (r: string) => r.split("/").slice(1);
const fits = (p: string[], segments: string[]) => p.length === segments.length && p.every((s, i) => s.startsWith("[") || s === segments[i]);
const PATTERNS = Object.keys(ROUTE_TIERS).map(split);
// A route that only sends the person on is no step worth opening.
const REDIRECTS = Object.entries(ROUTE_LAYOUTS).filter(([, l]) => l === "redirect").map(([r]) => split(r));

/** Whether a page lives at exactly these segments (a `[param]` in the route table matches any one segment) and shows something itself. Pure. */
function isPage(segments: string[]): boolean {
  return PATTERNS.some((p) => fits(p, segments)) && !REDIRECTS.some((p) => fits(p, segments));
}

/** Whether the page at these segments takes a name from the address (an id or slug): a fixed page of the same address wins. Pure. */
function isNamed(segments: string[]): boolean {
  const matching = PATTERNS.filter((p) => fits(p, segments));
  return matching.length > 0 && matching.every((p) => p[segments.length - 1].startsWith("["));
}

function humanise(segment: string): string {
  const text = decodeURIComponent(segment).replace(/[-_]+/g, " ").trim();
  return text ? text[0].toUpperCase() + text.slice(1) : segment;
}

/** The sidebar's own tree, which decides where a page sits: the Workspace rows, the Settings list's groups and the person's own pages (`yours`, the list of Your settings). */
export type Nav = { workspace: { href: string; label: string }[]; settings: { label: string; links: { href: string; label: string }[] }[]; yours?: { href: string; label: string }[] };

const pathOf = (href: string) => href.split("#")[0];
const under = (path: string, href: string) => path === pathOf(href) || path.startsWith(pathOf(href) + "/");

/** Where the sidebar puts the page at `pathname`: the steps down to its row, and how many address segments those steps stand for. The longest matching row wins; a Workspace row beats the same page in the Settings list. Null for a page the sidebar does not list. Pure. */
function placed(pathname: string, nav: Nav): { steps: Step[]; used: number } | null {
  // The person's own pages are not the Workspace's, though their addresses also begin with /settings. "Your settings" opens
  // its first page; on that page it is no link, so Back does not lead to where the person already is.
  const own = nav.yours?.find((l) => under(pathname, l.href));
  if (own) {
    const first = pathOf(nav.yours![0].href);
    return { steps: [{ label: "Your settings", href: pathname === first ? null : first }, { label: own.label, href: pathOf(own.href) }], used: pathOf(own.href).split("/").filter(Boolean).length };
  }
  const best: { len: number; steps: Step[] }[] = [];
  const rows = nav.workspace.filter((l) => l.label !== "Settings");
  for (const l of rows) if (under(pathname, l.href)) best.push({ len: pathOf(l.href).length + 1, steps: [{ label: "Workspace", href: null }, { label: l.label, href: pathOf(l.href) }] });
  for (const g of nav.settings) for (const l of g.links) if (under(pathname, l.href)) {
    best.push({ len: pathOf(l.href).length, steps: [{ label: "Workspace", href: null }, { label: "Settings", href: "/settings/workspace" }, ...(g.label === "Workspace" ? [] : [{ label: g.label, href: null }]), { label: l.label, href: pathOf(l.href) }] });
  }
  if (best.length) {
    const top = best.sort((x, y) => y.len - x.len)[0];
    const href = top.steps[top.steps.length - 1].href!;
    return { steps: top.steps, used: href.split("/").filter(Boolean).length };
  }
  // Starter Kits has a sidebar entry of its own, so where no list shows it, it stands right under Ziffr.
  if (under(pathname, "/settings/starter-kits")) return { steps: [{ label: "Starter Kits", href: "/settings/starter-kits" }], used: 2 };
  // A Settings page the list does not show (Plan and billing, Access Keys): still under Workspace > Settings.
  if (pathname.startsWith("/settings/")) return { steps: [{ label: "Workspace", href: null }, { label: "Settings", href: "/settings/workspace" }], used: 1 };
  return null;
}

/** The steps from the root ("Ziffr") to the page at `pathname`, following where the sidebar puts it (`nav`), then the address for what lies below; `names` holds the real names pages have told us (by address), used for steps that are an id or slug. The root page has no trail. Pure. */
export function trailFor(pathname: string, names: Record<string, string> = {}, nav?: Nav): Step[] {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 0) return [];
  const steps: Step[] = [{ label: "Ziffr", href: "/" }];
  const from = nav ? placed(pathname, nav) : null;
  if (from) steps.push(...from.steps);
  segments.forEach((segment, i) => {
    if (from && i < from.used) return;
    // A Starter Kit's page stands right under the list: "kit" and the publisher in its address are no pages.
    const kit = segments[0] === "settings" && segments[1] === "starter-kits" && segments[2] === "kit" && segments.length === 5;
    if (kit && (i === 2 || i === 3)) return;
    // The same for an installed kit's page: "installed" is no page, and its name is told by the page.
    const own = segments[0] === "settings" && segments[1] === "starter-kits" && segments[2] === "installed" && segments.length === 4;
    if (own && i === 2) return;
    const upTo = segments.slice(0, i + 1);
    const address = `/${upTo.join("/")}`;
    const last = i === segments.length - 1;
    // A page with a fixed address has a fixed name: a layout above it (Connections) tells its own title for every address below, which must not rename the page. Only a name taken from the address (a deck, a Metric) is told by the page.
    const label = AT[address] ?? (isNamed(upTo) || ((kit || own) && last) ? (names[address] ?? (last ? "…" : "Details")) : (WORDS[segment] ?? humanise(segment)));
    steps.push({ label, href: last || !isPage(upTo) ? null : address });
  });
  // The page that is open is the end of the trail and never a link, even where the sidebar row is the page itself.
  steps[steps.length - 1] = { ...steps[steps.length - 1], href: null };
  return steps;
}

/** Where Back goes when there is no earlier page in this visit: the nearest step above that is a page. Pure. */
export function parentOf(pathname: string, nav?: Nav): string {
  const steps = trailFor(pathname, {}, nav);
  for (let i = steps.length - 2; i >= 0; i--) if (steps[i].href) return steps[i].href!;
  return "/";
}
