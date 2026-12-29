import assert from "node:assert/strict";
import { test } from "node:test";
import { FLAG, plan, reportBody } from "./issue-status.mjs";

const issue = (number, more = {}) => ({
  number,
  title: `Issue ${number}`,
  labels: [],
  subIssues: { total: 0, completed: 0 },
  blockedBy: { total: 0, open: 0 },
  ...more,
});

test("flags a parent only when every sub-issue is closed, and takes the flag off again", () => {
  const result = plan(
    [
      issue(1, { subIssues: { total: 3, completed: 3 } }),
      issue(2, { subIssues: { total: 3, completed: 2 } }),
      issue(3, { subIssues: { total: 3, completed: 2 }, labels: [FLAG] }),
      issue(4),
      issue(5, { subIssues: { total: 1, completed: 1 }, labels: [FLAG] }),
    ],
    [],
  );
  assert.deepEqual(result.flag, [1]);
  assert.deepEqual(result.unflag, [3]);
  assert.deepEqual(result.report.finished, [1, 5]);
});

test("unblocks only when there are links and all of them are closed", () => {
  const result = plan(
    [
      issue(1, { labels: ["blocked"], blockedBy: { total: 2, open: 0 } }),
      issue(2, { labels: ["blocked"], blockedBy: { total: 2, open: 1 } }),
      issue(3, { labels: ["blocked"] }),
    ],
    [],
  );
  assert.deepEqual(result.unblock, [1]);
  assert.deepEqual(result.report.unlinked, [3]);
});

test("reports open issues named in merged titles, not closed ones", () => {
  const { report } = plan([issue(7)], [{ number: 20, title: "Part two (#7, #8)" }, { number: 21, title: "More of #7" }]);
  assert.deepEqual(report.named, [{ number: 7, pulls: [20, 21] }]);
  assert.match(reportBody(report), /- #7 \(merged: #20, #21\)/);
  assert.match(reportBody(report), /Nothing\./);
});
