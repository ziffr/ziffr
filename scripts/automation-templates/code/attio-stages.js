// STAGES: the one table that says what each stage of your Attio deals means. Attio's stages are free text, so there is no
// fixed forecast category: write the stage titles exactly as Attio shows them (capitals and any emoji included).
//   won       the stages that mean a deal is won (counted in "closed won", by the date it was won)
//   lost      the stages that mean a deal is lost (counted in "closed lost", by the date it was lost)
//   open      the stages of a deal that can still close (counted in the pipeline)
//   commit    open stages (a subset of open) whose deals you call Commit; leave empty to send no commit figure
//   bestCase  open stages (a subset of open) you add for Best case, besides those in commit; leave empty for none
//   worstCase open stages (a subset of open) for the Worst case, on their own: it is the closed deals plus these. Leave
//             empty to send no worst case.
// Before it reads any deal the workflow reads Attio's own list of stages and stops, naming what it found, if a title here is
// not one of them.
const STAGES = {
  won: ['Won 🎉'],
  lost: ['Lost'],
  open: ['Lead', 'In Progress'],
  commit: [],
  bestCase: [],
  worstCase: [],
};
return [{ json: { stages: STAGES } }];
