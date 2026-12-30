# Platform architecture and sync

[Plan index](00-vision.md) · [Platform decision](../../adr/0007-modular-platform.md)

The shell must start offline with any selected application. A person logging time needs access
to Settings, identity and sync even if the build contains no Boards page.

## Proposed dependency boundaries

Arrows point from a consumer to the public API it needs. Each optional application can run
with Core alone. An optional navigation shortcut illustrates a small integration.

```mermaid
flowchart TD
    Shortcut["Open tracker from Boards"] --> Boards
    Shortcut --> TT["Time Tracking"]
    Boards --> Core
    TT --> Core
    Core["Core modules · Contacts, identities, Activities, Today, agents"] --> Platform
    Platform["Shell, registry, settings, shared UI and event engine"] --> Local["IndexedDB"]
    Platform -. optional sync .-> Remote["PocketBase"]
```

Keep the shell responsible for composing the selected modules. Core defines extension points
for panels, actions and Today queries. Applications register contributions through those
interfaces. Core can display linked projects without importing Time Tracking's internal state.

| Proposed location under `client/src/` | Responsibility |
|---|---|
| `core/` | Shared runtime, module contracts, registry and startup |
| `shared/` | Presentation components, icons, styles and domain-independent utilities |
| `modules/<id>/` | One core or optional module with a manifest, public API, domain, event handlers, UI and installation guide |
| `integrations/<id>/` | Optional behaviour that calls the public APIs of two or more modules |

Introduce these boundaries gradually around existing files. Check imports in CI so a shared
component cannot import an application reducer and one application cannot reach into another's
storage. The registry can import a module's registration entry point. Its consumers depend only
on the public API.

## One path for changes

```text
Browser UI                  Future REST / MCP adapters
    |                                  |
    +----------> Typed command <-------+
                       |
              Domain rules and actor checks
                       |
                scheduleDomainEvent
                       |
Remote events ----> ingestEvent / batch ingest
                       |
              Pure reducer for the scope
                       |
            Read model + change notification
                       |
               Queries and views
```

Core orders events with the existing hybrid logical clock (HLC), persists events and projections,
coordinates tabs, and handles optional PocketBase sync. Local projection stays synchronous.
Persistence remains asynchronous. See [ADR-0004](../../adr/0004-event-sourced-sync.md) and
[ADR-0005](../../adr/0005-reducer-sole-read-model-writer.md) for ordering, batching and exceptions.

A module owns its commands, queries, event definitions, pure reducer and snapshot representation.
A reducer reads only its own prior state and event. A query may join public results across scopes.
A missing contact or activity during replay leaves an unresolved link until the data arrives.
Replaying events must never schedule work or invoke a second module's commands.

## What changes in the client

| Current location | Target responsibility |
|---|---|
| [Page startup](../../../client/src/modules/page-boot.js) and [board entry](../../../client/src/kanban.js) | Boot Core and account controls independently of the selected application. Defer board setup to Boards. |
| [Event validation](../../../client/src/modules/event-sourcing/event-validation.js) and [reducer](../../../client/src/modules/reducer.js) | Register allowed scope and event type pairs with their validators and handlers. Preserve existing wire names. |
| [Projector](../../../client/src/modules/event-sourcing/read-model-projector.js) and [ingest](../../../client/src/modules/event-sourcing/ingest.js) | Extend the existing boardless slots to registered projections. Keep a single writer, including late events and rebuilds. |
| [Snapshot routing](../../../client/src/modules/event-sourcing/snapshot.js) and [snapshot sync](../../../client/src/modules/event-sourcing/snapshot-sync.js) | Resolve scope explicitly before decoding, adopting, uploading or collecting history. |
| [Sync leader](../../../client/src/modules/event-sourcing/sync-leader.js) and [account switch](../../../client/src/modules/event-sourcing/data-owner.js) | Discover participating scopes and cleanup hooks. Preserve generation checks and account-wide cleanup even when an app is off. |
| [Settings normalisation](../../../client/src/modules/normalize.js) | The current allowlist retains only `timeTracking`. Preserve unrelated namespaces when a supported module changes its settings. |

## Mixed installations are the main rollout risk

Existing clients interpret an unknown snapshot key as a board ID. PocketBase currently stores
all snapshot keys in `board_id` and [catch-up](../../../client/src/modules/event-sourcing/realtime.js)
loads the owner's snapshots before events. Adding a new sentinel such as `__activities__` alone can
produce a phantom board. Filtering navigation cannot fix this.

1. Preserve existing board IDs, global mapping (empty on the server), `__timetracking__`, event
   scopes and local keys. Add fixtures from the current format before changing dispatch.
2. Separate “understood by this build” from “enabled for use”. For an understood scope, replay
   and sync continue with the UI off. For an unsupported scope, leave stored data untouched,
   skip adoption and cleanup, and keep its sync position unchanged. A future capable build
   must be able to catch up from a snapshot plus newer events.
3. Introduce a compatible way to keep new snapshot formats out of legacy readers. Candidate
   approaches are separate storage for new scopes or a proven client compatibility gate.
   An updated reader alone cannot protect an old client. Resolve the mechanism before publishing
   new scopes to an existing sync account. Local-only development can proceed independently.
4. Test unknown event versions within a known scope as well. If the projection cannot be rebuilt
   safely, pause writes and compaction for that scope and explain the upgrade needed. Continue
   processing unrelated scopes.

The existing 30-day grace window and late-arrival limits still apply. Preserve meeting outcomes
and approvals in snapshot-backed records because covered events can be collected. A second
device joining after cleanup must still see that history.

## Proof

Run a combined build, a reduced build and a legacy client against fixtures for the same owner.
Include a late event, a snapshot-only history, a disabled UI, a tab taking over sync and an account
switch with unsynced changes. Check for identical supported projections, intact unsupported data,
no new board and no upload under the wrong owner.
