# Combined and standalone deployments

[Plan index](00-vision.md) · [Module lifecycle](02-module-system.md)

## Available today

The existing [Vite configuration](../../../client/vite.config.js) builds the board, reports,
calendar, imprint and Time Tracking pages together. The clock on the board links to
`timetracking.html`. The current build has no module selector or independent build profiles.

From the repository root, build the existing combined client with the following commands.

```bash
cd client
npm ci
npm run build
```

Serve the contents of `client/dist/` together on the same origin. From `client/`, `npm run dev`
runs the development site. Use `/` for Boards and `/timetracking.html` for Time Tracking.
For local sync setup see [the repository guide](../../../AGENTS.md#local-pocketbase).
The [production Dockerfile](../../../Dockerfile) builds the client and serves it with nginx.
The [development Compose stack](../../../docker-compose.yml) also runs PocketBase.

Under the existing [Data Owner policy](../../adr/0006-data-owner-account-policy.md), first
sign-in claims previously unowned offline data for sync. Signing out leaves local records
readable. Before importing a real address book, make those consequences explicit in onboarding
and test the account-switch path. A context switch does not isolate data on a shared browser.

## Proposed installation model

The operator selects first-party applications for a build. The build always includes Core.
The owner can then enable installed applications individually in **Settings → Modules**.
A combined distribution can include future applications turned off until the owner wants them.
A smaller distribution omits unused application code. Adding an omitted application requires
an updated deployment in the first design.

| Proposed selection | First page on a clean install | Installation guide and smoke check |
|---|---|---|
| `boards` | Boards | [Boards](05-boards-migration.md) · Create and move a task offline. |
| `timetracking` | Time Tracker | [Time Tracking](06-timetracking-migration.md) · Log time without a board. |
| `boards, timetracking` | Boards | Enable the clock link, log time and return to the same board. |

These selections describe build inputs. The exact configuration syntax remains open.
Each application will ship a README with supported Core versions, dependencies, tested build
and deployment commands, activation steps, its direct URL, backup and recovery instructions,
and a check for both standalone and combined installations.

## Proposed upgrade path for an operator

1. Inventory the current origin, installed applications, active devices and pending writes.
   Verify a restorable backup for every affected scope before migrating. Existing board
   exports do not include Time Tracking records.
2. Build the selected applications together. Derive Vite inputs, navigation, default page,
   PWA start URL and [precache contents](../../../client/scripts/pwa-build.mjs) from that
   selection. Check for links and assets from excluded pages. Preserve the previous origin
   and database identity during an in-place upgrade.
3. Serve a consistent release. Verify a fresh install and an existing cached installation,
   reload offline and check Settings remains reachable with all optional applications off.
   The owner can select a different start page. Fall back to Today if it becomes unavailable.
4. Before enabling sync of new scopes, verify the [mixed-client rollout](01-architecture.md)
   against older clients and other deployment profiles. Re-enable a disabled application
   and verify records, pending edits and cross-application links.
5. For a UI rollback, disable the affected application first. Keep a reader compatible with
   any newly written data. Only redeploy an older release after checking it can preserve the
   current formats. Never clear IndexedDB as part of a routine deployment.

Different origins have separate browser storage. Two standalone sites on different origins
need an explicit transfer or compatible sync to see the same data. To work offline on one
shared workspace, deploy the selected applications together under one origin.
