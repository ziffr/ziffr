// Test set-up (spec 0116): the tests of the whole product run with `ee/analyses` registered, as the app does at start. A test of an
// Installation without it takes the runners out again with `unregisterAnalysisRunners`. Not part of the open core's code.
import { vi } from "vitest";
import { registerPaidAnalyses } from "../../../../ee/analyses/src/index";

registerPaidAnalyses();
// Importing ee/analyses loads much of the core (wording, work bound, ...) into this file's module cache. A test's own `vi.mock` of such
// a module only applies to modules loaded after it, so the cache is emptied again: the registry lives on globalThis and keeps the runners.
vi.resetModules();
