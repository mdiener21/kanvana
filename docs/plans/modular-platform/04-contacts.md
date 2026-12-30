# Contacts, personal profile and workspace contexts

[Plan index](00-vision.md) · [Contact decision](../../adr/0009-shared-contact-identity.md)

A contact can be a member of one group and organise another. Updating the contact's display
name once should update both views. The owner can also use Boards without opening Contacts.

## Proposed records

| Record | Purpose |
|---|---|
| Personal profile | Represents the one human owner. Can link to the owner's Person contact when configured. |
| Context | Personal or a named group with a stable ID. A group can reference an organisation. |
| Contact | A stable ID, Person or Company, display name, contact details, tags and archive state. |
| Person | Optional title, given name and family name. A person can exist without an affiliation. |
| Company | Covers companies and other organisations, including clubs and associations. |
| Affiliation | Links a Person to an organisation with an optional role and date range. |
| Relationship | Links a Contact to a specific context with zero or more roles. |

**New contact** starts with **Person** or **Company**. A display name is enough for an
unclassified contact. Allow selection of an existing organisation when adding a person.

## A record answers separate questions

| Question | Group meeting | Personal board |
|---|---|---|
| Who owns the workspace? | The human | The same human |
| Which context applies? | Book club | Personal |
| Which contact is linked? | The organiser | None |
| Who made the change? | A scheduling agent | The human |

The selected context is a default for new work. Changing it never rewrites older records.
Label rows in a combined view. Require a specific context for writes, including agent commands.
Switching context keeps the same Data Owner, database and sync account.

## Contact detail

Show shared details and affiliations first. Enabled applications supply panels through
[the registry](02-module-system.md), scoped to the selected context. A panel links back to
its source and can show totals without copying records into Contacts.

- A role change leaves existing time records and board links intact.
- Ending an affiliation preserves the person's earlier meetings.
- Archive a referenced contact to remove it from new selections. Preserve references, including
  those owned by disabled applications. Defer permanent removal and merging until reference
  handling across missing applications is specified.
- A [Time Tracking Customer](06-timetracking-migration.md) retains its own Work week.

## Checks

Create a contact without an affiliation, then add one. Give the same person different roles
in two groups and filter the panels by context. Archive a linked contact with Time Tracking
disabled, restore the application, and open the old report. Start a personal board on a clean
offline device without ever opening Contacts.
