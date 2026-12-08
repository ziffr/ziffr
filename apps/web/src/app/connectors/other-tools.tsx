// The top of Connectors → Channels (#2290; GLOSSARY: MCP Server, Feed, Webhook, Personal Webhook): the ways Ziffr works
// with other tools, the AI assistant first. It only lays out what it is given: the page decides by role, demo and the
// core's Webhook rules which entries a person gets, so none leads to a refusal. Each destination checks again.
import Link from "next/link";
import { ArrowDownToLine, Bot, Webhook } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TAP } from "./channel-row";

const DOCS = "https://docs.ziffr.net";

type Entry = { id: string; Icon: typeof Bot; title: string; sentence: string; href: string; action: string; guide: string };

/** The entries for a person. `assistant` and `feeds`: whether they may connect one, and set up Feeds. `webhooks`: which kind they may add, if any. */
export function OtherTools({ assistant, feeds, webhooks }: { assistant: boolean; feeds: boolean; webhooks: "workspace" | "personal" | null }) {
  const entries: Entry[] = [];
  if (assistant) entries.push({ id: "assistant", Icon: Bot, title: "Connect an AI assistant", sentence: "Ask Claude or another assistant to look up numbers and record them.", href: "/settings/assistants", action: "Connect an assistant", guide: `${DOCS}/user-guide/your-settings/#connecting-an-assistant` });
  entries.push({ id: "numbers-in", Icon: ArrowDownToLine, title: "Get numbers in", sentence: feeds ? "Let a Feed or your own program send values from another system." : "Let a program or an automation send values through the API.", href: "/connectors/send", action: "Send values", guide: feeds ? `${DOCS}/feeds/connect-any-system/` : `${DOCS}/api/guide/` });
  if (webhooks === "workspace") entries.push({ id: "webhooks", Icon: Webhook, title: "Send events out", sentence: "A Webhook tells another system when a value is recorded or a task is done.", href: "/settings/webhooks", action: "Set up Webhooks", guide: `${DOCS}/webhooks/webhooks/` });
  if (webhooks === "personal") entries.push({ id: "webhooks", Icon: Webhook, title: "Send events out", sentence: "A Personal Webhook sends your tasks, Alerts and picked values to your own tool.", href: "/settings/your-webhooks", action: "Your Webhooks", guide: `${DOCS}/user-guide/your-settings/#your-webhooks` });
  return (
    <ul aria-label="Work with other tools" className="grid gap-2 pb-4 md:grid-cols-3 md:gap-3">
      {entries.map(({ id, Icon, title, sentence, href, action, guide }) => (
        // The assistant is the one the eye goes to first: a strong border and the filled button.
        <li key={id} className={cn("stock flex min-w-0 flex-col gap-1.5 rounded-[var(--radius-card)] p-4 text-sm", id === "assistant" && "border-2 border-primary")}>
          <h2 className="flex items-center gap-2 font-medium"><Icon aria-hidden className="size-4 shrink-0" /> {title}</h2>
          <p className="grow text-muted-foreground">{sentence}</p>
          <div className="flex flex-wrap items-center gap-x-4 pt-1">
            <Link href={href} className={cn(buttonVariants({ variant: id === "assistant" ? "default" : "outline", size: "sm" }), TAP)}>{action}</Link>
            <a href={guide} target="_blank" rel="noreferrer" aria-label={`How to: ${title}`} className={cn("inline-flex min-h-8 items-center underline", TAP)}>How to</a>
          </div>
        </li>
      ))}
    </ul>
  );
}
