# Optional modules own their projection, and a new scope starts local-only

**Status: proposed** (#389)

The CRM is the first application built as an optional module. It needs events, a reducer and snapshots
like Boards and Time Tracking. Two things stand in the way: the engine knows its scopes by name, and older
clients read a snapshot key they don't know as a board id, so publishing a new scope creates a phantom board.

## Decision

- A module is a manifest plus a **Projection** (`client/src/core/module-contracts.ts`): scope, initial
  state, decoders for events and stored state, and a pure reducer. `core/registry.ts` lists the installed
  ones. The engine handles any registered scope the same way, and the projector stays the only writer
  ([ADR-0005](0005-reducer-sole-read-model-writer.md)).
- The projection is registered whether or not the application is switched on. Settings → Modules only
  changes what this device shows (`core/enabled-modules.ts`, `localStorage`).
- A Projection declares `sync: 'local-only' | 'synced'`. The CRM is `local-only`: its events are stored as
  needing no push, its snapshots are not uploaded, and anything the server holds under its name is ignored.
  Storing them that way also stops a tab still running an older version from pushing them.
- Stored data from a newer version pauses the scope: it is neither shown nor changed.
- Modules are TypeScript, checked by `npm run typecheck`, with a runtime check at every edge.

## Considered options

- **A separate IndexedDB database for the CRM.** Needs no engine changes, but adds a second write path
  outside the reducer, and turning on sync later would mean moving everybody's data.
- **Sync from the first release.** Unsafe until older clients can be kept away from new snapshot keys.

## Consequences

- CRM data lives in one browser. The CRM page offers a JSON backup, and switching accounts warns before
  deleting it.
- To sync a module later: settle how old clients are kept out, change the flag, then re-mark its stored
  events as unsynced or upload a snapshot first.
- The CRM holds its own accounts and contacts until the shared Contacts of #389 exist. Its ids are UUIDs,
  so they can be linked then.
