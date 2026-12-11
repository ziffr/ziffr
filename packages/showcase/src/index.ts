// The Showcase kit (GLOSSARY: Showcase File): the format `ziffr.showcase/1`, its check, its vocabulary and its summary.
export { BUNDLE_LIMITS, bundleShapeOf, digestOf, packBundle, readBundle, type Bundle, type BundleError, type BundleRead, type BundleShape } from "./bundle.js";
export { APP_SOURCE_DIRS, buildState, decideBuild, newestSource, type BuildState } from "./build-state.js";
export { BRIEF_QUESTIONS, BRIEF_SECTIONS, checklistText, coreQuestions, SECTION_HEADINGS, SECTORS, type BriefQuestion, type BriefSection, type Sector } from "./brief-questions.js";
export { checkShowcase, checkShowcaseText, type CheckOptions, type CheckResult, type Mistake } from "./check.js";
export { expandLoops, type Origin } from "./expand.js";
export { explain, metaLine } from "./explain.js";
export { handover } from "./handover.js";
export { handoverHtml } from "./handover-html.js";
export { generate, hashSeed, random, valueFacts, type SeriesSpec, type ValueFacts } from "./generate.js";
export { ShowcaseFileSchema, formulaOfferedRefs, isCalculatedOverOffered, isOfferedRef, showcaseJsonSchema, widgetMetricNames, type ExpandedShowcase, type ShowcaseFile, type ShowcaseMetric, type ShowcaseTheme, type ShowcaseWorkspace } from "./format.js";
export { defaultOwner, metricOwner, resolveShares, type ResolvedShare } from "./owners.js";
export { run,type RunResult } from "./run.js";
export { LIMITS, SHAPES, SOURCES, SHAPE_MEANING, SHOWCASE_FORMAT, vocabulary, WORKSPACE_LIMIT, type Shape } from "./vocabulary.js";
export { doctorLines, EXAMPLES, OFFERS_OFF_MESSAGE, newFolder, peopleToVisit, scaffoldBrief, scaffoldFile, type DoctorFacts, type VisitPerson } from "./wrapper.js";
export { escapeData, escapeMarkdown, escapeProperty, githubAnnotations } from "./github-format.js";
export { checkRepoConfig, folderProblem, REPO_CONFIG_FILE, REPO_ID_MAX, type RepoCheckResult, type RepoConfig, type RepoShowcase } from "./repo-config.js";
export { diffPlans, plan, planText, PLAN_BYTES, PLAN_FORMAT, type ShowcasePlan } from "./plan.js";
export { DEFAULT_SERVER, readKey, REMOTE_COMMANDS, runRemote, serverAddress, type RemoteDeps } from "./remote.js";
