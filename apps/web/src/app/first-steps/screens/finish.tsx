// First Steps, the last screen (GLOSSARY: First Steps): where to go on from, whichever way First Steps were finished or
// left.
import { useSearchParams } from "next/navigation";
import { finishPath } from "@ziffr/core/first-steps-screens";
import { FinishStep } from "../finish-step";
import type { ScreenProps } from "./types";

/** The Owner's last screen. */
export function FinishScreen({ context, leave }: ScreenProps) {
  const to = useSearchParams().get("to");
  return <FinishStep to={to} trial={context.trial} ends={context.trialEnds} compare={context.compare} onGo={() => leave(finishPath(to))} />;
}
