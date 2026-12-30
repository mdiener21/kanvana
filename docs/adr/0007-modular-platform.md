# A modular platform for one human and multiple AI agents

**Status** — Accepted direction, 2026-12-30. Implementation is planned.

Boards and Time Tracking already address different needs. Someone who only logs time should be
able to open their projects offline without first creating a board. Hard-coded page links and a
growing list of special cases in storage and sync make each new application more expensive to add.

## Decision

One human owns a personal workspace. The owner can work alone or delegate selected actions to
multiple AI agents. The workspace can hold several personal and organisational contexts.
Changing context keeps the same Data Owner under [ADR-0006](0006-data-owner-account-policy.md).

Ship one platform with a choice of applications. Support a combined installation and distributions
with a single application. Keep Settings and navigation reachable in every distribution. The
owner can enable applications individually in **Settings → Modules**.

- The platform owns startup, registration, persistence, replay, sync and the application shell.
- Core includes [Contacts and workspace contexts](0009-shared-contact-identity.md), shared
  [Activities and Today](../plans/modular-platform/07-activities-and-today.md), and agent registration.
- Boards and Time Tracking own their respective domain rules.
  When two applications work together, an integration uses their
  [public APIs](0008-typescript-module-contracts.md). Each can still run by itself with Core.

## Considered options

- **Board extensions.** Making every application a board extension would force a standalone time
  tracker to load board setup and interpret projects as tasks.
- **Separate products and databases.** Independent releases would be simple. An owner would have
  to reconcile contact changes and reminders across multiple stores to see today's work.
- **One platform with selectable applications.** Chosen for shared identity and offline operation.
  It adds a compatibility obligation when two devices have different applications installed.

## Consequences

Disabling an application preserves its data. UI availability and the ability to process stored
events must be managed separately. A device missing an application must leave its history intact.
The [rollout plan](../plans/modular-platform/01-architecture.md) covers mixed versions and snapshots.

[ADR-0004](0004-event-sourced-sync.md) and [ADR-0005](0005-reducer-sole-read-model-writer.md)
continue to govern every application. The roadmap adds no requirement for a server, AI provider,
organisation profile or other human accounts.
