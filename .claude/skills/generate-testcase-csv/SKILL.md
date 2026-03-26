---
name: generate-testcase-csv
description: Generate comprehensive test case CSV files for flows based on business rules documentation and external test data
argument-hint: "[path-to-spec-or-dir]"
---

## Purpose

Generate comprehensive test case CSV files for flows based on business rules documentation and external test data.


## Steps

1. **Identify source** — if `$ARGUMENTS` is provided, use that path; otherwise default to `.specs/`
2. **Discover files** — glob for `*.md` files under the source path
3. **Extract requirements** — read each file and identify discrete requirements, acceptance criteria, and user stories
4. **Generate test cases** — for each requirement, derive one or more test cases covering:
   - Happy path
   - Edge cases (empty input, boundary values, invalid data)
   - Error/failure states where relevant
5. **Write CSV** — output to `test-cases.csv` in the folder tests with this header:
   ```
   ID,Title,Pre-Conditions,Description,Steps,Expected Result
   ```
   - `ID`: sequential integer (TC-001, TC-002, …)
   - `Title`: short imperative phrase (e.g. "Submit valid song URL")
   - `Pre-Conditions`: any setup state required before executing the test (e.g. "User is logged in", "Queue has 3 songs")
   - `Description`: one sentence explaining what is being tested
   - `Steps`: numbered steps separated by ` | ` within the cell, quoted if they contain commas
   - `Expected Result`: observable outcome that confirms the test passes
6. **Report** — print a summary: how many specs read, how many test cases generated, output file path

## Arguments

`$ARGUMENTS` — optional path to a spec file or directory. Defaults to `.specs/`.

Examples:
```
/generate-testcase-csv
/generate-testcase-csv .specs/queue.md
/generate-testcase-csv docs/requirements/
```

## Output

A `test-cases.csv` file at the folder tests, ready for import into any QA tool (TestRail, Jira, Sheets).

## CSV Format Example

```csv
Fixture,,,,,
{FixtureType},{FixtureData},,,,
,,,,,
TESTCASE,,,,,
ID,Title,Pre-Conditions,Description,Steps,Expected Result
CREATE EVENT,,,,,
----- INVALID -----,,,,,
{Test cases for validation errors}
----- VALID -----,,,,,
{Test cases for successful creation}
UPDATE EVENT,,,,,
----- INVALID -----,,,,,
{Test cases for update errors}
----- VALID -----,,,,,
{Test cases for successful update}
DELETE EVENT,,,,,
----- INVALID -----,,,,,
{Test cases for delete errors}
----- VALID -----,,,,,
{Test cases for successful delete}
```