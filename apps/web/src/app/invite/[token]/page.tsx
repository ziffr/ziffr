// An Invitation's page (GLOSSARY: Invitation): which workspace and role it offers, and joining it. Only for people
// who have signed in; the inviter's name is plain text (React escapes it), and only for a working invitation; the middleware sends everyone else to sign in first and back here.
import { invitationFor } from "@ziffr/core/invitations";
import { redirect } from "next/navigation";
import { demoOnly, signedIn } from "@/lib/auth";
import { showcaseOnly } from "@ziffr/core/showcase-switch";
import { AuthHeading, AuthShell } from "@/components/auth-shell";
import { JoinButton } from "./join";
import { TipsNotice } from "@/components/tips-notice";
import { trialTipsNotice } from "@ziffr/core/tips";

const ROLE: Record<string, string> = { owner: "Owner", admin: "Admin", member: "Member", guest: "Guest" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  // Nobody joins anything in a demo-only Ziffr; the way in is the demo.
  if (demoOnly() || showcaseOnly()) redirect("/login");
  const { token } = await params;
  const who = await signedIn();
  // The core names the inviter only for the person signed in with the invited address.
  const info = await invitationFor(token, who?.verifiedEmail ?? null);
  if (!info || !info.usable) {
    return (
      <AuthShell>
        <AuthHeading title="This invitation does not work any more">It may have ended, been used or been revoked. Ask whoever invited you for a new one.</AuthHeading>
      </AuthShell>
    );
  }
  const wrongAddress = info.forEmail && info.forEmail !== who?.verifiedEmail;
  // A Guest gets no Tips; a failed read says it rather than leaving someone untold.
  const tips = Boolean(who && info.trial && info.role !== "guest" && !wrongAddress) && (await trialTipsNotice(who!.personId).catch(() => true));
  return (
    <AuthShell>
      <AuthHeading title={info.trial ? `Join a trial of Ziffr: ${info.workspace}` : `Join ${info.workspace}`}>
        {info.trial ? `${info.trial.words} You are invited as ${ROLE[info.role]}.` : `${info.invitedBy ? `${info.invitedBy} invited you` : "You are invited"} as ${ROLE[info.role]}.`}
      </AuthHeading>
      <p className="text-sm text-muted-foreground">A Workspace is the home for everything you track together: your Metrics and their values, the dashboards and widgets that show them, your decks, and the people involved. What you see in it depends on your role and on what is shared with you.</p>
      {info.asked && !wrongAddress ? <p className="mt-4 text-sm">{info.asked === 1 ? "You are asked for 1 number." : `You are asked for ${info.asked} numbers.`} Sign in with this email to see {info.asked === 1 ? "it" : "them"}.</p> : null}
      {tips && <TipsNotice className="mt-4" />}
      {wrongAddress ? (
        <p className="mt-6 text-sm [overflow-wrap:anywhere]">This invitation is for {info.forEmail}. Sign out and sign in with that address to accept it.</p>
      ) : (
        <JoinButton token={token} />
      )}
    </AuthShell>
  );
}
