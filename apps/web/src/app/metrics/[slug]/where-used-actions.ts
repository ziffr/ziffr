"use server";
// The structure view of Where used (GLOSSARY: Where used, Organisation Admin; spec 0120). It reads only; the core decides
// who may, asks for a sign-in from the last 10 minutes, cuts every name and writes the Organisation Log.
import { cookies } from "next/headers";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { metricFlowStructure, STRUCTURE_SIGN_IN, type MetricFlow } from "@ziffr/core/metric-flow";
import { UNEXPECTED } from "@/lib/action-error";
import { DEMO_VISIT_COOKIE, visitIdOf } from "@/lib/demo-visit-cookie";
import { sessionStartedAt } from "@/lib/session-start";
import { currentActor } from "@/lib/viewer";

/** The structure of where one Metric is used, or why not; `signIn` when signing in again would help. */
export async function showStructure(metricId: number): Promise<{ flow: MetricFlow } | { error: string; signIn?: true }> {
  try {
    const actor = await currentActor();
    const visit = visitIdOf((await cookies()).get(DEMO_VISIT_COOKIE)?.value);
    return { flow: await metricFlowStructure(actor, Number(metricId), { sessionStartedAt: await sessionStartedAt() }, visit) };
  } catch (error) {
    if (error instanceof Refused) return { error: error.message, ...(error.message === STRUCTURE_SIGN_IN ? { signIn: true as const } : {}) };
    if (error instanceof Forbidden) return { error: error.message };
    console.error(error);
    return { error: UNEXPECTED };
  }
}
