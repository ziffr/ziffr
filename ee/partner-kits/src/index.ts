// Partner Kits (GLOSSARY: Partner Kit, Feature Access), a paid feature (rule 9, ADR 0003). No features yet: each one
// asks `assertPartnerFeatures` first. The free app runs without this package.
// The gate is re-exported so a feature here and its screen name the same one.
export { assertPartnerFeatures } from "@ziffr/core/feature-access";
