// Stage (spec 0136; GLOSSARY: Stage, Workspace): the label a Workspace may carry, Build, Test or Live. It orders
// Workspaces on screen and sets defaults; it forbids nothing. Pure, so the browser may import it.

/** The Stages a Workspace may carry, in the order a change travels. */
export const STAGES = ["build", "test", "live"] as const;

/** One Stage. A Workspace with none has null. */
export type Stage = (typeof STAGES)[number];

/** How each Stage is written on screen. */
export const STAGE_LABELS: Record<Stage, string> = { build: "Build", test: "Test", live: "Live" };

/** Whether a value from a browser or a file is a Stage. */
export const isStage = (v: unknown): v is Stage => (STAGES as readonly unknown[]).includes(v);
