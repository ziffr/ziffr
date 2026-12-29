// @vitest-environment happy-dom
// The Update Notice (GLOSSARY) behind the menu's entry: its words for an Installation Admin and for everyone else.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { UpdateDialog } from "./update-notice";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function words(admin: { command: string; where: string } | null) {
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const update = { latest: "9.9.0", running: "9.8.7", notesUrl: "https://github.com/ziffr/ziffr/releases/tag/v9.9.0", admin };
  act(() => root.render(<UpdateDialog update={update} open onOpenChange={() => {}} />));
  const text = document.body.textContent ?? "";
  act(() => root.unmount());
  document.body.innerHTML = "";
  return text;
}

describe("UpdateDialog", () => {
  it("gives an Installation Admin the command and both versions", () => {
    const text = words({ command: "sh update.sh", where: "It backs up first." });
    expect(text).toContain("Ziffr 9.9.0 is available (you have 9.8.7)");
    expect(text).toContain("sh update.sh");
    expect(text).toContain("What's new");
  });

  it("asks everyone else to ask their administrator", () => {
    const text = words(null);
    expect(text).toContain("Ask your administrator to update.");
    expect(text).not.toContain("sh update.sh");
  });
});
