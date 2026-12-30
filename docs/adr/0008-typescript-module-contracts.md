# TypeScript domain APIs precede REST and MCP adapters

**Status** — Accepted direction, 2026-12-30. Implementation is planned.

Time Tracking already separates its [domain operations](../../client/src/modules/timetracking-api.js)
from the [storage adapter](../../client/src/modules/timetracking-api-storage.js). An agent and a person
using the browser should encounter the same rules for moving a task or recording time.
Duplicating those rules in every interface would make the decision depend on the caller.

## Decision

Define module manifests, commands, query results, identifiers and errors in TypeScript. Introduce
the contracts incrementally around existing JavaScript. Keep one public contract per module and
prefer additive evolution. A module owns its domain events, validation, pure reduction and
projection schema. The platform supplies scoped reads and the shared event engine.

The browser invokes the domain API directly. REST and Model Context Protocol (MCP) adapters can
later expose selected operations. They resolve who is calling, validate input, invoke the same
commands and translate results. The domain checks permissions and validates operations. Only the
event path updates projections, as required by [ADR-0005](0005-reducer-sole-read-model-writer.md).

## Considered options

- **REST first.** A mandatory service would complicate local-only use. Building separate browser
  and server implementations would duplicate validation and command behaviour.
- **Expose storage or raw events to integrations.** This would let callers bypass domain checks
  and bind external tools to internal event payloads and migrations.
- **Typed domain APIs with adapters.** Chosen for one testable implementation that can run
  offline. Network-facing operations require extra work for durable responses and retry safety.

## Consequences

Type checking needs its own build check. Imported documents, remote events and adapter inputs
still need runtime validation. A successful local render can precede a failed IndexedDB write.
An adapter must establish durable command outcomes before promising safe retries.

See the [contract plan](../plans/modular-platform/03-typescript-migration.md) and
[agent and adapter plan](../plans/modular-platform/08-ai-agents.md). Transport hosting and
wire formats remain open.
