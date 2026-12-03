// The sections of the Installation Settings that one page of the panel holds (spec 0084 ticket B1; GLOSSARY: Installation
// Settings, Installation Admin): loads only what those sections need, for an Installation Admin the page has already
// checked. The core checks the admin again in every read.
import { installationSettingsView } from "@ziffr/core/installation-settings";
import { inboundMx, replyTestStatus } from "@ziffr/core/installation-replies";
import { installationUsage, usageExclusionChoices, usageKeyInfo } from "@ziffr/core/installation-usage";
import { workspaceLimitRows } from "@ziffr/core/workspace-limits-admin";
import { feedbackPromptWords } from "@ziffr/core/feedback-prompt";
import type { InstallationActor } from "@ziffr/core/installation-admins";
import { SettingsSections } from "./screen";

/** The sections named by `ids`, each with its form. */
export async function SettingsBody({ actor, ids }: { actor: InstallationActor; ids: string[] }) {
  const has = (id: string) => ids.includes(id);
  const [view, limits, mx, test, usageKey, usageDays, leaveOut, feedback] = await Promise.all([
    installationSettingsView(actor),
    has("limits") ? workspaceLimitRows(actor) : undefined,
    has("replies") ? inboundMx(actor) : undefined,
    has("replies") ? replyTestStatus(actor) : undefined,
    has("usage") ? usageKeyInfo(actor) : undefined,
    has("usage") ? installationUsage(actor) : undefined,
    has("usage") ? usageExclusionChoices(actor) : undefined,
    has("feedback") ? feedbackPromptWords(actor) : undefined,
  ]);
  return <SettingsSections ids={ids} view={view} limits={limits} replies={test ? { mx: mx ?? null, test } : undefined} usage={usageDays ? { key: usageKey ?? null, days: usageDays, leaveOut: leaveOut ?? [] } : undefined} feedback={feedback} />;
}
