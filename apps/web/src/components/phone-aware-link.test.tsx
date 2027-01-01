// @vitest-environment node
// PhoneAwareLink (#1937): a phone with the block on is not given a link to a Desktop-first page; everything else is unchanged.
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PhoneAwareLink, PhoneMenuProvider } from "./phone-menu";

const html = (on: boolean, phone: boolean, props: Partial<Parameters<typeof PhoneAwareLink>[0]> = {}) =>
  renderToString(<PhoneMenuProvider on={on} serverPhone={phone}><PhoneAwareLink href="/developer-tools/design" {...props}>Analyze</PhoneAwareLink></PhoneMenuProvider>);

describe("PhoneAwareLink", () => {
  it("is the plain link with the block off or on a computer", () => {
    expect(html(false, true)).toContain('href="/developer-tools/design"');
    expect(html(true, false)).toContain('href="/developer-tools/design"');
  });
  it("is nothing on a phone with the block on, or what stands instead", () => {
    expect(html(true, true)).toBe("");
    expect(html(true, true, { instead: <b>Only a name</b> })).toContain("Only a name");
  });
  it("says in plain words to open it on a computer, never a dead button", () => {
    const out = html(true, true, { plain: true });
    expect(out).toContain("Open this on a computer.");
    expect(out).not.toContain("<a ");
    expect(out).not.toContain("<button");
  });
  it("keeps a phone-first page linked", () => {
    expect(renderToString(<PhoneMenuProvider on serverPhone><PhoneAwareLink href="/metrics/sales">Sales</PhoneAwareLink></PhoneMenuProvider>)).toContain('href="/metrics/sales"');
  });
});
