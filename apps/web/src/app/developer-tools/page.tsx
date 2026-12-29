// Developer, Connect your assistant (GLOSSARY: Developer tools, MCP Server): the first tab. Why to connect one, how to
// connect Claude to this Ziffr (the same panel as on Connected assistants), and the public skills to download. What it
// says the assistant can and cannot do follows the tools of packages/mcp.
import { redirect } from "next/navigation";
import { McpPanel } from "@/app/settings/assistants/mcp-panel";
import { isDemo } from "@/lib/auth";
import { mcpUrl, remoteMcpEnabled } from "@/lib/remote-mcp";
import { SITE_URL } from "@/lib/sign-in";
import { currentActor } from "@/lib/viewer";
import { DeveloperHeader } from "./header";

/** The public skills, each a file in public/skills, their one source. */
const SKILLS = [
  ["ziffr-build-a-pack", "Build a Starter Kit", "Write the file with Metrics and dashboards."],
  ["ziffr-design-a-widget", "Design a widget", "Write a View Design and try it under Design."],
  ["ziffr-test-a-pack", "Test a Starter Kit safely", "Check the file, then try it in a new Workspace."],
] as const;

export default async function DeveloperAssistantPage() {
  const actor = await currentActor();
  if (actor.role === "guest") redirect("/metrics");
  const demo = await isDemo();
  return (
    <>
      <DeveloperHeader at="assistant" />
      <section aria-labelledby="why" className="max-w-prose space-y-2 text-sm">
        <h2 id="why" className="text-[length:var(--text-lg)]">Let your assistant do the clicking</h2>
        <p>Connect Claude or another assistant, then say what you want in your own words, such as “Track our sign-ups every Monday and put them on a dashboard”. It can create Metrics and their schedules, record values, build dashboards and set Alerts. You check the result in Ziffr.</p>
        <p className="text-muted-foreground">It can do only what you allow when you connect it. It cannot delete a Metric, approve a value or change a deck: you do that in Ziffr.</p>
      </section>
      {demo ? <p className="mt-6 text-sm text-muted-foreground">The demo has no connected assistants: they connect only to your own workspaces.</p> : <McpPanel siteUrl={SITE_URL} remote={remoteMcpEnabled() ? mcpUrl() : null} />}
      <section aria-labelledby="skills" className="stock mt-8 rounded-[var(--radius-card)] p-4 text-sm">
        <h2 id="skills" className="text-[length:var(--text-lg)]">Skills for Claude</h2>
        <p className="mt-2 text-muted-foreground">A skill tells Claude how to do one job. In Claude Code, save each file as <code>.claude/skills/&lt;name&gt;/SKILL.md</code>.</p>
        <ul className="mt-2 divide-y divide-[var(--border)]">
          {SKILLS.map(([name, title, what]) => (
            <li key={name} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span className="min-w-0 flex-1 basis-52"><b className="font-medium">{title}</b><br /><span className="text-muted-foreground">{what} <code className="[overflow-wrap:anywhere]">{name}</code></span></span>
              <a href={`/skills/${name}/SKILL.md`} download="SKILL.md" className="inline-flex min-h-11 items-center underline underline-offset-2">Download</a>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
