// The Workspace's look in the app frame (GLOSSARY: Theme; spec 0098 decision 18): the colours the page is given and the
// bytes of the logo it draws equal what the Workspace's default Theme saved, and a colour that is too pale to read is shown
// as a readable shade. No database: the Theme rows are held in memory.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { brandLogo } from "./brand-logo";
import { frameBrand, frameBrandOf } from "./workspace-brand";
import { contrastRatio } from "./theme-look";
import { STARTER_THEME } from "./standard-themes";
import type { Actor } from "./actor";

const WS = "5cfe7279-975b-4e2e-9bfa-c44abc9c33ba";
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAABQklEQVR42u3cwQ3DIBBFQbeUAlJ5iktqMOD8hR2kPVt6I3FafF2Lzuf9+naaK3m6xS6BInAQQ9AQgohBCOGCCIIFEYQKI4gUBBAoiCBMGEEUAH0BBAkjiAEAgAHQE0CIMIIIAAAYAABME4CZ849vAwAAAMBDgQAA2B9gJhIAAGcAjIYCAOAcgJFYAADsAXAHCgAAAAAeirAaAQCAvQBWIwAAsB/ASgQAAPYEWIUAAMC+ACsQAADoATBzjQFYcI8DAHAuwAwCAABnAIwiAABwDsAIAgAAZwHcRQAA4DyA9LIXAAAA2gOkt64BAKixHggAQG+A9CtMAABqrAcCANAbYAYBAAADAIABAMAA6ADg/9Hh+AAAABADQG8ACOH4AAAAgBCOD6FAfAAFACCE40MoEB9CgfggCoSHUCQ+jALRoTwT+wcITdS6TLg8PwAAAABJRU5ErkJggg==";
const stored = vi.hoisted(() => ({ themes: [] as Record<string, unknown>[] }));
// A query that filters themes by what the code under test asks for (the default one) and ignores the Workspace.
vi.mock("./db", () => ({
  db: () => ({
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      const rows = () => (table === "themes" ? stored.themes.filter((t) => Object.entries(filters).every(([k, v]) => k === "workspace_id" || t[k] === v)) : []);
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (k: string, v: unknown) => { filters[k] = v; return q; },
        limit: () => q,
        maybeSingle: () => Promise.resolve({ data: table === "workspaces" ? { name: "Fund", font_set: null } : null }),
        then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows() }).then(ok),
      };
      return q;
    },
  }),
}));

const actor = { personId: "p", workspaceId: WS, role: "admin" } as unknown as Actor;
const theme = (over: { accent?: string; logo?: string | null; isDefault?: boolean }) => ({
  id: 1, is_default: over.isDefault ?? true,
  tokens: { ...STARTER_THEME.tokens, accent: over.accent ?? "#0B6E4F" },
  slides: { ...STARTER_THEME.slides, logo: over.logo === undefined ? PNG : over.logo },
});

describe("the frame's brand", () => {
  beforeEach(() => { stored.themes = []; process.env.ZIFFR_SECRETS_KEY = ""; process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key"; });

  it("sets the saved accent as the frame's colour pair and draws the saved logo byte for byte", async () => {
    stored.themes = [theme({ accent: "#0B6E4F" })];
    const brand = await frameBrand(actor);
    expect(brand).not.toBeNull();
    // The accent is already readable on white, so it is the saved colour exactly; the dark one is a readable shade.
    expect(brand!.vars["--primary"]).toMatch(/^light-dark\(#0B6E4F, #[0-9A-F]{6}\)$/);
    expect(brand!.vars["--sidebar-primary"]).toBe(brand!.vars["--primary"]);
    expect(brand!.vars["--ring"]).toBe(brand!.vars["--primary"]);
    // The logo is an address on this site that serves exactly the saved picture.
    const m = brand!.logo!.match(/^\/api\/brand\/logo\/([0-9a-f-]{36})\/([0-9a-f]{16})$/)!;
    expect(m[1]).toBe(WS);
    const served = await brandLogo(m[1], m[2]);
    expect(served!.contentType).toBe("image/png");
    expect(served!.bytes.equals(Buffer.from(PNG.split(",")[1], "base64"))).toBe(true);
    expect(brand!.name).toBe("Fund");
  });

  it("changes nothing for a Workspace whose Theme is Ziffr's starter and has no logo", async () => {
    stored.themes = [theme({ accent: STARTER_THEME.tokens.accent, logo: null })];
    expect(await frameBrand(actor)).toBeNull();
    stored.themes = [];
    expect(await frameBrand(actor)).toBeNull();
  });

  it("ignores a Theme that is not the default", async () => {
    stored.themes = [theme({ isDefault: false })];
    expect(await frameBrand(actor)).toBeNull();
  });

  it("shows a colour that is too pale to read as a readable shade of it, in both schemes", () => {
    const b = frameBrandOf(theme({ accent: "#FFF2A8" }), "Fund", null)!;
    const [light, dark] = b.vars["--primary"].match(/#[0-9A-F]{6}/g)!;
    expect(contrastRatio(light, "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark, "#161618")).toBeGreaterThanOrEqual(4.5);
    // The text on a button in the colour reads on it too.
    const [onLight] = b.vars["--primary-foreground"].match(/#[0-9A-F]{6}/g)!;
    expect(contrastRatio(onLight, light)).toBeGreaterThanOrEqual(4.5);
  });

  it("writes exactly the properties and font links the brand wrote before App Looks existed", async () => {
    const { fontOf } = await import("./themes");
    const b = frameBrandOf({ tokens: { ...STARTER_THEME.tokens, accent: "#0B6E4F", fontBody: "ibm-plex-sans", fontHeading: "playfair" }, slides: STARTER_THEME.slides }, "Fund", null)!;
    expect(Object.keys(b.vars).sort()).toEqual(["--primary", "--sidebar-primary", "--primary-foreground", "--sidebar-primary-foreground", "--ring", "--sidebar-ring", "--font-sans", "--font-heading"].sort());
    expect(b.vars["--primary"]).toMatch(/^light-dark\(#0B6E4F, #[0-9A-F]{6}\)$/);
    expect(b.vars["--primary-foreground"]).toBe("light-dark(#FFFFFF, #000000)");
    expect(b.vars["--font-sans"]).toBe(fontOf("ibm-plex-sans")!.stack);
    expect(b.vars["--font-heading"]).toBe(fontOf("playfair")!.stack);
    expect(b.fonts).toEqual([fontOf("ibm-plex-sans")!.href, fontOf("playfair")!.href]);
  });

  it("sends only the accent pair, the fonts and the logo address: nothing else of the Theme", () => {
    const b = frameBrandOf(theme({}), "Fund", "/api/brand/logo/x/y")!;
    expect(Object.keys(b).sort()).toEqual(["fonts", "logo", "name", "vars"]);
    expect(Object.keys(b.vars).every((k) => /^--(primary|primary-foreground|sidebar-primary|sidebar-primary-foreground|ring|sidebar-ring|font-sans|font-heading)$/.test(k))).toBe(true);
  });

  it("wears the Workspace's App Look over what the Theme gave, and none of it for a person who chose Ziffr's look", () => {
    const t = theme({ accent: "#0B6E4F" });
    const look = { light: { "--color-primary": "#8A1538", "--color-primary-foreground": "#FFFFFF" }, dark: {} };
    const std = { tokens: t.tokens, slides: t.slides };
    const worn = frameBrandOf(std, "Fund", null, look);
    expect(worn!.vars["--primary"]).toMatch(/^light-dark\(#8A1538, #[0-9A-F]{6}\)$/);
    expect(Object.keys(worn!.vars).sort()).toEqual(["--primary", "--primary-foreground"]);
    // Ziffr's own look: no colours or fonts, the logo stays.
    const plain = frameBrandOf(std, "Fund", "/api/brand/logo/x/y", look, true);
    expect(plain).toEqual({ name: "Fund", logo: "/api/brand/logo/x/y", vars: {}, fonts: [] });
    // Only a look that passed the validator can be passed: a value that is not a colour writes nothing.
    expect(frameBrandOf({ tokens: STARTER_THEME.tokens, slides: STARTER_THEME.slides }, "Fund", null, { light: { "--color-primary": "red; background:url(x)" }, dark: {} })).toBeNull();
  });
});
