import { PageBones } from "@/components/skeleton";

/** What shows at once while a settings page (General, Packs, Library, Tags and the rest) loads. */
export default function SettingsLoading() {
  return <PageBones label="Loading settings" rows={4} />;
}
