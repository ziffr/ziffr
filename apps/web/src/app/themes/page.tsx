// /themes moved: App Content is the third section of the one Appearance page (and the App Look the second). Old links and
// bookmarks land there, a selected App Content or standard one kept.
import { redirect } from "next/navigation";

export default async function ThemesPage({ searchParams }: { searchParams: Promise<{ id?: string; standard?: string; flavour?: string }> }) {
  const sp = await searchParams;
  if (sp.flavour === "app-look") redirect("/settings/appearance#app-look");
  // Only a plain number or a plain key is carried over; anything else is dropped.
  const q = new URLSearchParams();
  if (sp.id && /^\d{1,12}$/.test(sp.id)) q.set("id", sp.id);
  else if (sp.standard && /^[a-z0-9-]{1,60}$/.test(sp.standard)) q.set("standard", sp.standard);
  redirect(`/settings/appearance${q.size ? `?${q}` : ""}#app-content`);
}
