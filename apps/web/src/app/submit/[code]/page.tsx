// The personal form link (GLOSSARY: Token, Stand-in, In-period Aggregation): a Submitter enters a Metric's value without
// signing in. The code in the address is the credential; no words from the address are ever shown (ticket 183). While
// a request for an earlier period waits, the form starts at that period. On a phone it is the short Record a value flow
// (spec 0055): the same page, narrowed by CSS.
import { choiceOf } from "@ziffr/core/metric-choices";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import Link from "next/link";
import { submissionForm } from "@ziffr/core/page-data";
import { formTelegramLink } from "@ziffr/core/telegram-people";
import { formWhatsAppLink } from "@ziffr/core/whatsapp-people";
import { formTeamsLink } from "@ziffr/core/teams-people";
import { formLinkExtras } from "@ziffr/core/form-link-extras";
import { formatValue, RULE_PLAIN, SOURCE_LABEL } from "@ziffr/core/format";
import { CHECK_IN_QUESTION } from "@ziffr/core/rating-scale";
import { SubmitForm } from "./submit-form";
import { StandInNote } from "@/app/submit/stand-in-note";
import { TeamsConnect } from "./teams-connect";
import { TelegramConnect } from "./telegram-connect";
import { WhatsAppConnect } from "./whatsapp-connect";
import { CURRENT_PERIOD, periodLabel } from "@ziffr/core/periods";
import { periodOffer } from "./period-choices";
import { BrandBar } from "@/components/brand-bar";
import { LookScope } from "@/components/look-scope";
import { demoEnabled } from "@/lib/demo-mode";
import { DEMO_VISIT_COOKIE, visitIdOf } from "@/lib/demo-visit-cookie";
import { recordValueHref } from "@/lib/record-value-link";
import { optionalActor } from "@/lib/viewer";

/** The signed-in person's extras for their own link, or null (signed out, someone else's link, or the read failed: the
 * form works without them). The core decides who gets what. */
async function ownExtras(code: string, period: unknown) {
  try {
    const actor = await optionalActor();
    return actor ? await formLinkExtras(actor, code, period) : null;
  } catch (e) {
    console.error("The form link's extras could not be read:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** The personal form link's page. It offers the running period and, while they wait, the periods Ziffr asked this link's
 * holder for. From its query string it takes only a period's first day: one of those, or, for the signed-in person whose
 * link it is, one they may record; the words shown for it are Ziffr's own. The result of a
 * submission comes back from the server action into the form (ticket 183), so no link can put its own words here. */
export default async function SubmitPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams?: Promise<{ period?: string | string[]; back?: string | string[] }> }) {
  const { code } = await params;
  // The code is the credential; a stand-in's form works only while they are the stand-in (GLOSSARY: Stand-in).
  // A form of the demo Workspace opens only with a demo visit's cookie (spec 0051): a link a visitor made is no page for anyone else.
  // The visit's cookie costs nothing to make up, so it counts only where the demo is offered.
  const form = await submissionForm(code, (await demoEnabled()) && visitIdOf((await cookies()).get(DEMO_VISIT_COOKIE)?.value) !== null);
  if (!form) notFound();
  // Telegram is offered only where the workspace turned it on (spec 0016).
  const telegram = await formTelegramLink(code);
  // WhatsApp only where the workspace connected it (spec 0075).
  const whatsapp = await formWhatsAppLink(code);
  // Teams only where it is on and the workspace is connected (spec 0076).
  const teams = await formTeamsLink(code);
  const address = (await searchParams)?.period;
  const extras = await ownExtras(code, address);
  const { metric: m, person, period, current, look } = form;
  const named = extras?.named ?? null;
  const offer = periodOffer({
    running: { start: period, label: periodLabel(period, m.period, form.yearStart), has: form.currentHidden ? "a value" : current === null ? null : formatValue(m, current, form.numberStyle) },
    runningWords: CURRENT_PERIOD[m.period],
    asked: form.asked,
    address,
    named,
    namedRunning: extras?.running ?? false,
    recent: extras?.recent ?? [],
  });
  // The page is drawn in the Workspace's Theme (ticket #542): the look is all of it that came here, checked for contrast.
  return (
    <LookScope look={look} className="layout-public rounded-2xl p-2 sm:p-6">
    <div>
      <div className="rounded-2xl border bg-background p-4 shadow-sm sm:p-6">
        <BrandBar look={look} plain className="mb-4" />
        <SubmitForm
          key={`${code} ${named?.start ?? ""}`}
          code={code}
          label={m.name}
          numberStyle={form.numberStyle}
          placeholder={m.unit || (m.format === "currency" ? "€" : m.format === "percent" ? "%" : "Value")}
          named={extras && named ? { metricId: extras.metricId, period: named.start } : null}
          offer={offer}
          intro={
            <>
              <div className="text-xs text-muted-foreground">Hi {person.name.split(" ")[0]}, please report</div>
              <h1 className="mt-1 text-xl font-semibold">{m.name}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{m.description}</p>
            </>
          }
          rule={RULE_PLAIN[choiceOf(m)]}
          // Said of the running period only: the answer it speaks of was for that one.
          answered={form.answeredOn != null && (
            <p role="status" className="mt-3 rounded-lg border px-3 py-2 text-sm">
              Already answered{form.answeredOn in SOURCE_LABEL ? ` on ${SOURCE_LABEL[form.answeredOn as keyof typeof SOURCE_LABEL]}` : ""}. Please note: {RULE_PLAIN[choiceOf(m)]}.
            </p>
          )}
          next={extras?.next ? { href: recordValueHref(extras.next.slug, extras.next.period), name: extras.next.name, periodLabel: extras.next.periodLabel } : null}
          nothingDue={extras !== null && extras.next === null}
          notes={form.notes}
          steps={form.steps}
          polarity={m.polarity}
          last={form.last ? { period: periodLabel(form.last.period, m.period, form.yearStart), value: form.last.value, note: form.last.note } : null}
          question={CHECK_IN_QUESTION}
        >
          {form.standingInFor && <StandInNote name={form.standingInFor} />}
        </SubmitForm>
      </div>
      {whatsapp?.whatsAppOn && <WhatsAppConnect code={code} linked={whatsapp.linked} help={whatsapp.help} />}
      {telegram?.telegramOn && <TelegramConnect code={code} linked={telegram.linked} help={telegram.help} />}
      {teams?.teamsOn && <TeamsConnect code={code} linked={teams.linked} help={teams.help} />}
      <p className="mt-4 text-center text-xs text-muted-foreground">
        This is your own link for {m.name}; anyone with it can submit. <Link href={`/metrics/${m.slug}`} className="underline max-sm:flex max-sm:min-h-11 max-sm:items-center max-sm:justify-center">Open metric</Link>
      </p>
      {look.footer && <p className="mt-2 text-center text-xs text-muted-foreground">{look.footer}</p>}
    </div>
    </LookScope>
  );
}
