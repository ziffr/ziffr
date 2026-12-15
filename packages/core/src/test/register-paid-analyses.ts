// Test set-up (spec 0116): the tests of the whole product run with `ee/analyses` registered, as the app does at start. A test of an
// Installation without it takes the runners out again with `unregisterAnalysisRunners`. Not part of the open core's code.
import { registerPaidAnalyses } from "../../../../ee/analyses/src/index";

registerPaidAnalyses();
