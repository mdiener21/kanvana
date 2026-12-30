# Module registration and lifecycle

[Plan index](00-vision.md) · [Deployment profiles](09-deployment.md)

An installation contains Core and a selection of applications. Each installed module supplies
a manifest. The same registry drives Settings, navigation, build inputs and integrations.
Keeping one list prevents a link from pointing to a page omitted from the build.

## Types of module

| Kind | Examples | Lifecycle |
|---|---|---|
| Core | Contacts, profile, workspace contexts, Activities, Today, agent registry | Included in every build. No setup required for personal use. |
| Application | Boards, Time Tracking | Selectable in **Settings → Modules** when installed. |
| Integration | Boards + Time Tracking navigation | Active while all required applications are enabled. |

When both applications are enabled, a small integration can add a clock shortcut to Boards
and a return link to Time Tracking. A tracker-only installation can use the shell to open
Settings. Neither application needs to import the other's internal implementation.

## Proposed manifest

```typescript
type ModuleManifest = {
  readonly id: string;
  readonly name: string;
  readonly requires: readonly string[];
} & (
  | { readonly kind: 'core' }
  | { readonly kind: 'app'; readonly entry: string }
  | { readonly kind: 'integration' }
);

const trackerShortcut = {
  id: 'boards-timetracking',
  name: 'Time Tracking shortcut',
  kind: 'integration',
  requires: ['boards', 'timetracking']
} as const satisfies ModuleManifest;
```

IDs are stable across renames. Resolve dependencies before mounting. Reject duplicate IDs,
missing required dependencies, cycles and competing registrations for the same event handler.
Use a release manifest to pin a compatible set of first-party modules for each build.

## Two lifetimes

The host registers data handlers once per installation at startup. It activates the user
interface and integrations only while enabled. The following sketch shows how those lifetimes
can be separated. An integration contributing a button needs only the activation interface.

```typescript
type Decoded<T> =
  | { kind: 'valid'; value: T }
  | { kind: 'unsupported' }
  | { kind: 'invalid'; reason: string };

interface Projection<State, DomainEvent> {
  readonly scope: string;
  initialState(): State;
  decodeEvent(raw: unknown): Decoded<DomainEvent>;
  decodeSnapshot(raw: unknown): Decoded<State>;
  reduce(state: Readonly<State>, event: DomainEvent): State;
}

interface Activation<Services> {
  activate(services: Services, lifetime: AbortSignal): void;
}
```

Core validates the event envelope and routes it to the registered scope. The module checks
the event variant and payload. The separate unsupported result lets Core distinguish a newer
schema from a malformed record. Services expose only the required public APIs and UI hooks.
Core aborts the activation lifetime on disable or startup failure. Registered controls and
subscriptions must release their resources on that signal.

## Startup and changes

1. Register installed data handlers before storage load, migrations or replay. Restore the
   current Data Owner, settings and supported projections through the existing startup path.
2. Compute enabled applications from availability and preferences. Keep Boards and Time
   Tracking available on existing combined installs. Never silently enable a missing dependency.
3. Register enabled navigation, contact panels, Today queries and permitted agent operations.
   Mount the selected page. On a fresh single-application install, open that application.
4. On disable, stop dependent integrations first. Remove commands, shortcuts, subscriptions,
   routes and panels. Keep pending writes, sync and data for supported scopes. Offer a safe
   destination for a direct link to a disabled application.
5. On re-enable, attach each contribution once and render from the existing projection. If
   activation fails, dispose any partial registrations and leave Settings accessible.

For the first release, prefer device-local enablement per owner so a desktop and phone can show
different applications. Keep domain preferences such as Time Tracking's date format synced
through [global settings](../../adr/0003-global-settings-layer.md). A device-local toggle must
never overwrite another device's available modules.

Removing code requires a deployment change in this proposal. Destructive data removal is a
separate operation. Before removing support for a scope, resolve pending writes and provide
a verified way to restore its data. A board JSON export only covers board data.

## Extension example

Contacts offers a place to register a panel by stable ID. Boards supplies a query for linked
boards. Time Tracking supplies a query for linked projects. Contacts renders the enabled
panels without knowing either projection's layout. Disabling Time Tracking removes the project
panel and the clock shortcut while retaining the Boards panel. Test that sequence twice to
detect duplicate handlers.
