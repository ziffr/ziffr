# Tests of spec 0147, numbers where they are

The workbooks and their truth are made by `packages/core/src/test/workbooks/generate.py`; nothing here takes an expected
value from product code.

<<<<<<< HEAD
- `pnpm --filter @ziffr/web exec vitest run src/spreadsheet-source` runs them: the corpus, the reader and the automatic way.
=======
- `pnpm --filter @ziffr/web exec vitest run src/spreadsheet-source` runs what runs today: the self-check of the corpus.
- `ZIFFR_SPREADSHEET_BUILT=1` also runs the tests of the reader and of the automatic way. Remove the switch from
  `corpus.ts` in the change that builds the feature.
>>>>>>> origin/main
- `ZIFFR_WORKBOOK_SEEDS=5000` sets the number of random workbooks (default 25). A failing seed is added to
  `regressions.json` beside the generator, and the corpus is rewritten.
- `ZIFFR_PRIVATE_WORKBOOKS=<folder outside the repository>` tries real files (test table F). The folder holds the
  workbooks and `expect.json`: a list of
  `{"file", "metric": {"id", "name", "otherNames"}, "pick": {"tab", "cell"}, "settings", "today", "next": [file names],
  "values": [{"period", "value"}]}`. `values` is what the last file must read.

<<<<<<< HEAD
- `big.test.ts` reads the thirty large finance workbooks in `packages/core/src/test/workbooks/big/` (`generate.py --big`):
  the suggestions and every version of each.

=======
>>>>>>> origin/main
- `real.test.ts` reads copies saved by Excel and Google Sheets (test table G) from
  `packages/core/src/test/workbooks/real/`; it is skipped while that folder holds none. How they are made: its README.

`names.test.ts` holds the cases of the section Names on the Ziffr tab: which Metric a written name stands for.

The contract of the reader and of the automatic way is `packages/core/src/spreadsheet-source.ts`.
