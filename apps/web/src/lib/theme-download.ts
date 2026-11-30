// Taking a Theme away (GLOSSARY: Theme): its file, made in the browser from the Theme the page already shows.
// Security: the file holds colours, fonts and slide settings only; never an image or a web address (themeToFile).
import { themeFileFontProblem, themeFileText, themeToFile } from "@ziffr/core/theme-file";
import type { ThemeSlides, ThemeTokens } from "@ziffr/core/types";

/** Downloads a Theme as a Theme file and returns null, or returns why it cannot be one and downloads nothing. */
export function downloadTheme(name: string, tokens: ThemeTokens, slides: ThemeSlides): string | null {
  const problem = themeFileFontProblem(tokens);
  if (problem) return problem;
  const file = themeFileText(themeToFile(name, tokens, slides));
  const url = URL.createObjectURL(new Blob([file.text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return null;
}
