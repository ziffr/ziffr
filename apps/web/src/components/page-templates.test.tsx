// The page templates and the phone's bar and menu rows (spec 0079; design guide): what each shape draws and how a
// screen reader finds its parts.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DetailPage, FormPage, ListPage, SettingsSection } from "./page-templates";
import { MenuRow, TabBar, TabBarItem } from "./ui/tab-bar";

const html = (ui: React.ReactElement) => renderToStaticMarkup(ui);

describe("page templates", () => {
  it("draw the title once as the page's heading, with its actions, filters and content", () => {
    const out = html(<ListPage title="Metrics" actions={<a href="#metrics/new">New metric</a>} filters={<input aria-label="Find" />}>rows</ListPage>);
    expect(out.match(/<h1/g)).toHaveLength(1);
    for (const part of ["Metrics", "New metric", 'aria-label="Find"', "rows"]) expect(out).toContain(part);
  });

  it("names the aside of a detail page and draws none when there is nothing for it", () => {
    const out = html(<DetailPage title="Revenue" trail={<nav aria-label="breadcrumb">Metrics</nav>} aside="notes" asideLabel="About this metric">chart</DetailPage>);
    expect(out).toContain('<aside aria-label="About this metric"');
    expect(out.indexOf("breadcrumb")).toBeLessThan(out.indexOf("<h1"));
    expect(html(<DetailPage title="Revenue">chart</DetailPage>)).not.toContain("<aside");
  });

  it("gives a form page the phone's stacked fields", () => {
    expect(html(<FormPage title="New metric">fields</FormPage>)).toContain("phone-fields");
  });

  it("names a settings section by its heading and puts Save in the footer", () => {
    const out = html(<SettingsSection title="Quiet hours" description="When nothing is sent" footer={<button>Save</button>}>fields</SettingsSection>);
    const id = /<section aria-labelledby="([^"]+)"/.exec(out)![1];
    expect(out).toContain(`<h2 id="${id}"`);
    expect(out.indexOf('data-slot="card-footer"')).toBeLessThan(out.indexOf("Save</button>"));
  });
});

describe("the phone's bar and menu rows", () => {
  it("draws a link where it goes somewhere and a button where it opens something", () => {
    const out = html(
      <TabBar aria-label="Tabs">
        <TabBarItem render={<a href="#metrics" />} icon={null} label="Metrics" active />
        <TabBarItem icon={null} label="More" selected />
      </TabBar>,
    );
    expect(out).toMatch(/<a href="#metrics"[^>]*aria-current="page"/);
    expect(out).toMatch(/<button type="button"[^>]*data-active="true"/);
    // Only the page you are on is "current"; an open menu is not a page.
    expect(out.match(/aria-current/g)).toHaveLength(1);
  });

  it("marks the row of the page you are on", () => {
    expect(html(<MenuRow render={<a href="#decks" />} active>Decks</MenuRow>)).toContain('aria-current="page"');
    expect(html(<MenuRow>Help</MenuRow>)).toContain('<button type="button"');
  });
});
