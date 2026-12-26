// The screens made for building, which a phone says are easier on a larger screen (spec 0055, ticket 4; GLOSSARY:
// Screen Link): why, and what a Screen Link calls each. Pure: no database. This is also the only list of addresses a
// Screen Link may point to, so a browser can never choose where an emailed link leads: each pattern matches a whole
// path of this Ziffr and nothing else (no host, no other query, no fragment).

/** One screen made for a larger screen: the paths it has, what a message calls it, and why it is easier there. */
export type DesktopScreen = { path: RegExp; name: string; why: string };

const ID = "[1-9][0-9]{0,8}";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const screen = (path: string, name: string, why: string): DesktopScreen => ({ path: new RegExp(`^${path}$`), name, why });

/** Every screen made for a larger screen. The web app's route-tiers.test.ts holds it to the Desktop-first pages of the
 * Route Tiers, so neither list changes alone. */
export const DESKTOP_SCREENS: readonly DesktopScreen[] = [
  screen(`/dashboards/${ID}`, "a dashboard", "Dashboards are laid out with a mouse or a trackpad."),
  screen(`/workflows(\\?id=${ID}|/${ID})?`, "Workflows", "A Workflow has many settings that need room."),
  screen("/connectors/who-gets-what", "Connections", "Connecting other tools means copying addresses, keys and settings between them."),
  screen("/settings/starter-kits", "Starter Kits", "Installing a Starter Kit starts with a look at everything it adds."),
  screen("/settings/starter-kits/new", "Create a Starter Kit", "A Starter Kit is picked from many dashboards, decks and Metrics, which needs room."),
  screen(`/settings/starter-kits/drafts/${UUID}(/(about|questions|preview|publish(/send)?))?`, "a Starter Kit Draft", "A Starter Kit is put together from many things, which needs room."),
  screen("/settings/library/playground", "the Playground", "A View Design is written beside its drawing, which needs room."),
  screen("/installation(/((users|workspaces)(/[^/?#]+(/delete)?)?|health|feature-access|announcements|audit|connections|messaging-limits|trials|usage|feedback|deletions|security/(administrators|second-factor|keys|practice)))?", "the Installation settings", "They are long, with addresses and keys to copy in."),
  screen("/paste-values", "Paste values", "Pasting values copies cells from a spreadsheet, which is done on a computer."),
  screen("/metrics/new/from-file", "Create Metrics from a file", "Creating many Metrics from a Metric File is done on a computer, where you can prepare the file."),
  screen("/decks/own-powerpoint", "your own PowerPoint files", "The file you upload is usually on a computer."),
  screen(`/decks/own-powerpoint/${UUID}`, "where the figures of your PowerPoint go", "Each number of the file is matched to a Metric, which needs room."),
  screen(`/decks/own-powerpoint/${UUID}/check`, "the check of your filled PowerPoint", "Old and new figures are compared side by side, which needs room."),
  screen("/analyze", "Analyze", "Metrics are dragged onto a canvas, which works best with a mouse or a trackpad."),
  screen(`/welcome/import(/${UUID})?`, "the import of a Workspace Export", "The file you downloaded from another Ziffr is usually on a computer."),
];

/** The screen made for a larger screen at this path, or null. The path may come from a browser: anything else is null. */
export function desktopScreen(path: unknown): DesktopScreen | null {
  if (typeof path !== "string" || path.length > 80) return null;
  return DESKTOP_SCREENS.find((s) => s.path.test(path)) ?? null;
}
