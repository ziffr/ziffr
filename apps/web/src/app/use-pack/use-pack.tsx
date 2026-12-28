"use client";
// The guided set-up of one Pack with the server behind it (spec 0068; GLOSSARY: Pack): the screens of `PackFlow`, with
// the actions that check the answers and set them up.
import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { addLookedAtFromTheMarketplace, installIncludedPackFile } from "@/app/pack-actions";
import { noticeLooks } from "@/components/looks-notice";
import { unwrap } from "@/lib/action-error";
import { askPeopleNow, checkPackStart, leaveFirstSteps, takePackStartStep } from "./actions";
import { PackFlow, type PackFlowActions, type PackFlowData } from "./flow";
import { packRefOf } from "./paths";
import { inviteActions, stepActions } from "./task";

/** The flow for the Pack of one address. */
export function UsePack({ segment, data, keep }: { segment: string; data: PackFlowData; keep: string }) {
  const router = useRouter();
  const actions = useMemo((): PackFlowActions => {
    // The page found the address good before it drew this.
    const ref = packRefOf(segment)!;
    // Read anew, the page finds the install and says the Pack is in the Workspace.
    const add: PackFlowActions["add"] = "install" in ref ? undefined : async (confirmed) => {
      const done = unwrap("included" in ref ? await installIncludedPackFile(ref.included, confirmed) : await addLookedAtFromTheMarketplace(ref.marketplace, ref.version, confirmed));
      noticeLooks(done.looksLeftOut);
      router.refresh();
    };
    return { add, check: (choices) => checkPackStart(ref, choices), takeStep: (choices, run) => takePackStartStep(ref, choices, run), invites: inviteActions, steps: stepActions, askNow: askPeopleNow, leaveFirstSteps };
  }, [segment, router]);
  return <PackFlow key={keep} data={data} actions={actions} keep={keep} />;
}
