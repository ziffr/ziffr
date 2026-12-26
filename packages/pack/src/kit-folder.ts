// Reads a Partner Kit's folder from disk for the kit check (spec 0005; GLOSSARY: Partner Kit). Node only.
// Security: links are not followed, and a file that is no part of a kit (an env file, say) is named but never opened.
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { KIT_LIMITS, kitFileLimit, type KitProblem } from "./kit-check.js";
import { printedFile } from "./kit-secrets.js";

// What a file system or an editor leaves behind, which no release step sends.
const IGNORED = new Set([".DS_Store", "Thumbs.db"]);

/** The texts of a kit folder's files by their path in it, and what of the folder was refused without being read. */
export function readKitFolder(folder: string): { files: Record<string, string>; refused: KitProblem[] } {
  const files: Record<string, string> = {};
  const refused: KitProblem[] = [];
  let seen = 0;
  const refuse = (file: string, message: string) => void refused.push({ file: printedFile(file), path: "", line: null, message });
  const list = (dir: string) => {
    for (const entry of readdirSync(join(folder, dir)).sort()) {
      if (IGNORED.has(entry)) continue;
      if (++seen > KIT_LIMITS.files * 2) throw new Error("This folder holds too many files to be a kit.");
      const name = dir ? `${dir}/${entry}` : entry;
      const stat = lstatSync(join(folder, name));
      if (stat.isDirectory() && name === "flows") list(name);
      else {
        const limit = kitFileLimit(name);
        if (!stat.isFile() || limit === null) refuse(name, "is not a file of a kit: it holds pack.json, demo.json, guide.md, README.md and flows/*.json. It was not read.");
        else if (stat.size > limit) refuse(name, `is larger than ${limit.toLocaleString("en")} bytes.`);
        else files[name] = readFileSync(join(folder, name), "utf8");
      }
    }
  };
  list("");
  return { files, refused };
}
