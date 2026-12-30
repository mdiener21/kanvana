# One human, multiple agents and shared domain APIs

[Plan index](00-vision.md) · [API decision](../../adr/0008-typescript-module-contracts.md)

The human owns the workspace and controls delegation. Each agent has a stable registration,
a purpose, permitted operations and allowed workspace contexts. Two agents can run the same
model with different permissions. A personal-only installation needs no agent configuration.

## Example delegation

| Agent | Allowed in its assigned context | Reserved for the human |
|---|---|---|
| Planner | Suggest dates and propose a task list | Accept changes to existing deadlines |
| Time report assistant | Summarise recorded time for a selected project | Correct or delete entries |
| Board organiser | Suggest labels and flag duplicates | Combine or delete tasks |

These are proposed defaults. Resolve the caller from the session or adapter binding. Check
the requested operation, context and record at execution time. Restrict results as well as
writes. A revoked grant or disabled application must stop pending agent execution.

## Provenance and approval

The [current actor model](../../../CONTEXT.md#actor-model) stores
`actor: { type: 'agent', id: '<model-name>' }` for agent events. Preserve that meaning.
Add separate agent registration and operation identifiers, with a compatible round trip through
local persistence, PocketBase and replay. Preserve relevant provenance on long-lived records
so it survives event cleanup. Keep legacy events readable when those identifiers are absent.

For a proposed change to task deadlines, show the human the board, affected tasks and new
dates. Bind approval to the reviewed revision. Changing the board, task list or dates requires
another review. Record who proposed, approved and performed the change.

## Adapter sequence

1. **TypeScript.** Implement [commands and queries](03-typescript-migration.md) locally.
   Expose operations such as listing due Activities, reading project totals and proposing tasks.
   Apply the same domain rules for a click, an agent or an integration.
2. **REST.** Expose selected operations through validated requests, bounded list queries and
   consistent errors. Distinguish invalid input, missing records, permission denial, stale
   revisions and unavailable modules. Preserve the domain error code in each response.
3. **MCP.** Map selected operations to typed tools with the same permissions, error meanings
   and approval flow. Treat retrieved websites, imported notes and tool results as untrusted
   content. They cannot change grants or authorise actions.

Both adapters need an explicit way to reach the authoritative workspace. A separately running
process cannot assume access to the open browser's IndexedDB. A local bridge to a running
client is one option. Decide on hosting, authentication, disconnected behaviour and supported
operations before promising background access. PocketBase currently transports events and
snapshots. Writing raw PocketBase records would bypass the command boundary.

## Retries and concurrent agents

For a retryable command, the initiator creates one intent ID and keeps it across attempts.
Bind it to the owner, context, caller, operation and canonical input. Atomically claim it at
the command authority. Return a conflict for a concurrent attempt or changed input, and replay
the saved result for an identical completed request. Commit the local outcome with its events.
Set retention to cover the longest supported retry path.

A timeout after an external action can leave the outcome unknown. Preserve the intent and
reconcile before retrying. Independent offline devices cannot both guarantee exclusive execution
of an external action. Require an agreed authority for those operations. Until then, keep them
human-executed. PocketBase event deduplication alone cannot deduplicate two newly generated
events for one intent.

Test two agents using the same model, a stale proposal, a wrong-context request, a replayed
confirmation, loss of a response after commit and an account change while work is pending.
