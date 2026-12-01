"use client";
import dynamic from "next/dynamic";
import type { CanvasData, Group, Share, SlideBody, Widget } from "@ziffr/core/types";
import type { DeckTemplateSummary } from "@ziffr/core/deck-templates";
import { Bone } from "@/components/skeleton";
import type { DeckSeed } from "@/decks/layouts";
import type { DeckAddition } from "@ziffr/core/deck-additions";
import type { SnapshotSlides } from "@ziffr/core/deck-snapshots";
import type { Kept } from "@/decks/kept/kept-drawing";

// tldraw is browser-only.
const DeckEditor = dynamic(() => import("./editor").then((m) => m.DeckEditor), {
  ssr: false,
  loading: () => <Bone className="h-[calc(100vh-12rem)] w-full" />,
});

export function DeckEditorLoader(props: { deck: { id: number; name: string; document: unknown; theme_id: number | null; font_set?: string | null; footer: string | null }; data: CanvasData; saved: Widget[]; sharing: { shares: Share[]; groups: Group[]; ownerId: string; canInvite?: boolean; reveals: Record<string, string[]> } | null; seed?: DeckSeed | null; templateSeed?: { slides: SlideBody[]; fills: number[][] } | null; deckTemplates?: Pick<DeckTemplateSummary, "id" | "name" | "description" | "slots">[]; addition?: DeckAddition | null; snapshot?: SnapshotSlides | null; kept: Kept }) {
  return <DeckEditor {...props} />;
}
