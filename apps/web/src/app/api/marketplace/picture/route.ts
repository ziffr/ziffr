// A screenshot or logo of a Marketplace Starter Kit, from this server's own address (spec 0143; GLOSSARY: Starter Kit,
// Marketplace): a browser never calls the Marketplace. Only Owners and Admins, who see the Starter Kits page; the path
// is one the listing named, never an address, and the core fetches it only if a search here listed it and its content is
// a PNG, JPEG or WebP.
import { marketplacePicture } from "@ziffr/core/marketplace-pictures";
import { currentActor } from "@/lib/viewer";

export async function GET(req: Request) {
  let picture: Awaited<ReturnType<typeof marketplacePicture>> = null;
  try { picture = await marketplacePicture(await currentActor(), new URL(req.url).searchParams.get("path")); } catch { picture = null; }
  if (!picture) return new Response("Not found", { status: 404, headers: { "cache-control": "private, no-store" } });
  return new Response(new Uint8Array(picture.bytes), {
    headers: {
      "content-type": picture.contentType,
      // Private: it is for people who may see the page. An hour, because a screenshot's path does not change with it.
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
}
