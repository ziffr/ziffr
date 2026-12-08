"use client";
// The card of a Marketplace Pack (spec 0072; GLOSSARY: Marketplace, Pack, New creator, Sample Data): a small dashboard
// drawn with Sample Data, the name, one sentence and whether the Workspace has it; a community Pack also names its
// author. Name and sentence show at once from the listing; the picture follows when the Installation has fetched and
// checked the Pack's file, and a Pack without one has a plain card. The listing is not signed: all of it is shown as
// text. The browser only names Packs and versions.
import { Component, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import type { MarketplaceListing } from "@ziffr/core/marketplace";
import type { PackCardDrawing } from "@ziffr/core/marketplace-drawings";
import type { NumberStyle } from "@ziffr/core/number-style";
import { packSample } from "@ziffr/core/pack-sample";
import { drawMarketplacePacks } from "@/app/pack-actions";
import { DashboardTemplatePreview } from "@/components/preview";
import { unwrap } from "@/lib/action-error";
import { useBoxSize } from "@/views/use-box-size";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** How many Packs one question names. Server actions run one at a time, so a press waits for at most one question. */
const BATCH = 4;
/** Units that only repeat what a Metric's name says ("people", "deals"): left off the card, whose widgets are too narrow
 * for them. Money, percentages and time stay. */
const COUNTED = /^(?!(hours|days|months|times)$)[a-z]{3,}$/i;

/** What is known of each card's drawing, by `drawingName`: not there while it is on its way, null for a plain card. */
export type CardDrawings = Readonly<Record<string, PackCardDrawing | null>>;
/** What a Pack's drawing is kept by. */
export const drawingName = (l: Pick<MarketplaceListing, "id" | "version">) => `${l.id}@${l.version}`;

/** Asks for the drawings of the Packs shown, a few at a time and in the order given. A question that fails leaves plain
 * cards. */
export function useCardDrawings(packs: Pick<MarketplaceListing, "id" | "version">[]): CardDrawings {
  const [drawn, setDrawn] = useState<CardDrawings>({});
  const answered = useRef(new Set<string>());
  const shown = packs.map(drawingName).join(" ");
  useEffect(() => {
    let left = false;
    const missing = shown.split(" ").filter((n) => n && !answered.current.has(n));
    void (async () => {
      for (let i = 0; i < missing.length && !left; i += BATCH) {
        const names = missing.slice(i, i + BATCH);
        let got: (PackCardDrawing | null)[] = [];
        try {
          got = unwrap(await drawMarketplacePacks(names.map((n) => ({ packId: n.slice(0, n.lastIndexOf("@")), version: n.slice(n.lastIndexOf("@") + 1) }))));
        } catch { /* plain cards */ }
        // Kept also when the list has changed meanwhile: it is the same Pack's drawing.
        for (const n of names) answered.current.add(n);
        setDrawn((d) => ({ ...d, ...Object.fromEntries(names.map((n, k) => [n, got[k] ?? null])) }));
      }
    })();
    return () => { left = true; };
  }, [shown]);
  return drawn;
}

// A drawing that cannot be drawn leaves the card plain, never the list broken.
class PlainWhenBroken extends Component<{ children: React.ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  render() { return this.state.broken ? null : this.props.children; }
}

function Picture({ picture, viewer, numberStyle, width }: { picture: NonNullable<PackCardDrawing["picture"]>; viewer: string; numberStyle: NumberStyle; width: number }) {
  const sample = useMemo(() => {
    const s = packSample(picture.sample.pack, picture.sample.metrics);
    return { ...s, data: { ...s.data, metrics: s.data.metrics.map((m) => (m.unit && COUNTED.test(m.unit) ? { ...m, unit: "" } : m)) } };
  }, [picture.sample]);
  return <DashboardTemplatePreview template={picture} viewer={viewer} numberStyle={numberStyle} pack={sample} width={width} columns={4} unmarked />;
}

function CardPicture({ drawing, viewer, numberStyle }: { drawing: PackCardDrawing | null | undefined; viewer: string; numberStyle: NumberStyle }) {
  const [box, { w }] = useBoxSize<HTMLDivElement>();
  // The room is held while the picture is on its way, so a card does not jump when it arrives.
  if (drawing !== undefined && !drawing?.picture) return null;
  return (
    <div
      // A card's tile is narrow: a large amount shrinks so its unit stays beside it. The tile's headline figure is found
      // by its own size class, so that the Views draw as before everywhere.
      className="border-b border-border bg-[var(--muted)] p-2 [&_span[class*=text-3xl]]:text-[length:min(var(--text-3xl),15cqw)] [&_span[class*=text-3xl]]:whitespace-nowrap"
      data-card-picture
    >
      <div ref={box} className="mx-auto flex aspect-[2/1] w-full max-w-[15rem] items-center justify-center overflow-hidden sm:max-w-[18rem]">
        {drawing?.picture && w > 0 && <Picture picture={drawing.picture} viewer={viewer} numberStyle={numberStyle} width={w} />}
      </div>
    </div>
  );
}

/** The picture on a Pack's card, drawn with Sample Data: its room while the drawing is on its way (`undefined`),
 * nothing for a Pack without one or a drawing that cannot be drawn. */
export function PackCardPicture({ name, drawing, viewer, numberStyle }: { name: string; drawing: PackCardDrawing | null | undefined; viewer: string; numberStyle: NumberStyle }) {
  return <PlainWhenBroken key={name}><CardPicture drawing={drawing} viewer={viewer} numberStyle={numberStyle} /></PlainWhenBroken>;
}

// How a card answers the pointer and the keyboard: an edge and a deeper shadow, nothing that moves (a card or button that
// shifts under a press loses the click). `.stock` is unlayered CSS and sets box-shadow itself, hence the `!`.
const CARD_LIT = "outline-1 outline-transparent transition-[box-shadow,outline-color] duration-[var(--dur-short)] motion-reduce:transition-none "
  + "hover:outline-primary/60 hover:[box-shadow:var(--card-edge,0_0_0_1px_var(--border)),var(--shadow-card),var(--shadow-card)]! "
  + "has-focus-visible:outline-primary/60 has-focus-visible:[box-shadow:var(--card-edge,0_0_0_1px_var(--border)),var(--shadow-card),var(--shadow-card)]!";

/** One Marketplace Pack in a list; the whole card opens it. */
export function MarketplacePackCard({ listing: l, drawing, because, installed, pending, onOpen, viewer, numberStyle }: {
  listing: MarketplaceListing; drawing: PackCardDrawing | null | undefined; installed: boolean;
  /** Why the Pack is suggested for this Workspace, in words. */
  because?: string;
  /** A Pack is being opened: no second one is asked for. */
  pending: boolean; onOpen: () => void; viewer: string; numberStyle: NumberStyle;
}) {
  const community = !l.id.startsWith("ziffr/");
  return (
    <li className={cn("stock group/card relative flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-card)] text-sm", CARD_LIT)}>
      <PackCardPicture name={drawingName(l)} drawing={drawing} viewer={viewer} numberStyle={numberStyle} />
      <div className="flex flex-1 flex-col gap-0.5 px-3 py-2">
        <div className="flex flex-wrap items-start justify-between gap-x-2">
          <h4 className="min-w-0 text-base leading-snug font-medium [overflow-wrap:anywhere]">
            {/* The button is stretched over the card. aria-haspopup also keeps Button's press-down shift off it: while
                shifted, the stretched area would shrink to the name, and a press beside the name would never click. */}
            <Button type="button" aria-haspopup="dialog" variant="ghost" size="text"className="font-medium hover:bg-transparent after:absolute after:inset-0 after:z-10 aria-disabled:after:cursor-progress" aria-disabled={pending || undefined} onClick={() => { if (!pending) onOpen(); }}>{l.name}</Button>
          </h4>
          {installed && <span className="flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs"><Check aria-hidden className="size-3" /> Installed</span>}
        </div>
        <p className="leading-snug text-muted-foreground [overflow-wrap:anywhere]">{l.description ?? drawing?.line ?? l.summary}</p>
        {because && <p className="text-xs text-muted-foreground">Matches {because}</p>}
        {community && (
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            <span>By {l.author}</span>
            {l.newCreator && <span className="rounded-full border border-input px-2 py-0.5 text-foreground">New creator</span>}
          </p>
        )}
        {/* Says that there is more to see. Only a picture of a button: the card's one button lies over it. */}
        <div aria-hidden className="mt-auto pt-2">
          <span className={cn(buttonVariants({ variant: "outline", size: "sm" }), "group-hover/card:bg-muted group-has-focus-visible/card:bg-muted")}>Details <ArrowRight /></span>
        </div>
      </div>
    </li>
  );
}
