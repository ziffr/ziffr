# Copies saved by the real applications

The generated workbooks (`../corpus/`) imitate Excel and Google Sheets. Spec 0147 (Numbers where they are), test table G,
also wants a selection that the real applications have opened and saved, read against the same truth by
<<<<<<< HEAD
`apps/web/src/spreadsheet-source/real.test.ts`.

`google/` holds copies made by Google Sheets (imported into Drive with `rclone --drive-import-formats xlsx` and exported
with `--drive-export-formats xlsx`): the `.xlsx` cases of the list below and eight of the large workbooks in `../big/`.
Two cases are left out because Google changes a saved value: `a7-external_link` (the value of a link it cannot follow is
lost) and `a7-no_saved_result` (Google calculates one). No Excel was at hand, so `excel/` is empty: the same run is to be
repeated with real Excel, and the hand-made additions below are still to be made.
=======
`apps/web/src/spreadsheet-source/real.test.ts`. No copies are here yet: making them needs a person signed in to
Microsoft 365 and to Google, and it is done when the corpus files change, not on every build.
>>>>>>> origin/main

Only copies of the generated files go here. Real company files are never committed.

## How a copy is made

Keep the file name. Save to `excel/<case id>/v<version>/` or `google/<case id>/v<version>/`, with the case id and the
<<<<<<< HEAD
version folder of the original in `../corpus/` or, for `big-` cases, `../big/`. Do version 1 of every case below, and the later versions where the
=======
version folder of the original in `../corpus/`. Do version 1 of every case below, and the later versions where the
>>>>>>> origin/main
case has them.

- **Excel (Microsoft 365):** open the file, let it recalculate, and save it in the same format (`.xlsx`, `.xlsm`, `.xls`,
  `.ods` or CSV).
- **Google Sheets:** import the file into Drive, open it as a Sheet, and download it as `.xlsx`. The copy keeps the name
  but ends in `.xlsx`; where the original has another ending, keep only the Excel copy.
- **Added by hand, once:** a pivot table on a tab of its own, a conditional format over the figures and a number style of
  the application (for example Accounting), in `a1-across`, `a5-actual-plan` and `a6-currency`. They must not change a
  figure, so the truth stays the same.

A case where the application changes a saved value (for example an external link it cannot follow) is not committed
until the truth says what must happen.

## Which cases cover every trait of test table A

`apps/web/src/spreadsheet-source/corpus.test.ts` fails when a trait of A is in none of these.

| Row | Cases to copy |
| --- | --- |
| A1 | `a1-across`, `a1-down`, `a1-transposed`, `a1-several-tables`, `a1-leading-empty`, `a1-two-row-header`, `a1-merged-labels` |
| A2 | `a2-one-row`, `a2-one-column`, `a2-one-cell`, `a2-thirty-metrics`, `a2-hidden-tab`, `a2-many-tabs` |
| A3 | `a3-sections`, `a3-near-identical`, `a3-marks` |
| A4 | `a4-real_dates`, `a4-serial_numbers`, `a4-month_end`, `a4-de_short`, `a4-de_long`, `a4-fr`, `a4-es`, `a4-it`, `a4-week`, `a4-quarter`, `a4-fiscal_period`, `a4-month_numbers`, `a4-mixed` |
| A5 | `a5-actual-plan`, `a5-forecast-filled`, `a5-between`, `a5-prior-year` |
| A6 | `a6-decimal_comma`, `a6-thousands_dot`, `a6-thousands_comma`, `a6-thousands_space`, `a6-thousands_nbsp`, `a6-thousands_apostrophe`, `a6-currency`, `a6-percent`, `a6-negatives_parentheses`, `a6-negatives_trailing`, `a6-text_numbers`, `a6-in_thousands`, `a6-in_millions`, `a6-cost-sign`, `a6-dash_na_empty` |
| A7 | `a7-ref`, `a7-div0`, `a7-na`, `a7-no_saved_result`, `a7-external_link` |
| A8 | `a8-colours`, `a8-conditional_formats`, `a8-hidden_and_grouped`, `a8-narrow_columns`, `a8-strikethrough` |
| A9 | `a9-de`, `a9-en`, `a9-fr`, `a9-es`, `a9-it`, `a9-nl`, `a9-pl`, `a9-mixed` |
| A10 | `a10-xlsx`, `a10-xlsm`, `a10-xls`, `a10-ods`, `a10-csv_semicolon`, `a10-csv_windows_1252`, `a10-csv_utf8_bom`, `a10-google_sheets_export` |
| A11 | `a11-mixed`, `a11-cross-tab`, `a11-shared-array`, `a11-replaced`, `a11-zero-formula`, `a11-typed-zero`, `a11-text-formula` |
