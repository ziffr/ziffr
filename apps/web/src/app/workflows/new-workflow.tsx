"use client";
// "New workflow" (GLOSSARY: Workflow): makes one with the usual steps and opens it.
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { saveWorkflow } from "@/app/workflow-actions";
import { shown, unwrap } from "@/lib/action-error";
import { BLANK } from "./blank";

/** The button that makes a new Workflow. */
export function NewWorkflowButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button disabled={pending} onClick={() => start(async () => { try { router.push(`/workflows/${unwrap(await saveWorkflow(null, "New workflow", BLANK))}`); } catch (err) { toast.error("Not done", { description: shown(err) }); } })}>
      <Plus aria-hidden /> New workflow
    </Button>
  );
}
