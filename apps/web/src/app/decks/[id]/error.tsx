"use client";
import { startTransition } from "react";
import { useRouter } from "next/navigation";
import ScreenError from "@/app/error";

/** A deck page (GLOSSARY: Deck) that could not be read: the shared error screen, whose Try again asks the server again.
 * `reset` alone would show the same failed answer (#2240). */
export default function DeckError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  return <ScreenError error={error} reset={() => startTransition(() => { router.refresh(); reset(); })} />;
}
