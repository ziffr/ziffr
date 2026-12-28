"use client";
// Person Move on Your profile (GLOSSARY: Person Move): download your own settings as one small file, or read one back after
// signing in here. Reading is two steps, a report first and then a confirm; nothing is sent and Alerts arrive paused.
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { signInAgainForMyData } from "@/app/auth-actions";
import { importPersonMoveAction, previewPersonMoveAction, type PersonMoveAnswer } from "@/app/person-move-actions";

/** The most a Person Move holds, as in `PERSON_MOVE_LIMITS.fileBytes` of the pack (not imported here, to keep the checker out of the browser bundle). */
const MAX_FILE_BYTES = 1_000_000;

/** One Workspace of the report in plain words. */
function Line({ w }: { w: NonNullable<Extract<PersonMoveAnswer, { ok: true }>["report"]["workspaces"]>[number] }) {
  if (!w.here) return <li><strong>{w.name}</strong>: you are not in a Workspace of this name here, so nothing is read for it.</li>;
  return (
    <li>
      <strong>{w.name}</strong>: {w.alertsToMake} Alerts to make (paused), {w.deliveryPreferencesToSet} delivery choices to set
      {w.deliveryPreferencesToChoose > 0 && `, ${w.deliveryPreferencesToChoose} to choose again`}
      {w.alertsAlreadyThere > 0 && `, ${w.alertsAlreadyThere} Alerts already here`}
      {w.alertsLeftOut > 0 && `, ${w.alertsLeftOut} Alerts left out`}.
      {(w.personalWebhooksToMakeAgain.length > 0 || w.starterKitDraftsToMakeAgain.length > 0) && ` To make again by hand: ${[...w.personalWebhooksToMakeAgain, ...w.starterKitDraftsToMakeAgain].join(", ")}.`}
    </li>
  );
}

/** Download and read-back of the person's own settings; `signedInRecently` is the 10-minute rule the core enforces anyway. */
export function PersonMove({ signedInRecently }: { signedInRecently: boolean }) {
  const [preview, previewAction, checking] = useActionState(previewPersonMoveAction, null);
  const [done, importAction, reading] = useActionState(importPersonMoveAction, null);
  // The file is read here once and sent as text with both steps, so the digest sent with the confirm belongs to this very file.
  const [text, setText] = useState("");
  const [tooLarge, setTooLarge] = useState(false);
  const shown = done ?? preview;
  return (
    <div className="space-y-4 text-sm">
      <p className="text-muted-foreground">Your own settings in one small file: delivery choices, Alerts, the names of your Personal Webhooks and Starter Kit Drafts, and your Roles. No sign-in method, secret or address, and no values. {!signedInRecently && "It asks for a sign-in from the last 10 minutes."}</p>
      {!signedInRecently ? (
        <form action={signInAgainForMyData}><Button type="submit" variant="outline" className="min-h-11">Sign in again to move your settings</Button></form>
      ) : (
        <>
          {/* A POST, never a link: a page elsewhere cannot start a download by sending the browser to it. */}
          <form method="post" action="/my-data/move"><Button type="submit" variant="outline" className="min-h-11">Download my settings</Button></form>
          <form action={previewAction} className="space-y-2">
            <label className="block font-medium" htmlFor="person-move-file">Read a file back here</label>
            <input id="person-move-file" type="file" accept=".json,application/json" required className="block w-full min-h-11 text-base" onChange={async (e) => {
              const file = e.target.files?.[0];
              // The server refuses a larger one in the same words; a very large one never gets that far, so it is checked here too.
              if (file && file.size > MAX_FILE_BYTES) { setText(""); setTooLarge(true); return; }
              setTooLarge(false);
              setText((await file?.text()) ?? "");
            }} />
            <input type="hidden" name="text" value={text} />
            <Button type="submit" variant="outline" className="min-h-11" disabled={checking || tooLarge}>{checking ? "Checking" : "Check the file"}</Button>
          </form>
          {tooLarge && <p role="alert" className="text-destructive">That file is too large to be a Person Move.</p>}
          {shown && !shown.ok && <p role="alert" className="text-destructive whitespace-pre-line">{shown.message}</p>}
          {shown?.ok && !shown.made && (
            <form action={importAction} className="space-y-2">
              <p className="font-medium">This is what would be read. Nothing has been changed yet.</p>
              <ul className="list-disc space-y-1 pl-5">{shown.report.workspaces.map((w) => <Line key={w.name} w={w} />)}</ul>
              {shown.report.favouritesToMark > 0 && <p>Favourite Starter Kits to mark: {shown.report.favouritesToMark}</p>}
              <p className="text-muted-foreground">Alerts arrive paused and nothing is sent. Connect Slack, Telegram, Teams or WhatsApp here first, then choose them again.</p>
              <input type="hidden" name="confirm" value={shown.report.digest} />
              <input type="hidden" name="text" value={text} />
              <Button type="submit" className="min-h-11" disabled={reading}>{reading ? "Reading" : "Read it into my account"}</Button>
            </form>
          )}
          {shown?.ok && shown.made && (
            <p role="status">Done: {shown.made.alerts} Alerts made (paused) and {shown.made.deliveryPreferences} delivery choices set.{shown.made.refused > 0 && ` ${shown.made.refused} were refused by this Workspace.`}{" "}
              <Button type="button" variant="link" className="min-h-11" onClick={() => location.reload()}>Read another file</Button></p>
          )}
        </>
      )}
    </div>
  );
}
