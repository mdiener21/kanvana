# TypeScript contracts and gradual adoption

[Plan index](00-vision.md) · [API decision](../../adr/0008-typescript-module-contracts.md)

Start at the public boundary. The first useful check is that an integration cannot accidentally
pass a context ID where a contact ID is required, or treat a failed command as a saved record.

## Proposed public API

This example covers creating and listing contacts. The host binds the local owner or authorised
agent and its permissions. Each write specifies a personal or group context.

```typescript
type Id<Kind extends string> = string & { readonly __kind: Kind };
type ContactId = Id<'contact'>;
type GroupId = Id<'group'>;
type Context = { kind: 'personal' } | { kind: 'group'; groupId: GroupId };
type ContactRole = 'member' | 'organiser' | 'personal';

type FailureCode =
  | 'INVALID_INPUT' | 'NOT_FOUND' | 'CONFLICT' | 'FORBIDDEN'
  | 'MODULE_DISABLED' | 'APPROVAL_REQUIRED' | 'PERSISTENCE_FAILED';

type Result<T> =
  | { ok: true; value: T }
  | { ok: false; error: { code: FailureCode; message: string; field?: string } };

type NewContact =
  | { kind: 'person'; displayName: string; companyId?: ContactId }
  | { kind: 'company'; displayName: string; legalName?: string };

type ContactSummary = Readonly<{
  id: ContactId;
  kind: NewContact['kind'];
  displayName: string;
  archived: boolean;
}>;

interface ContactsApi {
  create(input: {
    context: Context;
    contact: NewContact;
    roles?: readonly ContactRole[];
  }): Promise<Result<ContactSummary>>;
  list(input: { context: Context; cursor?: string; limit?: number }): Result<{
    items: readonly ContactSummary[];
    nextCursor: string | null;
  }>;
}
```

- `create` validates names and resolves a supplied employer to a Company. Core allocates IDs,
  timestamps and actor metadata. The context determines the initial relationship. A contact can
  have different roles in different groups.
- `list` returns visible contacts for that context. Use a bounded page size, stable ordering by
  display name then ID and a cursor tied to the query. A subsequent edit can change the order.
- Use the result union for expected errors. IDs are UUIDs at runtime. Validate incoming data from
  forms, files, remote events, REST and MCP. Decode into typed values at the boundary. Keep command
  checks such as “is this contact archived?” in the domain.
- Local changes project immediately. The proposed command promise reports IndexedDB completion,
  separate from PocketBase delivery. Today's [emitter](../../../client/src/modules/event-sourcing/emitter.js)
  logs persistence errors internally. Provide a real commit result and surface failure before
  adopting this promise contract. See [retry behaviour](08-ai-agents.md).

## Migration sequence

1. Introduce a strict TypeScript check with `noEmit` for the new contracts. Keep JS imports
   working with `allowJs` and restrict the initial check to migrated boundaries. Configure lint
   for TypeScript files and add the check to CI. The current [package](../../../client/package.json)
   has no explicit TypeScript check.
2. Start with the [manifest](02-module-system.md) and a typed wrapper of Time Tracking.
   Keep the existing JavaScript callers and `{ ok: false, reason }` results working. Map them
   at the boundary as the new API is introduced.
3. Give each module a typed event union, pure reducer, versioned snapshot decoder and read-only
   queries. Keep these private to the data registration. A UI or agent gets commands and
   queries only. Use named exports and factories.
4. Type new modules from their first commit. Convert existing code when its boundary changes.
   Update [coding standards](../../../CODING_STANDARDS.md) and the domain context alongside
   the first implementation. No runtime framework is required.

Test type errors for swapped IDs and invalid contact variants. Test external inputs with missing
fields and invalid IDs. Replay old fixtures through new handlers before changing persisted shapes.
