# Test workbooks

Files saved by Microsoft Excel, used by the tests of `src/sheet/` (docs/design/tables-and-excel.md §10).
They are **not Forma's**: they come unchanged from the test data of [Apache POI](https://poi.apache.org/) 5.5.1
(`test-data/spreadsheet/` in the source release from archive.apache.org), under the Apache License 2.0
(`LICENSE`, `NOTICE` here). Nothing of them goes into the plugin.

Which program saved each one is written in the file (`docProps/app.xml`): "Microsoft Excel" (Windows) or "Microsoft
Macintosh Excel".

| File | What it is for |
|---|---|
| `*FormatTests.xlsx`, `*Tests.xlsx` | A format, a value, and what Excel itself wrote for them (`TEXT()`); 1904 dates |
| `49273.xlsx` | Chinese: words, a merged cell, ￥, dates and times |
| `51519.xlsx` | Japanese words with their reading above them (not part of the words) |
| `SimpleStrict.xlsx` | "Strict Open XML" |
| `simple-monthly-budget.xlsx` | Money, percentages, merged cells, formulas |
| `StructuredRefs-lots-with-lookups.xlsx` | A larger workbook with thousands of formulas |
| `protected_passtika.xlsx` | Has a password (encrypted) |
| `SampleSS.xls` | The old `.xls` format |
| `clusterfuzz-testcase-…xlsx` | A damaged file found by fuzzing (this one was not saved by Excel as it is) |

No `.csv` file saved by Excel was to be had: the CSV tests write the bytes the way Excel writes them.
