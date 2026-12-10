// The release this server runs, as a link to its notes (GLOSSARY: Installation). Public by nature: releases and their notes
// are public on GitHub, and hosted Ziffr runs releases only. It carries the version and the link, nothing about the
// Installation, and reads no database. It makes no request: the link is only drawn, never fetched by the server.

/** A release number as the release workflow writes it, and nothing else (a build of `main` or a development build is not one). */
const RELEASE = /^\d+\.\d+\.\d+$/;

/** Where the notes of release `version` are, or null when `version` is not a release number. */
export function releaseNotesUrl(version: string | null | undefined): string | null {
  return version && RELEASE.test(version) ? `https://github.com/ziffr/ziffr/releases/tag/v${version}` : null;
}

/** The release this server runs (from ZIFFR_VERSION, set when its image was built) with the link to its notes, or null for a build that is no release. */
export function runningRelease(env: Record<string, string | undefined> = process.env): { version: string; notes: string } | null {
  const version = env.ZIFFR_VERSION?.trim();
  const notes = releaseNotesUrl(version);
  return version && notes ? { version, notes } : null;
}
