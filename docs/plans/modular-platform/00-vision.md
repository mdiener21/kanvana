# Kanvana modular platform

**Design agreed 2026-12-30.** These documents describe planned work. The
[current domain model](../../../CONTEXT.md) and [feature specs](../../spec/) describe the
existing application. The ADRs record the decisions. Examples, interface sketches, deployment
profiles and sequencing in these plans are proposals until implemented and tested.

One person can use Boards, Time Tracking or both with the same local-first workspace. The
owner can keep personal and group projects separate, add applications through Settings and
delegate selected actions to AI agents. An account is only needed for optional device sync.

## What is settled and what needs review

| Status | Scope |
|---|---|
| Current behaviour | Boards and Time Tracking ship together as browser pages. Time Tracking owns its own Customers. PocketBase sync is optional. |
| Agreed direction | A shared platform with independently deployable applications, Settings → Modules, core Contacts, shared Activities and Today. Use TypeScript domain APIs first, then REST and MCP adapters. |
| Design proposals | First-party build profiles, per-device switches, integration modules, context-specific contact roles, review of legacy Customer links and the order of migration. |
| Open decisions | Compatibility with older clients, complete backup and restore, and adapter hosting. See the [roadmap](10-roadmap.md#decisions-still-open). |

**Next step** — [Review the design before splitting it into implementation issues](10-roadmap.md#review-before-implementation-issues).
The document numbers are reading references. The roadmap defines the proposed sequence.

## A day in the workspace

1. Open a personal board. A task due today appears in **Today** without any contact setup.
2. Select a community project and schedule a planning meeting. See the same meeting in
   Activities, on the linked contact and in Today.
3. Enable Time Tracking. Record time for the project without creating another board.
4. Turn off Time Tracking. The meeting and board remain available. Edit a task offline.
5. Re-enable Time Tracking. Verify the original entry and the offline edit are both present.

## Reading guide

| Question | Plan | Decision |
|---|---|---|
| What runs in every distribution? | [Architecture and sync](01-architecture.md) · [Module system](02-module-system.md) | [ADR-0007](../../adr/0007-modular-platform.md) |
| What can a module or agent call? | [TypeScript contracts](03-typescript-migration.md) · [Agents and adapters](08-ai-agents.md) | [ADR-0008](../../adr/0008-typescript-module-contracts.md) |
| Who owns a record and whom does it concern? | [Contacts and contexts](04-contacts.md) | [ADR-0009](../../adr/0009-shared-contact-identity.md) |
| Where do calls, meetings and deadlines appear? | [Activities and Today](07-activities-and-today.md) | [ADR-0007](../../adr/0007-modular-platform.md) |
| How do existing installations upgrade? | [Boards](05-boards-migration.md) · [Time Tracking](06-timetracking-migration.md) | [Reducer ownership](../../adr/0005-reducer-sole-read-model-writer.md) |
| What ships first and how will we check it? | [Deployment](09-deployment.md) · [Roadmap](10-roadmap.md) | [Data Owner](../../adr/0006-data-owner-account-policy.md) |

## Scope

The initial design covers first-party applications. A public extension marketplace,
multi-user accounts and separate tenants per context are outside the first release.
