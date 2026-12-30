"use client";
// The guided set-up of one Pack with the server behind it (spec 0068; GLOSSARY: Pack): the screens of `PackFlow`, with
// the actions that check the answers and set them up.
import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { addLookedAtFromTheMarketplace, installIncludedPackFile } from "@/app/pack-actions";
import { noticeLooks } from "@/components/looks-notice";
import { toast } from "sonner";
import { unwrap } from "@/lib/action-error";
import { askPeopleNow, checkPackStart, leaveFirstSteps, setUpHierarchies, takePackStartStep } from "./actions";
import { PackFlow, type PackFlowActions, type PackFlowData } from "./flow";
import { packRefOf } from "./paths";
import { inviteActions, stepActions } from "./task";

/** The flow for the Pack of one address. Every write names `workspaceId`, the Workspace the page was drawn for. */
export function UsePack({ segment, data, keep, workspaceId }: { segment: string; data: PackFlowData; keep: string; workspaceId: string }) {
  const router = useRouter();
  // Only a kit with nothing to ask about comes with its Hierarchies here: they are made as it is added.
  const hierarchies = data.options.hierarchies;
  const makes = Boolean(hierarchies?.missing && !hierarchies.refusal);
  const actions = useMemo((): PackFlowActions => {
    // The page found the address good before it drew this.
    const ref = packRefOf(segment)!;
    // Read anew, the page finds the install and says the Pack is in the Workspace.
    const add: PackFlowActions["add"] = "install" in ref ? undefined : async (confirmed) => {
      const done = unwrap("included" in ref ? await installIncludedPackFile(ref.included, confirmed, workspaceId) : await addLookedAtFromTheMarketplace(ref.marketplace, ref.version, confirmed, workspaceId));
      noticeLooks(done.looksLeftOut);
      // The install stays if this fails: the page then offers the set-up by itself.
      try {
        if (makes) await make(done.id);
      } finally {
        router.refresh();
      }
    };
    const make = async (installId: number) => {
      const { byHand } = unwrap(await setUpHierarchies(workspaceId, installId));
      if (byHand.length) toast.message("Some of it was left out", { description: byHand.join(" ") });
    };
    const setUpInstalled = async (installId: number) => {
      await make(installId);
      router.refresh();
    };
    return { add, setUpHierarchies: setUpInstalled, check: (choices) => checkPackStart(ref, choices), takeStep: (choices, run) => takePackStartStep(workspaceId, ref, choices, run), invites: inviteActions, steps: stepActions, askNow: askPeopleNow, leaveFirstSteps };
  }, [segment, router, makes, workspaceId]);
  return <PackFlow key={keep} data={data} actions={actions} keep={keep} />;
}
