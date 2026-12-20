// GET /connectors/teams/app (spec 0076, ticket #1508; GLOSSARY: Connection): the Teams app file, for a signed-in Owner
// or Admin to give their Teams administrator. The core decides who gets it and writes it; the file names the
// Installation and its bot only, nothing of the Workspace or the person.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { currentActor } from "@/lib/viewer";
import { Forbidden } from "@ziffr/core/actor";
import { teamsAppFile } from "@ziffr/core/teams-connection";

/** One of the two brand pictures that go into the file. */
const picture = (name: "color" | "outline") => readFile(path.join(process.cwd(), "public", "brand", `ziffr-teams-${name}.png`));

const notFound = () => new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });

/** The app file as a download; anyone else, and a Ziffr without Teams, gets 404, as if there were nothing here. */
export async function GET() {
  const actor = await currentActor();
  const [color, outline] = await Promise.all([picture("color"), picture("outline")]);
  let file: Buffer | null;
  try {
    file = await teamsAppFile(actor, { color, outline });
  } catch (e) {
    if (e instanceof Forbidden) return notFound();
    throw e;
  }
  if (!file) return notFound();
  return new Response(new Uint8Array(file), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": 'attachment; filename="ziffr-teams-app.zip"',
      "cache-control": "no-store, private",
      "x-content-type-options": "nosniff",
    },
  });
}
