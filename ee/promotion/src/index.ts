// Promotion (GLOSSARY: Promotion; spec 0136), a paid feature (rule 9, ADR 0003): comparing and moving definitions
// between Workspaces of one Organisation. The free app runs without this package.
export * from "./made-up-values";
export { PROMOTION_KINDS, type PartRef, type PromotionKind } from "./kinds";
export type { BreakingChange } from "./breaking";
export type { ChangedSide, FieldChange, PromotionStatus } from "./compare";
export { previewPromotion, type PreviewPart, type PromotionPreview } from "./preview";
export { confirmPair, undoPair } from "./pairs";
export { promotionTargets, promotionOwners, type PromotionTarget } from "./targets";
export { ConfirmNeeded, type Confirm } from "./confirm";
export { applyPromotion, type Applied, type ApplyInput } from "./apply";
export { listPromotions, undoPromotion, type PromotionRecord } from "./undo";
export { previewPromotionWithKey, readPromotionsWithKey, type KeyPreview, TargetLimited } from "./api";
