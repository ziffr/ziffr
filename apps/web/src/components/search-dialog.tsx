"use client";
// The search in the sidebar (tickets #412, #530; GLOSSARY: Search, Metric, Archived Metric, Period Record, Workflow,
// Group): opened with ⌘K or Ctrl+K, it finds Metrics, dashboards, decks, Workflows, people and Groups by name,
// "Metric + period" for words such as "churn march 2026", every page by name and plain words ("invite", "webhook"), and
// commands: New metric, Record a value for a Metric you submit, Switch Workspace, Toggle sidebar. Opened empty it shows
// the recent items (kept in this browser, under this person) and the commands. Keyboard first: type, arrows, Enter, Esc.
// An ARIA combobox over a listbox with groups; results are asked for after a short pause in typing, and an answer that
// arrives late for words no longer typed is dropped. The server decides what may be seen and done.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Search } from "lucide-react";
import { searchEverything, searchStart, type SearchRow } from "@/app/search-actions";
import { switchWorkspace } from "@/app/auth-actions";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import type { Account } from "@/components/nav-parts";
import { usePhoneMenu } from "@/components/phone-menu";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { told } from "@/lib/action-toast";
import { matchEntries, type Entry } from "@/lib/search-entries";
import { pickAppearance } from "@/components/appearance-menu";
import { APPEARANCES, APPEARANCE_WORDS } from "@ziffr/core/appearance";
import { cn } from "@/lib/utils";

/** The window event that opens the search from another button. */
export const OPEN_SEARCH = "ziffr:search";

/** How long typing pauses before a search is asked for. */
const PAUSE_MS = 200;
/** How many recent items are kept and shown. */
const RECENT = 5;

/** The groups of the list, in the order they are shown. */
const GROUPS = ["Recent", "Commands", "Pages", "Metrics", "Tags", "Dashboards", "Decks", "Workflows", "People", "Groups"] as const;
type Group = (typeof GROUPS)[number];

/** One line of the list: where it leads (`href`) or what it does (`run`). */
type Item = { key: string; group: Group; label: string; hint?: string; archived?: boolean; href?: string; run?: () => void };

const KIND_GROUP: Record<SearchRow["kind"], Group> = { command: "Commands", record: "Commands", page: "Pages", metric: "Metrics", period: "Metrics", tag: "Tags", dashboard: "Dashboards", deck: "Decks", workflow: "Workflows", person: "People", group: "Groups" };

/** One line of the list: a ghost button's look, laid out as a row of words with the hint at its end. */
const ROW = "flex h-auto w-full items-baseline justify-start gap-2 px-2 py-2 text-left font-normal max-sm:min-h-11 max-sm:items-center";

/** A row from the server as a line of the list. */
function itemOf(r: SearchRow): Item {
  const key = `${r.kind}-${"id" in r ? r.id : "slug" in r ? r.slug : ""}-${r.href}`;
  const group = KIND_GROUP[r.kind];
  switch (r.kind) {
    case "period": return { key, group, label: `${r.name}${r.hint ? ` (${r.hint})` : ""} · ${r.label}`, hint: "Value", archived: r.archived, href: r.href };
    case "metric": return { key, group, label: `${r.name}${r.hint ? ` (${r.hint})` : ""}`, hint: r.tag ? `Tag: ${r.tag}` : r.otherName ? `Other name: ${r.otherName}` : "Metric", archived: r.archived, href: r.href };
    case "tag": return { key, group, label: `Tag: ${r.name} (${r.metrics} ${r.metrics === 1 ? "Metric" : "Metrics"})`, hint: "Tag", href: r.href };
    case "record": return { key, group, label: `Record a value for ${r.name}`, href: r.href };
    case "person": return { key, group, label: r.you ? `${r.name} (you)` : r.name, hint: r.contact ? "Contact" : "Member", href: r.href };
    case "group": return { key, group, label: r.name, hint: "Group", href: r.href };
    case "workflow": return { key, group, label: r.name, hint: "Workflow", href: r.href };
    case "dashboard": return { key, group, label: r.name, hint: "Dashboard", href: r.href };
    case "deck": return { key, group, label: r.name, hint: "Deck", href: r.href };
    default: return { key, group, label: r.label, hint: r.kind === "page" ? r.hint : undefined, href: r.href };
  }
}

/** The recent items kept in this browser for one person; anything unreadable counts as none. */
function readRecent(key: string): Item[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(`ziffr:recent:${key}`) ?? "[]");
    if (!Array.isArray(list)) return [];
    return list.flatMap((x): Item[] => typeof x?.label === "string" && typeof x?.href === "string" && x.href.startsWith("/") && !/^\/[/\\]/.test(x.href) ? [{ key: `recent-${x.href}`, group: "Recent", label: x.label.slice(0, 120), hint: typeof x.hint === "string" ? x.hint.slice(0, 40) : undefined, href: x.href }] : []).slice(0, RECENT);
  } catch { return []; }
}

/** Keeps an opened item at the top of the recent ones. A person's own form link is never kept: it is their key. */
function remember(key: string, item: Item) {
  if (!key || !item.href || item.group === "Recent" || item.group === "Commands" || item.href.startsWith("/submit/")) return;
  try {
    const kept = readRecent(key).filter((r) => r.href !== item.href);
    localStorage.setItem(`ziffr:recent:${key}`, JSON.stringify([{ label: item.label, hint: item.hint, href: item.href }, ...kept].slice(0, RECENT)));
  } catch { /* a browser that keeps nothing simply shows no recent items */ }
}

/** The commands only the browser can do: toggling the sidebar, switching Workspace, Appearance, opening the demo. */
function browserCommands(account: Account | null | undefined, toggleSidebar: (() => void) | undefined, switchTo: (id: string) => void): { entry: Entry; run: () => void }[] {
  const entry = (id: string, label: string, words: string): Entry => ({ kind: "command", id, label, hint: "Command", words, href: "" });
  return [
    ...(toggleSidebar ? [{ entry: entry("toggle-sidebar", "Toggle sidebar", "hide show collapse menu navigation"), run: toggleSidebar }] : []),
    ...(account ? account.workspaces.filter((w) => w.id !== account.current).map((w) => ({ entry: entry(`switch-${w.id}`, `Switch Workspace to ${w.name}`, "change workspace"), run: () => switchTo(w.id) })) : []),
    // A Showcase visit's person is made up: nothing of theirs is set.
    ...(account?.showcase ? [] : APPEARANCES.map((a) => ({ entry: entry(`appearance-${a}`, `Appearance: ${APPEARANCE_WORDS[a].label}`, "light dark high contrast theme mode colour"), run: () => void pickAppearance(a) }))),
    ...(account?.demo ? [{ entry: entry("demo", "Open the demo", "try example look around"), run: () => window.location.assign("/demo") }] : []),
  ];
}

/** The search button for the sidebar, and the dialog it opens (also by ⌘K / Ctrl+K from anywhere). `account` adds
 * Switch Workspace and Open the demo; `toggleSidebar` adds Toggle sidebar. */
export function SearchDialog({ className, hideButton, account, toggleSidebar }: { className?: string; hideButton?: boolean; account?: Account | null; toggleSidebar?: () => void }) {
  const router = useRouter();
  const phone = usePhoneMenu();
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState("");
  const [rows, setRows] = useState<Item[]>([]);
  const [start, setStart] = useState<{ key: string; commands: Entry[] } | null>(null);
  const [recent, setRecent] = useState<Item[]>([]);
  const [active, setActive] = useState(0);
  const [status, setStatus] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const [, startSwitch] = useTransition();
  const asked = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const listId = `${id}-results`;
  // A phone has no sidebar to toggle, so the command is not offered there.
  const here = browserCommands(account, phone.active ? undefined : toggleSidebar, (to) => startSwitch(async () => { told(await switchWorkspace(to)); }));
  const runOf = new Map(here.map((c) => [c.entry.id, c.run]));
  const withRun = (e: Entry): Item => ({ key: `command-${e.id}`, group: "Commands", label: e.label, href: e.href || undefined, run: runOf.get(e.id) });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    // Other buttons (the sidebar's search field, the phone's tab bar) open it with this event.
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_SEARCH, onOpen);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener(OPEN_SEARCH, onOpen); };
  }, []);

  // Closed: forget the words and drop any answer still on its way.
  useEffect(() => {
    if (open) return;
    asked.current++;
    setWords(""); setRows([]); setActive(0); setStatus("idle");
  }, [open]);

  // Opened: the commands this person may use, and their recent items.
  useEffect(() => {
    if (!open) return;
    let live = true;
    void searchStart().then((a) => { if (live && !isActionError(a)) { setStart(a); setRecent(readRecent(a.key)); } }).catch(() => undefined);
    return () => { live = false; };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const q = words.trim();
    const mine = ++asked.current;
    if (!q) { setRows([]); setStatus("idle"); return; }
    setStatus("busy");
    const timer = setTimeout(async () => {
      try {
        const answer = await searchEverything(q);
        if (mine !== asked.current) return;
        if (isActionError(answer)) { setRows([]); setStatus("failed"); return; }
        setRows(answer.map(itemOf)); setActive(0); setStatus("done");
      } catch {
        // Details stay on the server; the person is told in general words.
        if (mine === asked.current) { setRows([]); setStatus("failed"); }
      }
    }, PAUSE_MS);
    return () => clearTimeout(timer);
  }, [words, open]);

  const typed = words.trim();
  // What is listed: while typing, the browser's own commands that fit and then the server's answer; empty, the recent
  // items and the commands. Grouped in the order of GROUPS.
  const wanted: Item[] = typed
    // Every command that fits is filtered here at once, letter by letter; the server's answer adds pages and what it finds.
    ? [...matchEntries([...(start?.commands ?? []), ...here.map((c) => c.entry)], typed, 50).map(withRun), ...(status === "done" ? rows.filter((r) => !r.key.startsWith("command-")) : [])]
    : [...recent, ...(start?.commands ?? []).map(withRun), ...here.map((c) => withRun(c.entry))];
  // On a phone with the block on, a result or command that leads to a Desktop-first page is not offered (spec 0055).
  const items = GROUPS.flatMap((g) => wanted.filter((i) => i.group === g && !(i.href && phone.hides(i.href))));
  const at = Math.min(active, Math.max(items.length - 1, 0));

  const go = (item: Item) => {
    setOpen(false);
    remember(start?.key ?? "", item);
    if (item.run) item.run();
    else if (item.href) router.push(item.href);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!items.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % items.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + items.length) % items.length); }
    else if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); go(items[at]); }
  };
  const optionId = (i: number) => `${id}-option-${i}`;
  const message = status === "failed" ? UNEXPECTED : typed && status === "done" && !items.length ? "Nothing found. Try a Metric, page or person by name, or a Metric with a period such as \"march 2026\"." : !typed && !items.length ? "Type a name, or a name with a period: \"churn march 2026\", \"revenue Q3\", \"visits last week\"." : null;
  const count = items.length === 1 ? "1 result" : `${items.length} results`;

  return (
    <>
      {!hideButton && <Button type="button" variant="ghost" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" title="Search (Ctrl+K)" className={cn("gap-2 px-2 font-normal text-muted-foreground max-md:min-w-11", className)}>
        <Search aria-hidden />
        <span className="sr-only md:not-sr-only md:hidden xl:inline">Search</span>
        <kbd aria-hidden className="hidden rounded border border-border px-1.5 text-xs md:inline">⌘K</kbd>
      </Button>}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent showCloseButton={false} className="top-[15%] -translate-y-0 gap-0 p-0 sm:max-w-xl"
          // On a touch screen the keyboard would cover most of the list, so the field takes focus only when it is tapped.
          initialFocus={() => (window.matchMedia("(pointer: coarse)").matches ? false : inputRef.current)}>
          <DialogTitle className="sr-only">Search</DialogTitle>
          <DialogDescription className="sr-only">Find a Metric, dashboard, deck, Workflow, person or page by name, the value of a Metric for a period, or a command. Use the arrow keys to choose and Enter to open.</DialogDescription>
          <div className="border-b border-border p-2">
            <InputGroup className="min-h-11">
              <InputGroupAddon><Search aria-hidden /></InputGroupAddon>
              <InputGroupInput
                ref={inputRef} role="combobox" aria-expanded={items.length > 0} aria-controls={listId} aria-autocomplete="list" aria-label="Search"
                aria-activedescendant={items.length ? optionId(at) : undefined}
                value={words} onChange={(e) => setWords(e.target.value)} onKeyDown={onKeyDown} maxLength={100} autoComplete="off" spellCheck={false}
                placeholder="Search or type a command…" className="md:text-base"
              />
            </InputGroup>
          </div>
          <ul id={listId} role="listbox" aria-label="Results" className="max-h-[min(24rem,60vh)] overflow-y-auto p-1 empty:hidden">
            {GROUPS.map((g) => {
              const inGroup = items.map((item, i) => ({ item, i })).filter((x) => x.item.group === g);
              if (!inGroup.length) return null;
              return (
                <li key={g} role="group" aria-labelledby={`${id}-group-${g}`}>
                  <div id={`${id}-group-${g}`} className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">{g}</div>
                  <ul role="none">
                    {inGroup.map(({ item, i }) => (
                      <li key={item.key} id={optionId(i)} role="option" aria-selected={i === at}>
                        {item.run ? (
                          <Button type="button" variant="ghost" tabIndex={-1} onClick={() => go(item)} onMouseMove={() => setActive(i)} className={cn(ROW, i === at && "bg-muted dark:hover:bg-muted")}>
                            <span className="min-w-0 flex-1 truncate">{item.label}</span>
                            {item.hint && <span className="shrink-0 text-xs text-muted-foreground">{item.hint}</span>}
                          </Button>
                        ) : (
                          <Link href={item.href ?? "/"} tabIndex={-1} onClick={() => { remember(start?.key ?? "", item); setOpen(false); }} onMouseMove={() => setActive(i)} className={cn(buttonVariants({ variant: "ghost" }), ROW, i === at && "bg-muted dark:hover:bg-muted")}>
                            <span className="min-w-0 flex-1 truncate">{item.label}</span>
                            {item.archived && <Badge variant="outline" className="text-muted-foreground">Archived</Badge>}
                            {item.hint && <span className="shrink-0 text-xs text-muted-foreground">{item.hint}</span>}
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
          <p role="status" aria-live="polite" className={cn("px-3 py-3 text-sm text-muted-foreground", !message && "sr-only")}>
            {message ?? (typed ? count : `${count} to choose from`)}
          </p>
        </DialogContent>
      </Dialog>
    </>
  );
}
