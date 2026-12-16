// Test support: names every test that failed once and passed on its retry (the database tests run with `retry: 1`), so it is found and fixed.
import type { Reporter, TestCase } from "vitest/node";

/** Prints a GitHub Actions warning line for each test that needed a retry to pass. */
export default class FlakyReporter implements Reporter {
  /** Called when a test case finishes; a passed test with a retry count above zero is flaky. */
  onTestCaseResult(testCase: TestCase): void {
    const d = testCase.diagnostic();
    if (d && d.retryCount > 0 && testCase.result().state === "passed") {
      console.log(`::warning::flaky test retried: ${testCase.module.moduleId} > ${testCase.fullName}`);
    }
  }
}
