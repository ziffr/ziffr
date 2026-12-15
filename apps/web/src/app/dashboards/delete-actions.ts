"use server";
// Deleting a Dashboard from the browser (GLOSSARY: Dashboard). Only calls the core, which lets the owner alone in and
// compares the typed name.
import { revalidatePath } from "next/cache";
import { deleteDashboard } from "@ziffr/core/dashboard-deletion";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";

/** Deletes the dashboard for its owner once they typed its name. */
export async function deleteDashboardAction(dashboardId: number, typedName: string) {
  return attempt(async () => {
    await deleteDashboard(await currentActor(), Number(dashboardId), typedName);
    revalidatePath("/", "layout");
  });
}
