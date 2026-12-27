// Handing the browser a file to save (GLOSSARY: Automation Template: its download and starter sheet).

/** Hands the browser a file to save. */
export function save(name: string, text: string | Uint8Array<ArrayBuffer>, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}
