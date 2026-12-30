# Delivery sequence and acceptance checks

[Plan index](00-vision.md) · [Deployment](09-deployment.md)

This is a proposed order of delivery. Each step should leave the existing board and tracker
usable. New application scopes can be exercised locally while the sync compatibility work is
underway.

## Review before implementation issues

Review the [three decisions](00-vision.md#reading-guide), the linked plans and the current
code together. Record findings on the parent issue before creating implementation issues.
For each blocker, cite the affected file or decision, describe the failure scenario and propose
a change or a test. Separate questions that affect the first milestone from later decisions.

1. Trace the first milestone from Settings through startup, event handling, sync and reactivation.
   Identify which behaviour must remain available when the application UI is disabled.
2. Walk through a clean standalone install, an upgrade, an account switch and a mixed-version
   sync. Verify that rollback and missing-module behaviour protect existing data.
3. Use one contact in two groups. Trace a reminder, a board task, a time report and an agent
   proposal through the owning APIs. Check context filters, actor identity and approvals.
4. Compare the scope with existing work on [agent registration](https://github.com/mdiener21/kanvana/issues/77),
   [skill-based assignment](https://github.com/mdiener21/kanvana/issues/76),
   [duplicate Customers](https://github.com/mdiener21/kanvana/issues/274) and
   [late events](https://github.com/mdiener21/kanvana/issues/185). Flag overlap before
   proposing new tickets. These issues have their own scope and remain independent.

Conclude with a recommendation on whether the first milestone is ready to split. After review,
link implementation issues to the parent with their dependencies, user-visible outcomes and
acceptance checks. Keep the parent open to track delivery.

## First milestone — make Time Tracking optional

On a current installation with boards, a customer, a project and time entries, disable Time
Tracking from Settings. The clock, shortcuts and entry points disappear. Edit a board offline,
reload and re-enable Time Tracking. The same project, entries and totals must be present.
Repeat with a second device that kept tracking time while the first had the UI disabled.

This demonstrates the most important distinction in the platform. A user can stop using an
application while the system continues to understand its data.

## Proposed work

| Step | Deliverable | Evidence required to move on |
|---|---|---|
| 1 | [Typed boundaries](03-typescript-migration.md) and [registry](02-module-system.md) | Check manifests, missing dependencies and swapped IDs. Replay existing board and tracker fixtures unchanged. |
| 2 | Shared Settings and the [Time Tracking](06-timetracking-migration.md) toggle | Pass the first milestone. Keep existing preferences and direct URLs working on upgrade. |
| 3 | [Boards extraction](05-boards-migration.md) and independent builds | Start either app alone, reload offline, sign in and switch accounts. A tracker-only installation creates no board. |
| 4 | [Compatible scope handling](01-architecture.md) | A reduced or older client cannot misread or collect another application's history. An upgraded device recovers from snapshots after event cleanup. |
| 5 | [Contacts and identities](04-contacts.md) | Use two groups and Personal in one workspace. Link a legacy Customer without changing its reports. |
| 6 | [Activities and Today](07-activities-and-today.md) | Reschedule one shared call across devices, filter by context and complete a board task through its owning API. |
| 7 | [Agent access](08-ai-agents.md) | Exercise the typed API with distinct agents and human approvals, then verify the same outcomes through REST and MCP. |

Design actor context and command results in step 1 so the UI and eventual adapters exercise
the same rules. Add each application's install and deployment guide with its first runnable build.
Steps 1–3 can prove the existing applications locally. Verify step 4 before releasing a reduced
build that shares a sync account with the combined build. In particular, test a device missing
an application separately from a device with its UI switched off.

## Decisions still open

| Decide before | Question | How to resolve it |
|---|---|---|
| Standalone builds | How should operators select applications and owners store toggle preferences? | Try the same manifest in local development, static builds and Docker. Check phone and desktop preferences independently. |
| New synced scopes | How will old readers be isolated from new snapshots? | Compare a compatible storage change with a version gate using a legacy client and a fresh device. |
| Workspace migration | What can be restored across all installed applications? | Rehearse a full backup and restore, including references, disabled apps and unresolved matches. |
| External adapters | Where do commands execute when the browser is closed? | Demonstrate a single command authority, durable replies and retry handling before offering unattended operation. |

## Verification during implementation

Use unit tests for reducers, contracts and migration fixtures, DOM tests for storage and
registration, and Playwright journeys for independent builds, Settings and Today. Include the
PWA suite, live PocketBase tests for mixed devices and the
[performance baselines](../../spec/testing.md) for startup, rendering and replay.
Keep [CONTEXT.md](../../../CONTEXT.md) and current specs aligned with each shipped change.
