// The Pack format, ziffr.pack/1 (GLOSSARY: Pack): the format lives in @ziffr/pack (MIT), so a creator checks a file exactly as Ziffr does;
// this module holds a Pack to this Ziffr's version: an older Ziffr says which it needs.
import { PACK_ZIFFR_VERSION } from "./ziffr-version";
import { checkPack as check, checkPackValue as checkValue, type PackCheck } from "@ziffr/pack/pack";
import { isDescribedDeckTemplate } from "@ziffr/pack/described-deck-template";
import { MADE_DECKS_ON } from "./made-decks-on";

export * from "@ziffr/pack/pack";

/** While decks Ziffr makes are switched off (spec 0069), a Pack's Deck Templates that list Slide Types
 * (ziffr.deck-template/4) are checked with the rest and then left aside: nothing installs, lists or shows them, and the
 * Pack works as it does without them. */
function asSwitched(res: PackCheck): PackCheck {
  if (!res.ok) return res;
  // The format holds several Workspaces before anything can set them up: refused here, the one door every install,
  // update, preview and draft comes through, so none of them reads only the empty `contents`.
  if (res.pack.workspaces) return { ok: false, problems: [{ path: "workspaces", line: null, message: "This Starter Kit sets up several Workspaces. This Ziffr cannot install that yet." }] };
  if (MADE_DECKS_ON) return res;
  const decks = res.pack.contents.decks ?? [];
  const drawn = decks.filter((d) => !isDescribedDeckTemplate(d.template));
  if (drawn.length === decks.length) return res;
  const items = res.items - (decks.length - drawn.length);
  if (!items) return { ok: false, problems: [{ path: "contents.decks", line: null, message: "holds only Deck Templates this Ziffr does not use yet." }] };
  const contents = { ...res.pack.contents, decks: drawn };
  if (!drawn.length) delete (contents as { decks?: typeof drawn }).decks;
  return { ...res, items, pack: { ...res.pack, contents } };
}

/** Checks a Pack's text before anything is shown or written, for this Ziffr (`ziffr`, by default what this build is held to). */
export function checkPack(textIn: string, ziffr: string = PACK_ZIFFR_VERSION): PackCheck {
  return asSwitched(check(textIn, ziffr));
}

/** Checks a file as `checkPack` does, but lets one that sets up several Workspaces through. Only the solution operations
 * (solutions.ts) and the intake of a Kit Offer use it: everything else would read only the empty `contents` of such a file. */
export function checkSolutionOrPack(textIn: string, ziffr: string = PACK_ZIFFR_VERSION): PackCheck {
  const res = check(textIn, ziffr);
  return res.ok && res.pack.workspaces ? res : asSwitched(res);
}

/** Checks a Pack already read from JSON, for this Ziffr (`ziffr`, by default what this build is held to). */
export function checkPackValue(value: unknown, lines: Map<string, number> = new Map(), ziffr: string = PACK_ZIFFR_VERSION): PackCheck {
  return asSwitched(checkValue(value, lines, ziffr));
}
