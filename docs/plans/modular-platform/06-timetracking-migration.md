# Time Tracking as the first application migration

[Plan index](00-vision.md) · [Existing behaviour](../../spec/time-tracking.md)

Start here because [createTimeTracking](../../../client/src/modules/timetracking-api.js)
already receives storage reads, an emitter, a subscription and device preferences through
[an adapter](../../../client/src/modules/timetracking-api-storage.js). Extract the application
before changing how Customers refer to Contacts. That separates two sources of migration risk.

## Installation and deployment

Today the clock in Boards opens `timetracking.html` in the [combined build](09-deployment.md).
For the proposed independent distribution, select `timetracking` and Core. To add it to Boards,
include both applications in the deployment and enable Time Tracking in **Settings → Modules**.
If the build excludes it, show which deployment change is needed. Verify direct startup,
offline reload, project creation, manual entry and a report without a Boards page.

## First step — preserve the existing model

- Keep `timetracking`, `__timetracking__`, `kanvana:timetracking` and existing
  `customer.*`, `project.*` and `time_entry.*` events. New Contacts events use a separate
  vocabulary. A Customer from a historical event must still rebuild correctly.
- Register the state factory, validation, handlers, snapshot decoding and UI separately.
  Move the board header clock and **Back to Board** link into conditional navigation.
  Keep reports, project management and preferences accessible without Boards.
- Preserve `globalSettings.timeTracking` and the
  [legacy Work week migration](../../../client/src/modules/timetracking-legacy-work-week.js).
  Keep last-used project and report period device-local. Clear owner-specific selections when
  the Data Owner changes, even when Time Tracking is disabled.

## Second step — connect to Contacts

A legacy Customer is a record of how work is tracked. It has a stable ID, display name, colour,
archive state and Work week. A Contact describes the person or organisation. A name like
“Workshop” cannot reliably identify either kind.

1. Add an optional link from the Customer to a Contact and record the working context for
   new associations. Keep `Time Entry → Project → Customer` unchanged. Continue to show
   unlinked historical Customers, including archived ones.
2. Offer a review list to link each Customer to an existing Contact, create a Person or
   Company, or leave it unlinked. Never merge by name. New work can select an existing
   Contact while keeping the Work week in Time Tracking.
3. Emit the association through a validated command. Repeating a confirmed link should be a
   no-op. Surface competing choices for review. Changing the link must not rewrite time
   intervals, move projects or combine work targets.
4. Calculate contact totals by linked Customer IDs within the selected context. Restoring
   or archiving a Contact must preserve historical reports and the application's existing
   rules for referenced Customers and Projects.

## Proof

Compare counts, project links, logged milliseconds, Target and Balance before and after the
upgrade. With a project filter, the Balance must still cover its Customer's entire Work week
across projects. Include overnight entries, a timezone change, an archived Customer, a legacy global
Work week and a delete racing a new reference. Exercise linking offline, reloading twice,
adopting a snapshot on a fresh device and switching owners with a pending entry. Existing
[entry](../../../client/tests/e2e/timetracking-entry.spec.ts) and
[Work week](../../../client/tests/e2e/timetracking-work-week.spec.ts) journeys remain useful
regression checks.
