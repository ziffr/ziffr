#!/usr/bin/env bash
# The tests that only check lists, docs and generated files against the code: seconds each, no database. CI runs them in the
# `bookkeeping` job, so a forgotten line in docs/api-coverage.md shows in the first minutes, and `pnpm precheck` runs them too.
# They also run in the unit job; this is the early signal.
set -euo pipefail
cd "$(dirname "$0")/.."
# The files generated from the design tokens, and the package's brand copies, are current and were not edited by hand.
node packages/design-tokens/scripts/generate.mjs --check
# No new plain controls or literal colours in the app (spec 0079; docs/guides/components.md).
node --test scripts/screen-check.test.mjs
node scripts/screen-check.mjs
pnpm --filter @ziffr/core exec vitest run src/api-coverage.test.ts src/extensions.test.ts src/catalogue.test.ts
pnpm --filter @ziffr/web exec vitest run src/app/demo-read-only-table.test.ts src/app/api/v1/openapi.test.ts src/lib/help-index.test.ts src/lib/user-guide-render.test.ts src/lib/route-tiers.test.ts
# Every ZIFFR_ variable that code reads is in a doc or in the allowlist with a reason (ticket #1737).
node --test scripts/check-env-docs.test.mjs
node scripts/check-env-docs.mjs
# The user guide: every chapter says what it covers, every label it names is in the app (ticket #1744).
node --test scripts/guide-screens.test.mjs
node scripts/guide-labels.mjs
# A migration that drops a table or column raises the Minimum Version (docker/README.md, "Upgrading").
node --test scripts/minimum-version.test.mjs
