// Connections → Coming in → Your form links (spec 0095; GLOSSARY: Token). Security: only the person's own links; a code opens a form.
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { SettingsSection } from "@/components/page-templates";
import { SubPage } from "../../rows";
import { comingIn } from "../data";

export default async function FormLinksPage() {
  const { forms, metricNames } = await comingIn();
  return (
    <SubPage tab="coming-in">
      <SettingsSection title="Your form links" description="Each link opens the form for one Metric you submit. The link itself is the permission, so keep it to yourself.">
        {forms.length === 0 && <p className="text-sm text-muted-foreground">You have no form links yet.</p>}
        <ul className="divide-y divide-border">
          {forms.map((t) => (
            <li key={t.id}>
              <Link href={`/submit/${t.code}`} className="flex min-h-11 items-center justify-between gap-3 text-sm hover:underline">{metricNames[t.metric_id]}<ChevronRight aria-hidden className="size-4 text-muted-foreground" /></Link>
            </li>
          ))}
        </ul>
      </SettingsSection>
    </SubPage>
  );
}
