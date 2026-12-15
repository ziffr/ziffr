import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PageHeader } from "./page-header";
import { Bone } from "./skeleton";

describe("Bone", () => {
  // A <div> inside a <p> closes the paragraph in the browser's parser, so the page React sent no longer matches what it
  // renders (#2209: Home's date line).
  it("can stand in the line under a page title", () => {
    const html = renderToStaticMarkup(<PageHeader title="Home" sub={<Bone className="h-5 w-40" />} />);
    expect(html).toMatch(/<p [^>]*><span [^>]*><\/span><\/p>/);
    expect(html).toContain("block ");
  });
});
