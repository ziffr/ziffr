/**
 * Approval way: lets one caller choose the chat way an Approval task goes by, for the work done inside it (GLOSSARY:
 * Approval, Delivery Preference). Only Show me in a Practice Workspace uses it, so that the approval it causes arrives by the
 * way the person picked, as a Task and a Question do. Held per call chain, so two requests never share it.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { ConnectorId } from "./connectors";

const chosen = new AsyncLocalStorage<ConnectorId>();

/** Runs `work` so that an Approval task asked inside it goes by `via`. */
export function withApprovalWay<T>(via: ConnectorId, work: () => Promise<T>): Promise<T> {
  return chosen.run(via, work);
}

/** The way chosen for an Approval task asked now, or undefined: then the Approver's Delivery Preference applies. */
export function approvalWay(): ConnectorId | undefined {
  return chosen.getStore();
}
