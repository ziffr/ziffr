// What a phone is shown at the address of a Desktop-first page while the phone block is on (spec 0055, #1915). The
// middleware rewrites to this page (the address stays, so Copy link copies the real link) and names the path in a header
// only it sets. The page reads no data: only the words for that path.
import { headers } from "next/headers";
import { PhoneNotice } from "@/components/phone-notice";

/** The notice for the page the person opened. */
export default async function PhoneNoticePage() {
  const path = (await headers()).get("x-ziffr-phone-block") ?? "/";
  return <PhoneNotice path={path} />;
}
