// What My Packs says of a Pack Draft's publishing (spec 0073, ticket 9; GLOSSARY: Pack Draft, Hand-over): the state last
// heard from the Marketplace. It holds no Status Key and no file, so it may go to the creator's browser; the
// Marketplace's words in it are another service's and are shown as plain text only.
import type { StatusFinding } from "@ziffr/pack/marketplace";

/** Where the draft's last Hand-over stands, as the Marketplace last said. */
export type PackPublishState =
  | "waiting-for-person" | "waiting-for-signer" | "waiting-for-release" | "held" | "refused" | "published" | "withdrawn" | "expired";

/** The state kept with a draft, with what the Marketplace said of it. */
export type PackDraftStatus = {
  state: PackPublishState;
  /** The Pack's id and version as the Marketplace holds the file. */
  id: string;
  version: string;
  /** When this was last heard. */
  at: string;
  /** held: why, as plain text. */
  reasons?: string[];
  /** refused: what the publication checks found. */
  findings?: StatusFinding[];
  /** withdrawn: why. */
  reason?: string;
  /** waiting-for-release: the SHA-256 of the file as Ziffr worked it out from its own copy, never as it was told. */
  fingerprint?: string;
  /** The Marketplace says it does not know this Hand-over (any more): the state is the one heard before. */
  unknown?: true;
};

/** The status kept in a draft's row, or null when there is none or it cannot be read. */
export function statusIn(text: unknown): PackDraftStatus | null {
  if (typeof text !== "string") return null;
  try {
    const value = JSON.parse(text) as Partial<PackDraftStatus> | null;
    return value && typeof value.state === "string" && typeof value.id === "string" && typeof value.version === "string" ? (value as PackDraftStatus) : null;
  } catch {
    return null;
  }
}
