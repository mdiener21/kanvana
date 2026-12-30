# Boards as an independent application

[Plan index](00-vision.md) · [Deployment](09-deployment.md)

Keep the current board experience for existing users. They can open the same URL, create a task
offline, drag it to Done and open their reports without choosing a group or creating a contact.

## Installation and deployment

The [current combined build](09-deployment.md) opens Boards at `index.html`. The proposed
`boards` selection includes the board, Calendar and Reports alongside Core. Deploy it alone
or together with `timetracking`. Provide a Boards entry in **Settings → Modules**.
Keep existing page URLs in builds that include their applications.

## Migration steps

1. Move application-level Settings, module navigation, authentication, theme and sync controls
   out of the board page's exclusive control. Keep per-board options and the active board
   selection in Boards. Register shortcuts only while their owning page is active.
2. Isolate board startup and seeds behind the Boards registration. Inspect
   [startup and default board creation](../../../client/src/modules/storage.js),
   [seed data](../../../client/src/modules/event-sourcing/read-model-seed.js) and
   [the account's first pull](../../../client/src/modules/event-sourcing/data-owner.js).
   A Time Tracking launch must not publish a default board.
3. Preserve existing UUIDs, board scopes, labels, task relationships, ordering and column
   history. Keep `isDoneColumn` semantics including legacy IDs. Preserve the special demo-task
   replay behaviour from [ADR-0004](../../adr/0004-event-sourced-sync.md).
4. Offer optional group and contact associations. Existing boards default to personal with
   no contact. Load a board through its public API. Expose open dated tasks to
   [Today](07-activities-and-today.md) and related boards on the contact page.
5. Extract shared presentation only when a second application needs it. Keep card movement
   and column-order rules within Boards.

## Compatibility checks

- Upgrade a populated board, round-trip a [board export](../../spec/import-export.md) and verify
  the resulting board on a second device. Define portable contact-link handling before extending
  the export format. Avoid exporting the owner's address book with a board.
- Disable Boards with a linked Activity. Verify Today retains the Activity and removes the task.
  Re-enable Boards and confirm the same IDs and task order.
- Run a build without Boards through initial load, sign-in, account switch and reconnect.
  Check for accidental board events and broken back links. Return to the combined build and
  verify the original boards are unchanged.
- Compare drag, keyboard, mobile, page-load and sync performance with the
  [current test baselines](../../spec/testing.md).
