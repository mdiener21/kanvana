# CRM

Optional module for one salesperson: accounts, contacts, pipeline and follow-ups. Off by default.
Architecture: [ADR-0010](../adr/0010-local-only-module-scopes.md). The data model is
`client/src/modules/crm/schema.ts`; forms, validation and the workbook import all derive from it.

## Switching it on

- Board → Settings → Modules → CRM. This adds a link to the board header on this device.
- Switching it off hides it and keeps the data.
- CRM data stays in this browser and does not sync. Settings → Download backup writes a JSON file that
  Restore backup reads on any device.

## Rules

- An empty field means unknown. Unknown sizes and scores are shown as such and sort last, never as 0.
- **Annual value** = recurring revenue (if included) + expert services × factor. **Lifetime value** =
  annual value × years. **Weighted revenue** = recurring revenue × stage probability. Won is always 100 %
  and Lost 0 %. The factors are in the CRM's Settings.
- **Next action** of an opportunity is its earliest open task. Overview lists active opportunities without
  one that has a date.
- **Rank in country** orders non-customers by student number. Equal numbers share a rank.
- **Score** adds seven criteria, 100 points by default. A is from 80 %, B from 60 %, C from 40 %.
  Completeness says how much of the maximum has been scored at all.
- **Log email** records the email and can plan the follow-up: 5, 12, 25 and 90 business days after the
  first email by default (weekends skipped, public holidays not known). A late email pushes the next one back.
  No follow-up is planned for a contact who objected or should be reached another way.
- A record that others link to can't be deleted. Set an account's lifecycle to Inactive instead.

## Workbook import

- Reads `.xlsx` in the browser; the file is not uploaded. Sheets and columns are matched by the names in
  `schema.ts`, in any order; formula columns the CRM calculates itself are ignored.
- The workbook id (e.g. `ACC-001`) is kept as the record's `ref`, so importing again matches the same records.
- A preview shows new, changed and unchanged records. "Add new records only" is the default; overwriting
  also clears fields that are empty in the workbook.
