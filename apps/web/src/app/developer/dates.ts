// A day as the Developer area writes it (GLOSSARY: Developer area); formatted on the server so both sides draw the same.

/** A timestamp as "26 Dec 2026". */
export const day = (at: string) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
