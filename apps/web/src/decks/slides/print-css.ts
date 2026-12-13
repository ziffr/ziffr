// How a printed Slide is laid on paper (GLOSSARY: Slide), shared by the print page and the page the PDF service opens.

/** In print only what holds the slides stays, without its own spacing, columns or scrolling. A slide is as wide as the
 * paper, so it also fits where a browser keeps its own paper size. */
export const PRINT_CSS = `
@page { size: 13.3333in 7.5in; margin: 0; }
@media print {
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; height: auto !important; min-height: 0 !important; }
  body *:not(:has([data-deck-print])):not([data-deck-print]):not([data-deck-print] *) { display: none !important; }
  body *:has([data-deck-print]), [data-deck-print] { display: block !important; position: static !important; margin: 0 !important; padding: 0 !important; border: 0 !important; width: auto !important; max-width: none !important; min-width: 0 !important; height: auto !important; min-height: 0 !important; overflow: visible !important; transform: none !important; }
  [data-deck-print] > :not([data-print-page]) { display: none !important; }
  [data-print-page] { margin: 0 !important; max-width: none !important; border: 0 !important; break-inside: avoid; break-after: page; }
  [data-print-page]:last-child { break-after: auto; }
}
`;
