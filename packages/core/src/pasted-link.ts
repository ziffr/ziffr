// A link a person pasted to say where a file or folder is (GLOSSARY: Automation Template; specs 0145 and 0147).
// Untrusted: only a plain https address of a bounded length passes; the caller checks the host.

const TEAMS_HOSTS = /^teams\.(microsoft\.com|cloud\.microsoft)$/;
const LINK_MAX = 900;

/** The pasted text as an https address, without sign-in or port. Throws what `refused` gives for anything else. */
export function pastedLink(typed: string | null, refused: () => Error): URL {
  const read = (link: string | null): URL => {
    if (!link || link.length > LINK_MAX || /[\s\p{Cc}]/u.test(link)) throw refused();
    let url: URL;
    try {
      url = new URL(link);
    } catch {
      throw refused();
    }
    if (url.protocol !== "https:" || url.username || url.password || url.port) throw refused();
    return url;
  };
  const url = read(typed);
  // A "Copy link" of the Teams app names the SharePoint file or folder in objectUrl.
  return TEAMS_HOSTS.test(url.hostname) ? read(url.searchParams.get("objectUrl")) : url;
}
