# Shared contact identity across applications

**Status** — Accepted direction, 2026-12-30. Implementation is planned.

Time Tracking stores a name and a Work week for each Customer. A board can be personal or
associated with someone in the directory. Copying names into each application makes renames
and links ambiguous, especially when two records share a name.

## Decision

Include Contacts in every distribution. A Person can be affiliated with a Company or other
organisation. A contact can have multiple roles across different contexts in the same workspace.

Distinguish the human owner, the context of a record, any contact it concerns and the agent
or person that performed the action. An existing board with no contact keeps working without
setup. Contacts owns shared details and stable IDs. Each application owns its specialised
data, such as a Work week or a board's columns.

## Considered options

- **Per-application address books.** Quick to implement for two applications. Each integration
  would have to reconcile names, duplicate contacts and changes of address.
- **Extend Time Tracking Customers.** Existing project links would be convenient, but all
  applications would acquire a dependency on Time Tracking and its archive and deletion rules.
- **Core Contacts with application records.** Chosen for a shared identity that permits different
  roles and independent application lifecycles.

## Consequences

Changing the current context leaves historical records and the signed-in account alone.
Existing Customer IDs and project links must survive migration. Names alone cannot establish
that two records refer to the same person or organisation.

See [Contacts](../plans/modular-platform/04-contacts.md) and the
[Time Tracking migration](../plans/modular-platform/06-timetracking-migration.md).
