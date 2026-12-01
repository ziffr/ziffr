// The generated Standard Theme files (GLOSSARY: Standard Theme) are Theme files Ziffr accepts, and their colours read.
import { checkThemeFileValue, type ThemeFile } from "@ziffr/pack/theme-file";
import { darkProblems } from "@ziffr/pack/theme-dark";
import light from "../generated/themes/ziffr-light.ziffr-theme.json";
import dark from "../generated/themes/ziffr-dark.ziffr-theme.json";

describe.each([["Ziffr Light", light], ["Ziffr Dark", dark]])("%s", (name, file) => {
  it("is a valid Theme file under its name", () => {
    expect(checkThemeFileValue(file)).toMatchObject({ ok: true });
    expect(file.name).toBe(name);
  });
  it("reads on its cards, its canvas, its target band and its cover", () => {
    const colors = file.colors as ThemeFile["colors"];
    expect(darkProblems(colors, colors)).toEqual([]);
  });
});

it("gives Ziffr Light the colours of Ziffr Dark as its dark variant", () => {
  expect(light.dark).toEqual(dark.colors);
});
