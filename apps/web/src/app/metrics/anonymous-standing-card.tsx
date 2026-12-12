// Where your company stands among peers (GLOSSARY: Anonymous standing; spec 0097 Part B, ticket 9): the company's own look at the view its fund
// published to it. Everything shown is already reduced by `myAnonymousStandings`: the company's own value, a band, the count as a range, and
// (from 7 and 10 companies) a rounded middle and middle half. No other company's number or name is ever here. Shown only to members
// of the company; the card is empty for everyone else, and for a view that is not available it says one plain line, never why.
import { myAnonymousStandings, type AnonymousStanding } from "@ziffr/ee-peer-standing";
import { PageCard } from "@/components/page-templates";
import { currentActor } from "@/lib/viewer";
import { getNumberStyle, getYearStart } from "@/lib/data";
import { formatValue } from "@ziffr/core/format";
import { periodLabel } from "@ziffr/core/periods";

/** The cards of the views given to this Workspace, or nothing when there are none. */
export async function AnonymousStandingCards() {
  const actor = await currentActor();
  const standings = await myAnonymousStandings(actor);
  if (standings.length === 0) return null;
  const [style, yearStart] = await Promise.all([getNumberStyle(), getYearStart()]);
  return (
    <>
      {standings.map((s, i) => (
        <PageCard key={i} title="Where you stand among peers">
          <div className="min-w-0 space-y-2 px-(--card-spacing) text-sm">
            {s.ok ? <Shown s={s} style={style} yearStart={yearStart} /> : <p className="text-muted-foreground">{s.message}</p>}
          </div>
        </PageCard>
      ))}
    </>
  );
}

function Shown({ s, style, yearStart }: { s: Extract<AnonymousStanding, { ok: true }>; style: Parameters<typeof formatValue>[2]; yearStart: Parameters<typeof periodLabel>[2] }) {
  const write = (v: number) => formatValue(s.measure, v, style);
  return (
    <>
      {s.metric !== null && s.own !== null && <p className="[overflow-wrap:anywhere]"><span className="font-medium">{s.metric}</span>: {write(s.own)} ({periodLabel(s.period, s.measure.period, yearStart)})</p>}
      {s.band !== null && <p>You are in the <span className="font-medium">{s.band}</span> of {s.companies} companies.</p>}
      {s.middle !== null && <p>The middle is about {write(s.middle)}.</p>}
      {s.middleHalf !== null && <p>The middle half is about {write(s.middleHalf.low)} to {write(s.middleHalf.high)}.</p>}
      <p className="text-muted-foreground">No company is named and none of their numbers is shown. The figures are rounded and stay as first shown until your fund publishes again.</p>
    </>
  );
}
