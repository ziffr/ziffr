// A module too big for one job is mutated in several (numbers.yml, spec 0022: Mutation testing). Every job instruments
// the whole module and tests only its own part of the mutants: this Stryker checker passes those and marks the others,
// which mutation-merge.mjs takes from the job that tested them. MUTATION_PART is "<part>/<parts>", counted from 1.
// Line ranges in `mutate` would not do: Stryker leaves out a mutant that spans two ranges, such as a whole function's.

/** The reason on a mutant that another job tests; mutation-merge.mjs fails when one is left without a result. */
export const OTHER_PART = "mutation part: tested by another job";

/** Whether this job tests the mutant: ids count up in the order of the source, so dealing them out spreads the slow ones. */
export function inPart(id, spec) {
  const [, part, parts] = /^(\d+)\/(\d+)$/.exec(spec ?? "") ?? [];
  if (!part || Number(part) < 1 || Number(part) > Number(parts) || !/^\d+$/.test(id)) throw new Error(`No part for mutant ${id} of "${spec}".`);
  return Number(id) % Number(parts) === Number(part) - 1;
}

/** Stryker's checker interface: a mutant that does not pass is reported as CompileError, which the score leaves out. */
export class PartChecker {
  async init() {}

  async check(mutants) {
    return Object.fromEntries(mutants.map(({ id }) => [id, inPart(id, process.env.MUTATION_PART) ? { status: "passed" } : { status: "compileError", reason: OTHER_PART }]));
  }

  async group(mutants) {
    return [mutants.map(({ id }) => id)];
  }
}

/** How Stryker finds the checker in this file (stryker.config.mjs). */
export const strykerPlugins = [{ kind: "Checker", name: "part", injectableClass: PartChecker }];
