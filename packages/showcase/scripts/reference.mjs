// The field reference of the Showcase File guide (GLOSSARY: Showcase File), written from the JSON Schema that the types make
// (schema/showcase.schema.json), so the guide cannot say what the format does not. docs/guides/showcases.md holds it between
// the markers `generated:showcase-fields`; scripts/generate-reference-docs.mjs rewrites the block and its test fails on any
// difference. A field with no description is listed by `undescribedFields`, and a test fails on one.

const cell = (s) => String(s).replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();
const SHOWN_WORDS = 8;

/** The plain words for the rules of one node: its kind, its allowed words and its sizes. */
function kindOf(n) {
  const range = (lo, hi, unit) => (lo !== undefined && hi !== undefined ? `${lo} to ${hi} ${unit}` : lo !== undefined ? `at least ${lo} ${unit}` : hi !== undefined ? `at most ${hi} ${unit}` : "");
  if (n.const !== undefined) return `exactly \`${n.const}\``;
  if (n.enum) {
    const shown = n.enum.slice(0, SHOWN_WORDS).map((w) => `\`${w}\``).join(", ");
    return n.enum.length > SHOWN_WORDS ? `one of ${n.enum.length} words, such as ${shown} (\`pnpm showcase vocabulary\` lists all)` : `one of ${shown}`;
  }
  switch (n.type) {
    case "string": return ["text", range(n.minLength, n.maxLength, "characters"), n.pattern ? `matching \`${n.pattern}\`` : ""].filter(Boolean).join(", ");
    case "integer": return ["whole number", range(n.minimum, n.maximum, "")].filter(Boolean).join(", ").trim();
    case "number": return ["number", range(n.minimum, n.maximum, "")].filter(Boolean).join(", ").trim();
    case "boolean": return "true or false";
    case "array": {
      const item = n.items ?? {};
      const of = item.type === "object" || item.anyOf ? "objects" : item.enum ? "words" : item.type === "string" ? "texts" : item.type === "integer" || item.type === "number" ? "numbers" : "items";
      return `list of ${of}${range(n.minItems, n.maxItems, "items") ? `, ${range(n.minItems, n.maxItems, "items")}` : ""}`;
    }
    case "object": return n.properties ? "object" : "free-form object";
    default: return "";
  }
}

/** Every object of the schema as a section: its path, what it is and a row for each of its fields. Loops are told apart as `{loop}`. */
function sections(node, path, out) {
  const objects = node.anyOf ? node.anyOf : [node];
  for (const o of objects) {
    const here = o.anyOf ? path : o.properties?.forEach ? `${path}{loop}` : path;
    if (o.type === "object" && o.properties) {
      const rows = Object.entries(o.properties).map(([name, p]) => ({ name, node: p, required: (o.required ?? []).includes(name) }));
      out.push({ path: here, description: o.description, rows });
      for (const r of rows) {
        const child = r.node.type === "array" ? r.node.items ?? {} : r.node;
        sections(child, `${here}${here ? "." : ""}${r.name}${r.node.type === "array" ? "[]" : ""}`, out);
      }
    } else if (o.type === "array" && o.items) {
      sections(o.items, `${path}[]`, out);
    }
  }
}

/** The sections of the whole schema, root first. */
function allSections(schema) {
  const out = [];
  sections(schema, "", out);
  return out;
}

/** The paths of fields that have no description (an object that is only a group is not asked for one). */
export function undescribedFields(schema) {
  return allSections(schema).flatMap((s) => s.rows.filter((r) => !r.node.description && !(r.node.type === "object" && r.node.properties) && !(r.node.type === "array" && (r.node.items?.type === "object" || r.node.items?.anyOf))).map((r) => `${s.path}${s.path ? "." : ""}${r.name}`));
}

/** The reference as markdown: one table for each object of the file, with what each field means and what it may hold. */
export function referenceMarkdown(schema) {
  const lines = [];
  for (const s of allSections(schema)) {
    lines.push(`#### ${s.path ? `\`${s.path}\`` : "The file"}`, "");
    if (s.description) lines.push(`${s.description}`, "");
    lines.push("| Field | Holds | What it means |", "| --- | --- | --- |");
    for (const r of s.rows) {
      const holds = [kindOf(r.node), r.required ? "required" : ""].filter(Boolean).join("; ");
      const refer = r.node.type === "object" && r.node.properties ? ` See \`${s.path}${s.path ? "." : ""}${r.name}\`.` : r.node.type === "array" && (r.node.items?.type === "object" || r.node.items?.anyOf) && r.node.items.properties ? ` See \`${s.path}${s.path ? "." : ""}${r.name}[]\`.` : "";
      lines.push(`| \`${r.name}\` | ${cell(holds)} | ${cell(`${r.node.description ?? ""}${refer}`)} |`);
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd();
}
