// OWNERS: the one table to edit if salespeople have Metrics of their own (quarterly Metrics, and yearly ones for won and lost this
// year). Leave the list empty to send the team's figures only.
// One line per salesperson:
//   owner     Attio's id of the deal owner, the workspace member (owner, referenced_actor_id), a UUID
//   others    the slug of that person's Metric for a figure, the same figures as in the Settings node: closedWon, closedLost,
//             pipeline, commit, worst, best, yearWon, yearLost, nextPipeline, nextCommit, nextWorst, nextBest.
//             Leave one out to send nothing for it.
// Owner ids stay in n8n: Ziffr is sent only a slug, a period and a number.
const OWNERS = [
  // { owner: '5f1feef5-fe73-4c0e-9d97-5b0a96a7d32b', closedWon: 'closed-won-ana', closedLost: 'closed-lost-ana', pipeline: 'pipeline-ana', commit: 'commit-ana', worst: 'worst-ana', best: 'best-ana', yearWon: 'won-this-year-ana', yearLost: 'lost-this-year-ana', nextPipeline: 'next-pipeline-ana', nextCommit: 'next-commit-ana', nextWorst: 'next-worst-ana', nextBest: 'next-best-ana' },
];
return [{ json: { owners: OWNERS } }];
