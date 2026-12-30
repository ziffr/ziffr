// An assistant connected before the person had a Workspace (spec 0134, GLOSSARY: Assistant Connection). Connected assistants
// is a Workspace page, so First Steps shows it, and so does that page for someone who has only their practice workspace. Only the person's own names and ids.
import { Button } from "@/components/ui/button";
import { disconnectWaiting } from "./waiting-assistants-actions";

/** One line and a Disconnect button for each assistant still waiting to make the first Workspace. */
export function WaitingAssistants({ assistants, className = "layout-public mt-4 mb-4" }: { assistants: { id: string; name: string; expiresOn: string }[]; className?: string }) {
  return (
    <section aria-label="Connected assistants" className={`${className} space-y-2`}>
      {assistants.map((a) => (
        <form key={a.id} action={disconnectWaiting} className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border p-3">
          <input type="hidden" name="connection" value={a.id} />
          <p className="min-w-0 flex-1 basis-52 text-sm break-words">“{a.name}” is connected and can create your first Workspace, after you say yes. It ends on <span className="whitespace-nowrap">{a.expiresOn}</span>.</p>
          <Button type="submit" variant="outline" size="sm" className="max-md:min-h-11">Disconnect</Button>
        </form>
      ))}
    </section>
  );
}
