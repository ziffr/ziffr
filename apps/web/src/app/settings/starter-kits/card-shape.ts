// The shape of a Starter Kit card (spec 0143; GLOSSARY: Starter Kit): the grid, the card without box or shadow, and the
// thin border round its picture. Kept apart from the cards so that every list of them takes the same shape.

/** The grid of every list of Starter Kit cards. */
export const KIT_GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,max(17rem,calc(50%-0.625rem))),1fr))] gap-x-5 gap-y-7";

/** A card. The keyboard's ring goes round all of it, as its one link is stretched over it. */
export const KIT_CARD = "group/card relative flex min-w-0 flex-col rounded-lg text-sm has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-4 has-[a:focus-visible]:outline-ring";

/** What leads a card: the thin border round its picture, which answers the pointer. */
export const KIT_COVER = "aspect-[16/10] w-full overflow-hidden rounded-lg border border-border bg-muted group-hover/card:border-primary/60";
