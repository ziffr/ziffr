// @ziffr/pack (GLOSSARY: Pack): the Pack format and the formats of the things in it, with the checks Ziffr runs on
// every Pack it is given. Plain data, no code: a Pack this kit accepts is one Ziffr accepts.
export { checkPack, checkPackValue, FEED_TEMPLATE_IDS, PACK_2_SCHEMA, PACK_3_SCHEMA, PACK_4_SCHEMA, PACK_5_SCHEMA, PACK_6_SCHEMA, PACK_7_SCHEMA, PACK_FORMAT, PACK_FORMAT_2, PACK_FORMAT_3, PACK_FORMAT_4, PACK_FORMAT_5, PACK_FORMAT_6, PACK_FORMAT_7, TOTAL_LISTS_SINCE, WIDGETS_SINCE, PACK_LICENSES, PACK_LIMITS, PACK_SCHEMA, UNSIGNED_WARNING, versionBelow, type Pack, type PackCheck, type PackItem, type PackKind, type PackSource } from "./pack.js";
export { checkPackLookValue, LOOKS_SINCE, PACK_LOOK_LIMITS, type PackLookFile } from "./pack-looks.js";
export { fedEntryKeys, fillNext, NEXT_SINCE, PACK_NEXT_LIMITS, PACK_NEXT_PLACEHOLDERS, packDeclaresFeed, type PackNextPlaceholder } from "./pack-next.js";
export { PACK_POSITION_LIMITS, type PackPosition, type PackRepeat } from "./pack-positions.js";
export type { PackTotal } from "./pack-totals.js";
export { PACK_HIERARCHY_LIMITS, type PackHierarchy, type PackHierarchyNumber } from "./pack-hierarchies.js";
export { totalParts } from "./pack-totals.js";
export { PACK_ASK_EVERY, PACK_SET_UP_LIMITS, type PackAsk, type PackAskEvery, type PackNextStep, type PackSetUpWords } from "./set-up.js";
export { COMES_FROM_BY, COMES_FROM_LIMITS, comesFromGroups, comesFromWords, FEED_TEMPLATE_LABELS, includedAndNeeded, keptOverview, packOverview, readOverview, targetKeys, targetsRead, WORKFLOW_DOES, type ComesFromGroup, type KeptOverview, type PackComesFrom, type PackNumber, type PackOverview, type PackWorkflowSummary } from "./comes-from.js";
export { guideRuns, PACK_GUIDE_LIMITS, PACK_GUIDE_SCHEMA, PACK_GUIDE_SECTIONS, type PackGuide, type PackGuideBlock, type PackGuideSection } from "./pack-guide.js";
export { checkMetricFile, METRIC_FILE_2_SCHEMA, METRIC_FILE_3_SCHEMA, METRIC_FILE_4_SCHEMA, METRIC_FILE_SCHEMA, type MetricFile } from "./metric-file.js";
export { checkDashboardTemplateFile, DASHBOARD_TEMPLATE_SCHEMA, type DashboardTemplateFile } from "./dashboard-template-file.js";
export { checkWidgetTemplateFile, WIDGET_TEMPLATE_SCHEMA, type WidgetTemplateFile } from "./widget-template-file.js";
export { checkDeckTemplateFile, DECK_TEMPLATE_2_SCHEMA, DECK_TEMPLATE_3_SCHEMA, DECK_TEMPLATE_SCHEMA, type DeckTemplateFile } from "./deck-template-file.js";
export { checkDescribedDeckTemplateFile, DECK_TEMPLATE_4_SCHEMA, DECK_TEMPLATE_FORMAT_4, DESCRIBED_DECK_TEMPLATE_LIMITS, DESCRIBED_DECKS_SINCE, isDescribedDeckTemplate, type AnyDeckTemplateFile, type DescribedDeckTemplateFile, type DescribedTemplateSlide, type TemplateSlideType } from "./described-deck-template.js";
export { SLIDE_ELEMENT_KINDS, SLIDE_ELEMENT_LIMITS, SLIDE_TONES, type SlideElement, type SlideElementKind, type SlideTone } from "./slide-element.js";
export { checkDeckDescription, DECK_ACCENTS, DECK_COVER_ARTS, DECK_DESCRIPTION_FORMAT, DECK_DESCRIPTION_LIMITS, DECK_DESCRIPTION_SCHEMA, DECK_DESIGNS, DECK_EMPHASES, SLIDE_CHART_FORMS, SLIDE_METRICS, SLIDE_TYPES, type ChartSlideOptions, type DeckAccent, type DeckCoverArt, type DeckDescription, type ReviewSlideOptions, type DeckDesign, type DeckEmphasis, type DriverTreeSlideOptions, type GapTableSlideOptions, type NoSlideOptions, type SlideAnswer, type SlideChartForm, type SlideDescription, type SlideOptions, type SectionSlideCard, type SectionSlideLine, type SectionSlideOptions, type SlideType, type SummarySlideOptions, type TableSlideOptions } from "./deck-description.js";
export { checkWorkflowTemplateFile, WORKFLOW_TEMPLATE_2_SCHEMA, WORKFLOW_TEMPLATE_SCHEMA, type WorkflowTemplateFile } from "./workflow-template-file.js";
export type { WorkflowTemplateFileStep } from "./kinds.js";
export { checkThemeFile, THEME_3_SINCE, THEME_FILE_2_SCHEMA, THEME_FILE_3_SCHEMA, THEME_FILE_SCHEMA, type ThemeFile } from "./theme-file.js";
export { checkViewDesign, VIEW_DESIGN_SCHEMA, type ViewDesign } from "./view-design.js";
export { checkAnalysisRecipe, ANALYSIS_RECIPE_SCHEMA, ANALYSIS_RECIPE_SCHEMA_2, drawnOutputs, type AnalysisRecipe, type AnalysisRecipe2, type AnyAnalysisRecipe } from "./analysis-recipe.js";
export { aimsAtAssistant } from "./assistant-words.js";
export type { Problem } from "./json-check.js";
export { LOGO_MAX_BYTES, LOGO_MAX_PIXELS, PACK_LOGO_MAX_BYTES, cleanLogo, logoOk, logoProblem, logoRatio, svgClean, svgIsPlain } from "./logo.js";
export { checkWorkspaceExport, WorkspaceExportChecker, WORKSPACE_EXPORT_FORMAT, WORKSPACE_EXPORT_FORMATS, WORKSPACE_EXPORT_KINDS, WORKSPACE_EXPORT_TOTALS_FORMAT, WORKSPACE_EXPORT_OFFERS_FORMAT, WORKSPACE_EXPORT_ROOMY_FORMAT, WORKSPACE_EXPORT_OLDER_LIMITS, exportOverOlderLimits, WORKSPACE_EXPORT_LIMITS, WORKSPACE_EXPORT_SCHEMA, type WorkspaceExportCheck, type WorkspaceExportRecord, type WorkspaceExportKind, type WorkspaceExportReaderLimits } from "./workspace-export.js";
export { TAG_NAME_MAX, TAGS_PER_ENTRY, normaliseTagName, tagNameProblem } from "./tag-names.js";
export { BREAKDOWN_PARENTS, hasParents, nameKey, readParents, type ParentsRead, type PartRow } from "./breakdown-parents.js";
export { BUSINESS_FUNCTIONS, BUSINESS_FUNCTION_LABELS, isBusinessFunction, type BusinessFunction } from "./business-functions.js";
export { AUDIENCE_LIMITS, AUDIENCE_PARTS, AUDIENCE_SCHEMA, AUDIENCE_SINCE, COUNTRIES, EMPLOYEE_BANDS, INDUSTRIES, REVENUE_BANDS, SEGMENTS, checkAudience, knownAudience, type AudiencePart, type EmployeeBand, type Industry, type PackAudience, type RevenueBand, type Segment } from "./audience.js";
export { checkPackTags, isPackTag, knownPackTags, PACK_TAG_LIMITS, PACK_TAG_SCHEMA, PACK_TAGS_SCHEMA, packTagKey, TAGS_SINCE, typedPackTags } from "./pack-tag.js";
export { checkMadeFor, knownMadeFor, MADE_FOR_SCHEMA, MADE_FOR_SINCE, PACK_SIZE_SCHEMA, PACK_SIZES, type PackSize } from "./made-for.js";

export { checkOrganisationExportManifest, ORGANISATION_EXPORT_FILE, ORGANISATION_EXPORT_FORMAT, ORGANISATION_EXPORT_MAX_WORKSPACES, ORGANISATION_EXPORT_MAX_FILE_BYTES, ORGANISATION_EXPORT_COUNT_KEYS, type OrganisationExportManifest, type OrganisationExportManifestCheck, type OrganisationExportWorkspace, type OrganisationExportLeftOut } from "./organisation-export.js";
export { flowHash, flowPayload, flowSummary, installedHash, type FlowPayload, type FlowSummary } from "./flow-facts.js";
export { checkKit, KIT_LIMITS, kitFileLimit, type KitCheck, type KitProblem } from "./kit-check.js";
export { checkDemoFile, DEMO_FILE_FORMAT, DEMO_FILE_LIMITS, DEMO_FILE_SCHEMA, type DemoFile, type DemoMetric } from "./demo-file.js";
