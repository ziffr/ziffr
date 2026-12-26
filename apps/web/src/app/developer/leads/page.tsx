// Partner Code and leads (spec 0005; GLOSSARY: Partner Code, Partner Lead, Developer area): a partner's own code, the sign-up
// link to share, and who signed up through it. For Owners and Admins of a Workspace with the partner features who are
// Organisation Admins of its Organisation.
// Visibility: the partner's own code, and per lead the day and whether it pays. No name, id or content of a lead exists here.
import { redirect } from "next/navigation";
import { Forbidden } from "@ziffr/core/actor";
import { hasPartnerFeatures, partnerLeads } from "@ziffr/ee-partner-kits";
import { CopyButton } from "@/components/copy-button";
import { GuideLink } from "@/components/nav-parts";
import { FormPage, PageCard } from "@/components/page-templates";
import { isDemo } from "@/lib/auth";
import { SITE_URL } from "@/lib/sign-in";
import { guideHref } from "@/lib/user-guide";
import { currentActor } from "@/lib/viewer";
import { day } from "../dates";

export const metadata = { title: "Partner Code and leads" };

/** A value with its Copy button. */
function Shared({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="min-w-0 text-sm">
        <p className="text-muted-foreground">{label}</p>
        <p className="fig break-all font-medium">{value}</p>
      </div>
      <CopyButton text={value} what={label} className="max-sm:h-11" />
    </div>
  );
}

export default async function LeadsPage() {
  const actor = await currentActor();
  if (await isDemo() || (actor.role !== "owner" && actor.role !== "admin") || !(await hasPartnerFeatures(actor))) redirect("/developer");
  // Refused for everyone but an Organisation Admin; said on the page.
  const read = await partnerLeads(actor).catch((e) => {
    if (e instanceof Forbidden) return null;
    throw e;
  });
  const paying = read?.leads.filter((l) => l.paying).length ?? 0;
  return (
    <FormPage title="Partner Code and leads" sub="Your sign-up link, and who came through it.">
      {!read ? (
        <PageCard title="For Organisation Admins">
          <p className="text-sm text-muted-foreground">Only an Organisation Admin of your Organisation sees the Partner Code and the leads.</p>
        </PageCard>
      ) : (
        <>
          <PageCard title="Your Partner Code">
            {read.code ? (
              <>
                <Shared label="Partner Code" value={read.code} />
                <Shared label="Sign-up link" value={`${SITE_URL}/login?partner=${read.code}`} />
                <p className="text-xs text-muted-foreground">Someone who makes a new Organisation through this link counts for you. It gives you no access to it.</p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">No Partner Code has arrived yet. It shows here once Ziffr has set one up for you.</p>
            )}
          </PageCard>
          <PageCard title="Your leads">
            {read.leads.length === 0 ? (
              <p className="text-sm text-muted-foreground">No leads yet.</p>
            ) : (
              <>
                <p className="text-sm"><span className="fig">{read.leads.length}</span> signed up, <span className="fig">{paying}</span> paying.</p>
                <ul className="mt-2 divide-y divide-border">
                  {read.leads.map((l, i) => (
                    <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2 text-sm">
                      <p>Signed up {day(l.signedUpOn)}</p>
                      <p className={l.paying ? "font-medium" : "text-muted-foreground"}>{l.paying ? "Paying" : "Not paying"}</p>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              A lead is only a day and whether there is a paid Plan, never a name or anything it holds.{read.updatedAt && ` Last updated ${day(read.updatedAt)}.`}
            </p>
          </PageCard>
        </>
      )}
      <p className="text-sm"><GuideLink href={`${guideHref()}/partner-kits#for-partners`} className="inline-flex min-h-11 items-center underline">The guide for partners</GuideLink></p>
    </FormPage>
  );
}
