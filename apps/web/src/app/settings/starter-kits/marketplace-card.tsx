"use client";
// A Marketplace Starter Kit as a card (specs 0072, 0140 and 0143; GLOSSARY: Marketplace, Starter Kit, New creator,
// Sample Data), looking as on the Marketplace: screenshot, logo, name, publisher with its mark, three lines, rating and
// price, and whether the Workspace has it. A kit without a screenshot shows a quiet box of the same size with its
// logo, else a package icon (Ziffr's mark only for Ziffr's kits). The card leads to the kit's page. The listing is not signed: all of it is shown as text, and its pictures
// come from this server, never from the Marketplace's address.
import { PICTURE_GROUND } from "@/app/settings/starter-kits/pack-logo";
import { Component, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Check, Package, Star } from "lucide-react";
import type { KitAbout } from "@ziffr/core/kit-browse";
import type { MarketplaceListing } from "@ziffr/core/marketplace";
import type { PackCardDrawing } from "@ziffr/core/marketplace-drawings";
import type { NumberStyle } from "@ziffr/core/number-style";
import { packSample } from "@ziffr/core/pack-sample";
import { drawMarketplacePacks } from "@/app/pack-actions";
import { DashboardTemplatePreview } from "@/components/preview";
import { unwrap } from "@/lib/action-error";
import { Wordmark } from "@/components/wordmark";
import { useBoxSize } from "@/views/use-box-size";
import { cn } from "@/lib/utils";

/** Where this server serves a picture a listing names. */
const pictureUrl = (path: string) => `/api/marketplace/picture?path=${encodeURIComponent(path)}`;

/** The screenshot a card shows: the first that is not of a phone, else the first. */
export const cardShot = (l: Pick<MarketplaceListing, "screenshots">) => l.screenshots?.find((s) => !s.phone) ?? l.screenshots?.[0];

/** Where a kit's own page is; its name goes with it, so that the page finds it beyond the newest list. */
const kitPagePath = (l: Pick<MarketplaceListing, "id" | "name">) => `/settings/starter-kits/kit/${l.id}?q=${encodeURIComponent(l.name)}`;

/** A picture that leaves its room to `fallback` when it cannot be shown. */
export function ListedPicture({ path, alt, className, fallback = null }: { path?: string; alt: string; className?: string; fallback?: React.ReactNode }) {
  const [broken, setBroken] = useState<string>();
  if (!path || broken === path) return fallback;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={pictureUrl(path)} alt={alt} loading="lazy" className={className} onError={() => setBroken(path)} />;
}

/** Who made a kit, as the Marketplace says it: a check mark for Ziffr and partners, the word for anyone else. */
export function PublisherName({ listing: l, kit }: { listing: Pick<MarketplaceListing, "author">; kit: Pick<KitAbout, "author"> }) {
  const vouched = kit.author !== "community";
  return (
    <span className={cn("inline-flex items-center gap-1 [overflow-wrap:anywhere]", vouched && "font-medium text-foreground")}>
      {kit.author === "ziffr" ? "Ziffr" : l.author}
      {vouched ? <span className="inline-grid size-[15px] shrink-0 place-items-center rounded-full bg-good text-card" title={kit.author === "ziffr" ? "From Ziffr" : "Partner"}><Check aria-hidden className="size-2.5" strokeWidth={3.5} /><span className="sr-only">{kit.author === "ziffr" ? "from Ziffr" : "Partner"}</span></span> : " · Community"}
    </span>
  );
}

/** The rating in words and a star; nothing without a rating. */
export function RatingWords({ listing: l }: { listing: Pick<MarketplaceListing, "ratingCount" | "ratingAverage"> }) {
  if (!l.ratingCount || !l.ratingAverage) return null;
  return <span className="inline-flex items-center gap-1"><Star aria-hidden className="size-3.5 fill-primary text-primary" /><span className="sr-only">Rated </span><span className="fig">{l.ratingAverage.toFixed(1)}</span><span className="sr-only"> of 5</span> <span>({l.ratingCount} {l.ratingCount === 1 ? "rating" : "ratings"})</span></span>;
}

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
    <div className="border-b border-border bg-[var(--muted)] p-2" data-card-picture>
      <div ref={box} className="mx-auto flex aspect-[2/1] w-full max-w-[15rem] items-center justify-center overflow-hidden sm:max-w-[18rem]">
        {drawing?.picture && w > 0 && <Picture picture={drawing.picture} viewer={viewer} numberStyle={numberStyle} width={w} />}
      </div>
    </div>
  );
}

/** The picture of a Pack in the New dashboard dialog, drawn with Sample Data: its room while the drawing is on its way
 * (`undefined`), nothing for a Pack without one or a drawing that cannot be drawn. */
export function PackCardPicture({ name, drawing, viewer, numberStyle }: { name: string; drawing: PackCardDrawing | null | undefined; viewer: string; numberStyle: NumberStyle }) {
  return <PlainWhenBroken key={name}><CardPicture drawing={drawing} viewer={viewer} numberStyle={numberStyle} /></PlainWhenBroken>;
}

/** Stands for a kit without a logo. Never Ziffr's mark: that would vouch for someone else's kit. */
const NoLogo = () => <Package aria-hidden className="size-12 opacity-35" />;

/** What stands where a screenshot would, at the same size: a quiet box with the kit's logo, else a package icon. */
export function NoShot({ logo, className }: { logo: React.ReactNode; className?: string }) {
  return <div data-no-shot className={cn("grid place-items-center overflow-hidden bg-muted", className)}>{logo || <NoLogo />}</div>;
}

/** What a card shows at its top: the screenshot, else the box in its place. */
export function CardCover({ shot, logo }: { shot?: string; logo: React.ReactNode }) {
  return <ListedPicture path={shot} alt="" className="h-[140px] w-full border-b border-border bg-muted object-cover object-left-top" fallback={<NoShot logo={logo} className="h-[140px] border-b border-border" />} />;
}

// How a card answers the pointer and the keyboard: an edge and a deeper shadow, nothing that moves (a card or button that
// shifts under a press loses the click). `.stock` is unlayered CSS and sets box-shadow itself, hence the `!`.
export const CARD_LIT = "outline-1 outline-transparent transition-[box-shadow,outline-color] duration-[var(--dur-short)] motion-reduce:transition-none "
  + "hover:outline-primary/60 hover:[box-shadow:var(--card-edge,0_0_0_1px_var(--border)),var(--shadow-card),var(--shadow-card)]! "
  + "has-focus-visible:outline-primary/60 has-focus-visible:[box-shadow:var(--card-edge,0_0_0_1px_var(--border)),var(--shadow-card),var(--shadow-card)]!";

/** The mark on a card of a Pack the Workspace has. */
export const InstalledMark = () => <span className="flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-normal"><Check aria-hidden className="size-3" /> Installed</span>;

/** One Marketplace Pack as a card; the whole card leads to its page. */
export function MarketplacePackCard({ listing: l, kit, line, heart, drawing, because, installed, update }: {
  listing: MarketplaceListing; installed: boolean;
  /** The Marketplace has a newer version of the installed kit. */
  update?: boolean;
  /** What the kit is filtered and labelled by. */
  kit: KitAbout;
  /** The short sentence this Ziffr ships for one of its own kits; a moderator's description comes first. */
  line?: string;
  /** The Favourite button. */
  heart?: React.ReactNode;
  drawing: PackCardDrawing | null | undefined;
  /** Why the Pack is suggested for this Workspace, in words. */
  because?: string;
}) {
  const shot = cardShot(l);
  const none = kit.author === "ziffr" ? <Wordmark markOnly className="size-12 opacity-35 grayscale" /> : <NoLogo />;
  const logo = l.icon ? <ListedPicture path={l.icon} alt="" className={cn("size-20 rounded-lg border border-border object-contain p-2", PICTURE_GROUND)} fallback={none} /> : none;
  return (
    <li data-kit={drawingName(l)} className={cn("stock group/card relative flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-card)] text-sm", CARD_LIT)}>
      <CardCover shot={shot?.path} logo={logo} />
      <div className="flex items-start gap-2.5 px-4 pt-3.5 pb-0.5">
        {l.icon && shot && <ListedPicture path={l.icon} alt="" className={cn("size-10 shrink-0 rounded-lg border border-border object-contain p-1", PICTURE_GROUND)} />}
        <div className="min-w-0 flex-1">
          <h3 className="text-base leading-snug font-semibold [overflow-wrap:anywhere]">
            {/* The card's one link, stretched over all of it. */}
            <Link href={kitPagePath(l)} className="after:absolute after:inset-0 after:z-10">{l.name}</Link>
          </h3>
          <p className="text-[0.8125rem] text-muted-foreground"><PublisherName listing={l} kit={kit} /></p>
        </div>
        {heart && <span className="-mt-2 -mr-3">{heart}</span>}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 px-4 pt-2 pb-3.5">
        <p className="line-clamp-3 text-muted-foreground [overflow-wrap:anywhere]">{l.description ?? line ?? drawing?.line ?? l.summary}</p>
        {because && <p className="text-xs text-muted-foreground">Suggested: matches {because}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-2">
          <p className="font-[550] [overflow-wrap:anywhere]">{l.priceText ?? (kit.priced ? "Paid" : "Free")}</p>
          <p className="text-xs text-muted-foreground"><RatingWords listing={l} /></p>
          {l.newCreator && <span className="rounded-full border border-input px-2 py-0.5 text-xs">New creator</span>}
          <span className="ml-auto flex items-center gap-1">
            {installed && <InstalledMark />}
            {update && <span className="rounded-full bg-muted px-2 py-0.5 text-xs">Update</span>}
          </span>
        </div>
      </div>
    </li>
  );
}
