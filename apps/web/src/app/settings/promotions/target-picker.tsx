"use client";

// Promotions (spec 0136): which Workspace to promote into. The choice is in the address, so the server compares.
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { STAGE_LABELS } from "@ziffr/core/stage";
import type { PromotionTarget } from "@ziffr/ee-promotion";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";

/** The target choice. */
export function TargetPicker({ targets, value }: { targets: PromotionTarget[]; value: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Field className="w-full sm:w-80">
      <FieldLabel htmlFor="promotion-target">Promote into</FieldLabel>
      <NativeSelect id="promotion-target" value={value ?? ""} disabled={pending} onChange={(e) => {
        const params = new URLSearchParams(window.location.search);
        params.set("to", e.target.value);
        start(() => router.push(`/settings/promotions?${params}`));
      }}>
        <option value="" disabled>Choose a Workspace</option>
        {targets.map((t) => <option key={t.id} value={t.id}>{t.name}{t.stage ? ` (${STAGE_LABELS[t.stage]})` : ""}</option>)}
      </NativeSelect>
      {pending && <p role="status" className="text-sm text-muted-foreground">Comparing the two Workspaces…</p>}
    </Field>
  );
}
