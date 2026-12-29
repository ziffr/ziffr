"use server";
// The structure view of Where used (GLOSSARY: Where used, Organisation Admin; spec 0120). It reads only; the core decides
// who may, cuts every name and writes the Organisation Log.
import { cookies } from "next/headers";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { metricFlowStructure, type MetricFlow } from "@ziffr/core/metric-flow";
import { UNEXPECTED } from "@/lib/action-error";
import { DEMO_VISIT_COOKIE, visitIdOf } from "@/lib/demo-visit-cookie";
import { currentActor } from "@/lib/viewer";

/** The structure of where one Metric is used, or why not. */
export async function showStructure(metricId: number): Promise<{ flow: MetricFlow } | { error: string }> {
  try {
    const actor = await currentActor();
    const visit = visitIdOf((await cookies()).get(DEMO_VISIT_COOKIE)?.value);
    return { flow: await metricFlowStructure(actor, Number(metricId), visit) };
  } catch (error) {
    if (error instanceof Refused || error instanceof Forbidden) return { error: error.message };
    console.error(error);
    return { error: UNEXPECTED };
  }
}
