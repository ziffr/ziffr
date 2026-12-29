"use client";
// Next steps after an Automation Template download (spec 0043; GLOSSARY: Automation Template, Feed, Feed Key): the numbered
// steps with this person's own values in them (written once, docs/automations/template-steps.json, filled in by the core),
// a link to where the Feed Key is made, what to watch on the first run, and a button that emails the same steps to the
// signed-in person's own address. The mail never holds a key; the core limits it to a few an hour.
import { joinedWords } from "@ziffr/core/pack-join-words";
import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { Mail } from "lucide-react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button, buttonVariants } from "@/components/ui/button";
import { emailTemplateSteps } from "@/app/feed-template-actions";
import type { TemplateSteps } from "@ziffr/core/template-steps";

/** The page where a Feed Key is made. */
const FEED_KEYS_HREF = "/connectors/coming-in/feeds";
/** The shape of a Feed id (as the core makes it); the check link is built only from one. Kept here because a client component must not import the core's server code. */
const FEED_ID = /^(feed-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LINK_CLASS = buttonVariants({ variant: "link", size: "sm" }) + " h-auto p-0 align-baseline text-xs max-md:min-h-11";

/** Writes a step's **bold** and `code` marks as elements (never as HTML: the text is not trusted to hold none). */
function marked(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean).map((part, i) => {
    if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`")) return <code key={i} className="break-all">{part.slice(1, -1)}</code>;
    return part;
  });
}

/** What the email needs to name: the tool and template, the Metrics and the Feed the person downloaded for. */
export type StepsFor = { tool: "n8n" | "make" | "zapier"; template: string; metrics: number[]; feedId: string; /** The downloaded file already holds its Feed Key. */ keyInFile?: boolean };

/** The steps, the link to make a Feed Key, the first-run list and the "Email me these steps" button. */
export function TemplateNextSteps({ next, mail, joined = [] }: { next: TemplateSteps; mail: StepsFor; /** The Workflows that making these put Metrics on. */ joined?: string[] }) {
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  const send = () => start(async () => {
    try {
      unwrap(await emailTemplateSteps(mail));
      setSent(true);
      toast.success("Sent to your own email address");
    } catch (e) {
      toast.error("Not sent", { description: shown(e) });
    }
  });
  // A fixed path of this site with the Feed's id; an id that is not one gives no link (the step's text still says where).
  const checkHref = FEED_ID.test(mail.feedId) ? `${FEED_KEYS_HREF}?check=${mail.feedId.toLowerCase()}` : null;
  const keyHref = FEED_ID.test(mail.feedId) ? `${FEED_KEYS_HREF}?feed=${mail.feedId.toLowerCase()}` : FEED_KEYS_HREF;
  return (
    <section className="space-y-2" aria-label="Next steps">
      {joined.length > 0 && <p role="status" className="break-words text-xs">{joinedWords(joined)}</p>}
      <h3 className="text-xs font-medium">Next steps</h3>
      <ol className="list-decimal space-y-2 pl-5 text-xs">
        {next.steps.map((s, i) => (
          <li key={i} className="break-words">
            {marked(s.text)}
            {s.link === "feeds" && <> <Link href={keyHref} className={LINK_CLASS}>Make a Feed Key</Link></>}
            {s.link === "check" && checkHref && <> <Link href={checkHref} className={LINK_CLASS}>Open Check my setup</Link></>}
          </li>
        ))}
      </ol>
      {next.tried && <p className="text-xs text-muted-foreground">{next.tried}</p>}
      {next.watch.length > 0 && (
        <>
          <h3 className="text-xs font-medium">On the first run, watch for</h3>
          <ul className="list-disc space-y-1 pl-5 text-xs">{next.watch.map((w, i) => <li key={i} className="break-words">{marked(w)}</li>)}</ul>
        </>
      )}
      <div className="space-y-1">
        <Button type="button" size="sm" variant="outline" className="max-md:h-11" disabled={pending || sent} onClick={send}><Mail aria-hidden /> {sent ? "Sent to your email" : "Email me these steps"}</Button>
        <p className="text-xs text-muted-foreground">Goes to your own address only, and holds no Feed Key.</p>
      </div>
    </section>
  );
}
