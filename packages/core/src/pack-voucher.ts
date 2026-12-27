// Who vouches for a Pack's name and logo (GLOSSARY: Pack, Marketplace; spec 0039): the lines the Packs page, the install
// preview and the update page say beside the author, in plain words and with no badge, so a faker has nothing to copy,
// and who may be drawn with Ziffr's own mark.
// Pure: it decides only what to say.

/** What the page may say about a Pack's author, and which picture stands beside the name, from where the file came: the
 * Marketplace signed it, Ziffr ships it, or it is an uploaded file that says only what it says about itself. `id` is the
 * Pack's id as the file writes it; `signed`, `fromMarketplace` and `included` are the origin the server decided, never
 * anything the file says. */
export function packVoucher(p: { id: string; author?: string; signed: boolean; fromMarketplace: boolean; hasLogo: boolean; included?: boolean; reviewed?: boolean; /** Who sent the file, when it came as a Kit Offer and not as an upload. */ sentBy?: string }): { vouched: boolean; /** Ziffr's own mark, the file's logo, or nothing. */ picture: "ziffr" | "file" | "none"; lines: string[] } {
  const handle = p.id.split("/")[0];
  // One of Ziffr's own Packs comes with this release and is checked like its code; only the app sets this, never a file.
  if (p.signed && p.included === true) return { vouched: true, picture: "ziffr", lines: ["From Ziffr."] };
  // The Marketplace signs a file only for the account that owns the handle, so the handle is real.
  const published = p.signed && p.fromMarketplace;
  if (published && handle === "ziffr") return { vouched: true, picture: "ziffr", lines: ["From Ziffr, through the Marketplace."] };
  // Whoever only says they are Ziffr gets no picture: their file's logo could be a copy of Ziffr's mark.
  const picture = !p.hasLogo || handle === "ziffr" || /ziffr/i.test(p.author ?? "") ? "none" : "file";
  if (published) {
    // The words for a checked-by-program version, unless the Signed Statement says a moderator looked (spec 0059).
    return { vouched: true, picture, lines: [p.reviewed === true ? `Published through the Marketplace as @${handle}. Checked by program.` : `Published directly by @${handle} and checked automatically.`] };
  }
  const came = p.sentBy ? `Sent by ${p.sentBy}.` : "Uploaded file.";
  const lines = [`${came} The Marketplace did not check it. Its ${picture === "file" ? "name and logo are" : "name is"} what the file says about itself.`, `Its id is ${p.id}, as the file writes it; only the Marketplace can prove a handle.`];
  if (handle === "ziffr") lines.push("This file says it is from Ziffr. It is not signed by the Marketplace.");
  return { vouched: false, picture, lines };
}
