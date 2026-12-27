// The name shown for a person and for a Feed (GLOSSARY: Feed).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Profile } from "@ziffr/core/types";
import { Person } from "./avatar";

const named = (name: string, role: string): Profile => ({ id: "x", name, role, color: "", email: "", slack_handle: "" });

describe("Person", () => {
  it("shows a person by first name", () => {
    expect(renderToStaticMarkup(<Person p={named("Anna Berg", "Sales")} />)).toContain(">Anna</span>");
  });
  it("shows a Feed by its full name", () => {
    expect(renderToStaticMarkup(<Person p={named("Ziffr Fleet", "Feed")} />)).toContain(">Ziffr Fleet</span>");
  });
});
