// The Web Worker that opens one file of a Spreadsheet Source in the browser (spec 0147): the file is untrusted, so it is
// never parsed on the page's own thread. It gets the file and answers with the opened file, then it is ended.
import { openBook } from "@ziffr/core/spreadsheet-reading-file";
import type { SpreadsheetFile } from "@ziffr/core/spreadsheet-source";

self.addEventListener("message", (event: MessageEvent<SpreadsheetFile>) => self.postMessage(openBook(event.data)));
