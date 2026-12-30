# Tests of spec 0147, numbers where they are

The workbooks and their truth are made by `packages/core/src/test/workbooks/generate.py`; nothing here takes an expected
value from product code.

- `pnpm --filter @ziffr/web exec vitest run src/spreadsheet-source` runs them: the corpus, the reader and the automatic way.
- `ZIFFR_WORKBOOK_SEEDS=5000` sets the number of random workbooks (default 25). A failing seed is added to
  `regressions.json` beside the generator, and the corpus is rewritten.
- `ZIFFR_PRIVATE_WORKBOOKS=<folder outside the repository>` tries real files (test table F). The folder holds the
  workbooks and `expect.json`: a list of
  `{"file", "metric": {"id", "name", "otherNames"}, "pick": {"tab", "cell"}, "settings", "today", "next": [file names],
  "values": [{"period", "value"}]}`. `values` is what the last file must read.

- `big.test.ts` reads the thirty large finance workbooks in `packages/core/src/test/workbooks/big/` (`generate.py --big`):
  the suggestions and every version of each.

- `real.test.ts` reads copies saved by Excel and Google Sheets (test table G) from
  `packages/core/src/test/workbooks/real/`; it is skipped while that folder holds none. How they are made: its README.

`names.test.ts` holds the cases of the section Names on the Ziffr tab: which Metric a written name stands for.

The contract of the reader and of the automatic way is `packages/core/src/spreadsheet-source.ts`.
