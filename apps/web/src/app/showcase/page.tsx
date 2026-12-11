// The front page of a Showcase Installation (GLOSSARY: Access Word, Showcase; spec 0098 ticket 5): one field for the word that opens
// a Showcase. It says nothing about which Showcases exist, and a word that fails gets the same line whatever the reason. Where
// Showcases are off it is not here at all (404). It holds no data of anyone: the words are the same for every visitor.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { showcasesAreOn } from "@ziffr/core/showcase-switch";
import { newWorkChallenge, workBits } from "@ziffr/core/showcase-work";
import { AuthHeading, AuthNotice, AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { openShowcaseWithWord } from "./actions";
import { WorkField } from "./work-field";

export const dynamic = "force-dynamic";
/** Not for a search engine: a Showcase is shown to the people who were given its word. */
export const metadata: Metadata = { title: "Open a Showcase", robots: { index: false, follow: false } };

/** Asks for the word. */
export default async function ShowcaseFrontPage({ searchParams }: { searchParams: Promise<{ no?: string }> }) {
  if (!(await showcasesAreOn().catch(() => false))) notFound();
  const { no } = await searchParams;
  // The lever of decision 34: off unless an Installation Admin sets it.
  const bits = await workBits().catch(() => 0);
  return (
    <AuthShell>
      <AuthHeading title="Open a Showcase">Type the word you were given. It opens a made-up company to look around in. Nothing you do there reaches a real person.</AuthHeading>
      {no ? <AuthNotice>That word does not open anything. Check it and try again.</AuthNotice> : null}
      <form action={openShowcaseWithWord} className="space-y-3">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Your word</span>
          <Input name="word" required autoFocus autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={80} placeholder="abcd-efgh-jkmn-pqrs-tuvw" aria-describedby="word-help" className="font-mono max-md:h-11" />
          <span id="word-help" className="mt-1 block text-xs text-muted-foreground">Letters and numbers; dashes and spaces do not matter.</span>
        </label>
        {bits > 0 ? <WorkField bits={bits} challenge={newWorkChallenge()} /> : <Button type="submit" size="lg" className="w-full max-md:min-h-11">Open</Button>}
      </form>
      <p className="mt-4 text-xs text-muted-foreground">We note that a Showcase was opened, when, and which pages, not who you are. The note is deleted after 90 days.</p>
    </AuthShell>
  );
}
