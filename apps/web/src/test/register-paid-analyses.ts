// Test set-up (spec 0116): the web app's tests run with `ee/analyses` registered, as the app does at start, so a paid question
// (the matrix, the four about what changed) gives its result and not the plan sentence. Not part of the open core's code.
import { vi } from "vitest";
import { registerPaidAnalyses } from "@ziffr/ee-analyses";

registerPaidAnalyses();
// Importing ee/analyses loads much of the core into this file's module cache; a test's own `vi.mock` only applies to modules loaded
// after it, so the cache is emptied again (the registry lives on globalThis and keeps the runners).
vi.resetModules();
