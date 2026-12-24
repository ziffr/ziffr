// The App Looks of a checked Pack as they would be saved (GLOSSARY: App Look, Pack; spec 0121, ticket #3230). The MIT
// checks hold a look to its shape only; whether its values may be used and its text can be read is the app's own
// validator, the same as for an upload. A look that fails is left out with the reason; the rest of the Pack is not.
import { AppLookRefused, checkAppLook, refusalText } from "./app-look-choice";
import type { AppLook } from "./app-look";
import type { Pack } from "./pack";

/** A look of a Pack that passed, with the name the Pack gives it. */
export type StoredPackLook = { key: string; name: string; look: AppLook };
/** A look of a Pack that is left out, and why. The reason holds untrusted text: show it as text only. */
export type RefusedPackLook = { key: string; name: string; reason: string };

const NOTHING = "this look changes nothing: set at least one value";
const reasonOf = (e: unknown) => (e instanceof AppLookRefused ? e.refusals.slice(0, 3).map(refusalText).join("; ") : "it could not be read");

/** Every look of a checked Pack, parted into those that may be saved and those that are left out. */
export function packLooks(pack: Pack): { looks: StoredPackLook[]; refused: RefusedPackLook[] } {
  const looks: StoredPackLook[] = [];
  const refused: RefusedPackLook[] = [];
  for (const { key, name, look } of pack.contents.looks ?? []) {
    try {
      const clean = checkAppLook(look);
      if (Object.keys(clean.light).length || Object.keys(clean.dark).length) looks.push({ key, name: name.trim(), look: clean });
      else refused.push({ key, name, reason: NOTHING });
    } catch (e) {
      refused.push({ key, name, reason: reasonOf(e) });
    }
  }
  return { looks, refused };
}
