// Whether the Front page reading of a dashboard is offered (GLOSSARY: Dashboard Design, Edition; spec 0074). It is built
// but switched off until its design file and the Try-out are (tickets 9 and 10), which replace this switch. A module of
// its own, so tests can put it either way: vi.mock("./front-page-on", () => ({ frontPageOffered: () => true })).

/** Whether every Installation offers the Front page. */
export const FRONT_PAGE_ON: boolean = false;

/** Whether this server offers the Front page: switched on, or `ZIFFR_FRONT_PAGE_PREVIEW=1` on a machine that tries it.
 * Read on the server only; a browser learns it from what it is sent. */
export function frontPageOffered(): boolean {
  return FRONT_PAGE_ON || process.env.ZIFFR_FRONT_PAGE_PREVIEW === "1";
}
