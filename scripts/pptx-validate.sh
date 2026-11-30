#!/usr/bin/env bash
# Writes the sample .pptx files of a deck and runs Microsoft's Open XML validator over them (spec 0069).
# Needs the .NET SDK, 9 or newer.
set -euo pipefail
cd "$(dirname "$0")/.."
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
ZIFFR_PPTX_OUT="$out" pnpm --filter @ziffr/web exec vitest run src/decks/file/write-deck-file.test.ts
export DOTNET_CLI_TELEMETRY_OPTOUT=1
# Fails when what would be restored is not what packages.lock.json names.
dotnet restore scripts/pptx-validate --locked-mode
dotnet run --project scripts/pptx-validate --no-restore -- "$out"
