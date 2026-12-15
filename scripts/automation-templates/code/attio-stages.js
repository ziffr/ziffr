// STAGES: the one table that says what each stage of your Attio deals means. Attio's stages are free text, so there is no
// fixed forecast category: write the stage titles exactly as Attio shows them (capitals and any emoji included).
//   won       the stages that mean a deal is won (counted in "closed this quarter", by the date it was won)
//   open      the stages of a deal that can still close (counted in the pipeline)
//   commit    open stages (a subset of open) whose deals you call Commit; leave empty to send no commit figure
//   bestCase  open stages (a subset of open) you add for Best case, besides those in commit; leave empty for none
// Before it reads any deal the workflow reads Attio's own list of stages and stops, naming what it found, if a title here is
// not one of them.
const STAGES = {
  won: ['Won 🎉'],
  open: ['Lead', 'In Progress'],
  commit: [],
  bestCase: [],
};
return [{ json: { stages: STAGES } }];
