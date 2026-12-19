// STAGES: the one table that says what each stage of your Attio deals means. Attio's stages are free text, so there is no
// fixed forecast category: write the stage titles exactly as Attio shows them (capitals and any emoji included).
//   won       the stages that mean a deal is won (counted in "closed won" and "won this year", by the date it was won)
//   lost      the stages that mean a deal is lost (counted in "closed lost" and "lost this year", by the date it was lost)
//   open      the stages of a deal that can still close (counted in the pipeline, commit, worst and best case)
// Commit, worst and best case are not set by stage: they come from attributes of each deal (the Settings node).
// Before it reads any deal the workflow reads Attio's own list of stages and stops, naming what it found, if a title here is
// not one of them.
const STAGES = {
  won: ['Won 🎉'],
  lost: ['Lost'],
  open: ['Lead', 'In Progress'],
};
return [{ json: { stages: STAGES } }];
