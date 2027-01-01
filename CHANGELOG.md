# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- CRM: an optional module for accounts, contacts, sales pipeline and follow-ups, with Excel workbook import and backup. Turn it on in Settings → Modules; its data stays on this device and does not sync yet (#389).

## [3.4.32] - 2026-12-27

### Changed

- Maintenance updates.

## [3.4.31] - 2026-12-19

### Fixed

- Time tracking: Reports filtered to a project now show that project's customer's Balance (Logged, Target and +/−) instead of hiding it.

## [3.4.27] - 2026-11-23

### Fixed

- Board: the picker and page title stay in sync with the active board after creation, import, and remote updates (#353).

- Board: opening, renaming, or deleting a board in Manage Boards keeps the picker and page title in sync. Pressing Enter on a board deleted on another device refreshes the list and keeps the current board open (#354).

## [3.4.26] - 2026-11-21

### Changed

- Maintenance updates.

## [3.4.25] - 2026-11-17

### Changed

- Help: the in-app Help now covers everything you can do, including time tracking, swim lanes, reports, sync and backups (#347).
- The board footer now says your data is saved in this browser, instead of mentioning localStorage (#347).

## [3.4.24] - 2026-11-17

### Changed

- Board: on desktop the ⋮ controls menu opens as a full-height panel on the right, in the Time Tracker sidebar's style, instead of a dropdown. Escape closes it (#344).

## [3.4.23] - 2026-11-16

### Changed

- Storage: one normalised board read, `loadBoard(id)`, serves the active board and every other board. Exporting a board now writes normalised tasks (priority, done date, column history), and reading another board's columns now includes its Done column, as the board itself shows. Reports, the calendar and the event-log backfill read through the same path; `loadTasksForBoard`, `loadColumnsForBoard`, `loadLabelsForBoard`, `loadSettingsForBoard` and the unused `exportTasks` are removed. Reading settings for a board that has none no longer stores the defaults (#333).

- Internal: the legacy localStorage → IndexedDB migration and the IDB state normalisation moved out of `storage.js` into `boot-migration.js`, with direct tests; the default board and demo seed data moved to the Read Model (`event-sourcing/read-model-seed.js`). No change in behaviour (#334).
- Storage: opening a board no longer writes its tasks back. Legacy task data (priority, done date, column history, relationships, subtasks) is normalised each time it is read. A stored task with no dates and no column history gets its column history stamped once, by the boot migration, so it reads the same in every session; a task that arrives undated later (sync, import) reads with no column history rather than a per-session time. Renaming a board updates the board list only through its `board.updated` event (#330).
- Tests seed boards and global settings through domain events (`tests/fixtures/seed-read-model.js`), and storage no longer exports `saveTasks`, `saveColumns`, `saveLabels` or `saveGlobalSettings`, which wrote the read model without an event; the Read Model's now-unused `setBoardSlice` is gone too (#329, #330).

## [3.4.22] - 2026-11-15

### Changed

- Maintenance updates.

## [3.4.21] - 2026-11-15

### Changed

- Maintenance updates.

## [3.4.20] - 2026-11-13

### Changed

- Board on phones: the header row (logo and board name) and the footer are gone, so columns run from the top edge to the tab bar. The Kanvana logo now sits beside the Controls sheet title.
- Board: a click anywhere on a collapsed column expands it, not just its chevron button. Same for collapsed column headers in swim lane view.

## [3.4.19] - 2026-11-13

### Changed

- Board on phones: the header icons move to a bottom tab bar, styled like Time Tracking's. Controls, Notifications, Time Tracker and Search sit in thumb reach with labels; swipe the bar for Reports, Calendar, Dark mode and Help. Search opens just above the bar. The menu button is now named "Controls".
- Board on phones: sign-in and sync status leave the header and become the first row of the Controls sheet; the cloud quick button is gone. The sheet no longer repeats notifications, dark mode, reports, calendar or help.

## [3.4.18] - 2026-11-13

### Changed

- Maintenance updates.

## [3.4.17] - 2026-11-13

### Changed

- Board header: a clock quick-action next to the notifications bell opens Time Tracking; the Time Tracking entry is gone from the menu (#313).
- Board on phones: task search and sign-in/sync move out of the menu into header icons. Search drops in below the header; the cloud icon shows sync state and opens sign-in or the session panel. Opening the menu no longer raises the keyboard. Screen readers hear the sync state and an applied search filter in the icons' names, and every header icon is a 44×44px touch target with the header still on one row (#313).
- Time Tracking on phones: the Time Tracker / Reports / Projects / Settings tabs move from the top to a tab bar fixed to the bottom edge; an entry's row menu opens upward when it would sit under the tab bar, and stays placed as the page scrolls or resizes (#313).
- Development: `npm run dev` pre-bundles every page's dependencies at startup, so the first load of each page no longer stalls while Vite discovers them (#313).

## [3.4.16] - 2026-11-12

### Changed

- Maintenance updates.

## [3.4.15] - 2026-11-12

### Fixed

- Time Tracker on phones: the page scrolls vertically again, so entries below the fold can be reached and edited.
- Calendar on phones: the list of tasks due on the selected day is no longer cut off below the month grid on short screens or busy days; the page scrolls down to it.

## [3.4.14] - 2026-11-11

### Added

- Time Tracking: each customer in Projects & Customers has a **Work week** (Weekly hours and Workdays), edited in a collapsible row editor that summarises it as e.g. `40h · Mon–Fri` or `No target`; archived customers stay editable (#301).

### Changed

- Time Tracking: Weekly hours and Workdays are no longer global Settings; they live only on each customer's Work week. **Upgrading:** the first time you open Time Tracking, your global Weekly hours and Workdays move to your Default customer (if it has no Work week yet), so the "This week" badge and Reports show the same Balance as before, and the global values are removed. Without a Default customer the global values are dropped; set a Work week on a customer to get a Target again (#303).

- Time Tracking Reports: the Balance card works per customer. Filtered to a customer it shows that customer's Logged, Target and Balance against its own Work week; unfiltered it shows the Default customer's, matching the "This week" badge. It is hidden under a project filter, with no Default customer, and for a customer without Weekly hours (#302).

- Time Tracker: the "This week" badge and week-strip meters now show the Default customer's Balance, counting only its entries against its Work week from its first entry (and up to its last while archived); day and week totals still count every customer. With no Default customer, or one without a Work week, the badge is hidden (#301).

## [3.4.13] - 2026-11-11

### Added

- Rename a Time Tracker entry in place: click its description (or press `F2` on the selected row), then `Enter` or click away to save and `Esc` to cancel. Clicking an entry's project or customer opens the edit dialog (#287).
- The Time Tracker header shows the ISO week and a strip of seven day cells with each day's logged time and, when Weekly hours is set, a meter against the day's Target; clicking a day jumps to its entries, and the week's total now sits beside the "This week" Balance. Switching Time Tracking sections now opens each at its top (#291).
- Time Tracker: Fill chips below the entry bar offer today's three newest untracked gaps (e.g. `Fill 12:45 – 13:00`), and `f` fills the gap before the selected entry; both pre-fill the entry bar without saving (#290).
- The Time Tracker list shows untracked gaps of 5 minutes or more between a day's entries as slim hatched rows, e.g. `10:30 – 10:45 · 15 min untracked`. **Fill** puts the gap's date and times into the entry bar, keeps the project and description, and saves nothing until you press Enter or Add. Gaps are hidden while a customer or project filter is active (#289).
- Time Tracker on phones: tap an entry's start – end to change its times (Start is selected, with the number pad up), or its project to change the project; each row's edit, duplicate and delete now sit in one ⋯ menu.

### Changed

- Time Tracker entries use the Ledger layout: each row shows its project colour as a left rail and a dot while project and customer names stay readable in every theme, durations line up with the day total, and phones get a two-line row. Each day heading gains a bar showing when you tracked time, with a marker for now on today (#286).
- Time Tracker: the entry bar labels every field, groups Date, Start, End and Duration into one time block, shows the project's colour dot and a shorthand hint, and a new entry's Start now continues from the last entry today (#288).
- Time Tracker on phones: Start and End open the number pad and every field has a Done key; time, date and project values are selected when you tap them, so you type straight over them; saving or filling a gap no longer pops the keyboard back up; the page fits a 360px screen, the top bar takes one line and Add stays above the keyboard.
- Time Tracker: Fill chips and `f` are off while a customer or project filter is active, like gap rows, and the day's coverage bar always shows the whole day.

### Fixed

- Time Tracker: a page left open no longer saves a stale End time; an untouched entry bar moves its default times to now when you come back to it or save.
- Time Tracker: a future day in the week strip no longer shows a full meter for time logged ahead, and a gap after a long entry that contains a shorter one now shows right above that long entry.
- Time Tracker: muted labels, future days, today's label and Fill buttons meet 4.5:1 contrast.
- Time Tracker on phones: the Date field in the entry bar no longer truncates its value on Pixel 5, so the full date stays readable while keeping the layout overflow-free.

## [3.4.12] - 2026-11-08

### Fixed

- Editing a task in the form now updates its "Updated" date on every device: the date travels in the edit's events instead of being set on this device only, and a save with no changes leaves it alone.
- Moving a task to another column in the task form now records its "Updated" date, done date and column history from the move event when the stored board needed tidying on load, so the board matches what other devices replay. Removed a leftover relationship helper that had no effect.

## [3.4.11] - 2026-11-08

### Changed

- Maintenance updates.

## [3.4.10] - 2026-11-07

### Changed

- Moving a task now records and syncs only the columns the move touches instead of the whole board, so a move on a 1,000-task board syncs about 1.5 KB instead of about 107 KB. Devices on an older version keep working, and boards converge whichever kind of move arrives first (#140).
- Large boards save faster: moving a task now stores the board's tasks, not its columns, labels, settings and board list as well. The same goes for changes arriving from another device (#141).
- Saving a task that changes several things at once now redraws the board once and saves it once. On a 1,000-task board, a save that changes the title, a label, a link, a sub-task and the column went from 7 redraws to 1 and takes about a third of the time. The same save no longer shows half-finished steps in another open tab, and a burst of changes from another device redraws far less often (#142).

### Fixed

- A time-tracking project no longer shows `? / Project` on one device after its customer was created on another. A browser tab that missed a sync update could save its outdated copy of the time-tracking data over the correct one, and nothing repaired it. Each device now records which changes its time-tracking data and global settings hold, and on opening it applies any it is missing. The first start after updating rebuilds both from this device's change history once.
- Dragging a task no longer gives cards that aren't on screen (Done past "Show more", filtered-out or collapsed cards) the same position as a visible card. They now keep their place behind the card they followed (#140).
- Dropping a task on a swimlane board, including into Done, now updates the board in place instead of rebuilding it, closing the last path to the renderer crash seen on large boards (#139). A drop across lanes now updates the board once instead of twice (#142).
- A change that alters nothing, such as a repeat of a task's creation arriving from another device, no longer redraws the board or saves it again (#138).
- A column, label, settings or board-name change whose save failed is now saved again by the next edit on that board, instead of reverting on reload (#141).
- A task's "Updated" date now changes when you drag it to another column or swimlane, and that date reaches your other devices (#142).
- Moving a task to another column from the task form now puts it at the top of that column, as dragging into Done and new tasks do, instead of sharing a position with a card already there (#140).
- Deleting a label or a column now redraws the board and saves once, however many tasks it touches (#142).
- A drop that needs the board rebuilt now rebuilds it once the drag has finished, not during it (#139).

## [3.4.9] - 2026-11-03

### Changed

- Exported boards are now named `{boardName}-YYYY-MM-DD.json`, as the import/export spec says, instead of `{boardName}_board_{timestamp}.json`. A second export on the same day has the same name, so your browser adds its own suffix, such as ` (1)` (#262).

### Fixed

- An edit followed straight away by a page reload is no longer lost in Chromium browsers. An edit and its sync event are now saved together or not at all, so a reload can no longer keep a change that never syncs (#256).
- A new column now goes just before Done on a default board instead of first. When two devices add columns offline, Done no longer ends up before one of them after they sync (#259).
- The first-run demo tasks now have the same ids on every device, so an edit or move of one on a device reaches the same task on the others. A device with no demo tasks doesn't gain them from a snapshot, so work done in a demo task doesn't reach it (#263).
- A column's WIP limit is no longer lost when a board is exported and imported (#257).
- A board's countdown thresholds are no longer lost when a board is exported and imported (#258).
- Clicking a day in the calendar after changing month now lists that day's tasks instead of none (#260).
- The Personal Work Kanban template is now offered when creating a board (#261).

## [3.4.8] - 2026-11-02

### Added

- With several tabs open, an edit in one tab now shows in the others straight away, and swimlane changes do too (#222).

### Changed

- With several tabs open, only one tab now talks to the server. When you close it, another tab takes over within a few seconds, and every tab shows the same sync status (#222).
- Signing in, opening the app or coming back online now downloads your changes once instead of two or three times, so sync finishes sooner (#219).

### Fixed

- An edit in one tab can no longer be undone on reload by another tab that had not seen it yet (#222).
- Going offline now stops all sync activity, including upload retries, until the connection returns. The app then catches up first and sends your queued changes after that (#219).
- Signing out now stops all sync activity, so nothing is sent to the server until you sign in again. Your edits stay on this device and are sent at your next sign-in (#219).
- A tab that had not yet heard about an account switch can no longer write the previous account's changes into the new account's data. It reloads instead (#221).
- Signing out or signing in while the app was refreshing your login could sign you back in or replace the new account's login. It no longer can (#221).
- Sync paused by a rejected login now stays paused through a network drop until you sign in again, instead of resuming on the rejected login (#219).
- Signing in with a different account no longer uploads the previous account's changes to the new account or shows its boards. This browser's data now belongs to one account. Another account signing in replaces it, and if changes have not reached the server yet you are asked first: discard them and continue, or cancel and sign out with everything kept (#221).

## [3.4.7] - 2026-10-28

### Added

- Rename customers and projects in Time Tracking using the pencil button.

## [3.4.6] - 2026-10-28

### Changed

- Patch releases are prepared automatically after successful CI, with the existing changelog notes and required checks before publication.

## [3.4.5] - 2026-10-28

### Fixed

- Syncing a board to a new device is faster again. While it catches up, the app now saves each board's tasks, columns, labels and settings once when the sync is done, instead of once for every synced change. In the 400-task test this cut the saves from 6,400 to 8 and the time until every card shows from about 18.6 s to about 4.5 s. Your own edits during a sync are still saved at once. If the tab closes during a sync, the board is saved as far as it got (#237).
- Syncing a board to a new device is faster still. The app used to copy the whole board once for every synced change; it now applies all the changes for a board to one copy. In the 400-task test the time until every card shows dropped from about 4.4 s to about 2.5 s. Rebuilding a board from its history after a late change, and folding changes into a board snapshot, use the same faster path (#238).

## [3.4.4] - 2026-10-27

### Added

- The performance suite now measures a fresh signed-in device catching up 400 tasks (800 events) with PocketBase mocked. It records the time until every synced card is shown, the board renders and the read-model writes during the catch-up, and fails when they exceed their budgets. The baseline after the single-render fix is about 18.6 s, 1 render and 6,400 writes (#235).

### Fixed

- Syncing many changes is faster again: the app no longer reads this device's clock id from storage for every synced change, only once per session (#236).

## [3.4.3] - 2026-10-27

### Fixed

- Syncing a board to a new or long-offline device is much faster, and the board no longer blinks while it syncs. The app used to redraw the whole board once for every synced change and wait for each change to be saved before applying the next. It now saves them together and redraws once when the sync is done.

## [3.4.2] - 2026-10-26

### Changed

- Updated the PocketBase JS SDK to 0.28.1, which fixes a realtime race when the first connection is made and corrects `pb.filter()` escaping (#198).
- CI now deploys GitHub Pages with `actions/upload-pages-artifact` v5 and `actions/deploy-pages` v5, which run on Node 24 (#195, #196).
- Updated Lucide icons to 1.61. Lucide 1.0 removed brand icons, so the "Sign in with Google" button now shows a globe icon instead of the Chrome logo (#199).
- Updated the test tooling to vitest 5, msw 3, jsdom 30 and Playwright 1.64. The test setup now installs its `localStorage` mock and `document` stubs through property definitions, because jsdom 30 makes these window properties read-only (#228).

### Security

- Updated `undici` to 7.30.1 to fix a high-severity TLS certificate validation bypass and a crash caused by TLS renegotiation (CVE-2026-87018) (#229).
- Updated `vitest` and `@vitest/mocker` to 4.1.12, which handles manual and redirect mocks more strictly (#230).

## [3.4.1] - 2026-10-24

### Fixed

- An imported board now syncs to your other devices. Before, only the empty board with its default columns reached them; the imported columns, tasks, labels and settings stayed on the device that did the import. Boards imported before this fix still don't sync: import the file again and delete the old copy.

## [3.4.0] - 2026-10-19

### Added

- Choose your workdays under Time Tracking → Settings ("Workdays", Mon–Fri by default). Your Weekly hours are now spread over those days only, so at 40 hours a Monday's Target is 8:00 instead of 5:43, and Saturday and Sunday add no Target. Time you log on a day off still counts towards your Balance. The setting syncs across your devices.

### Fixed

- The sync server no longer stores the same change twice when two open tabs, or a retry after a lost response, send it again. Existing duplicate copies are removed (the first one received is kept), and the app counts such a resend as synced instead of retrying it (#217).

### Changed

- Online Mode now syncs only through events and snapshots. The old whole-board sync (full push and pull, auto-sync and its local id mapping) is gone from the app, so deleting a board while signed in no longer calls the old PocketBase collections; the deletion reaches your other devices as an event. On first start after the update the app removes the leftover `kanbanSyncMap` and `kanbanAutoSyncEnabled` entries from browser storage (#215).
- Targets and Balances now follow your Workdays rather than spreading Weekly hours over all seven days. A finished week is still exactly your Weekly hours, but months and years change: at 40 hours, October 2026 is 176:00 instead of 177:09 and 2026 is 2088:00 instead of 2085:43.

### Security

- The old `boards` table on the sync server is now read-only, like the other old tables. Signed-in users can still read their own boards there but can no longer create, change or delete them, so a board's owner can no longer be changed. Boards still sync through events as before (#216).

## [3.3.0] - 2026-10-16

### Added

- Time Tracking is easier to use on a phone or tablet. Every Time Tracking button is now at least 44×44px, and on touch devices the edit, duplicate and delete buttons on a time entry are always shown instead of only on hover (#205).
- Enter your contractual weekly hours under Time Tracking → Settings ("Weekly hours (contract)", decimals such as 38.5 allowed). The Time Tracker then shows a "This week" badge with your balance so far, such as `+2:30` in green or `−1:15` in red, and it updates as you add, edit or delete entries. Leave the field empty to turn it off. The value syncs across your devices (#206).
- Reports can now show a week as well as a month. Use the new Week | Month switch; `[` / `]` and the arrow buttons step through whichever you picked, and the choice is remembered on this device. The week view shows each day from Monday to Sunday and the customer / project table. With Weekly hours set, a card above the report shows Logged, Target and Balance for the week or month, such as `−1:15` in red or `+2:30` in green. It is hidden while a customer or project filter is active, for future periods and for periods before your first entry. Tapping the "This week" badge on the Time Tracker opens this week in Reports (#208).
- Reports can now show a whole year. Pick Year in the Week | Month | Year switch to see one bar per month and the customer / project table for the calendar year; `[` / `]` and the arrow buttons step by year. With Weekly hours set, the card shows the year's Target and Balance (2026 at 40h is 2085:43 once the year is over), counted so far for the current year and from your first entry if you started mid-year. The Balance starts again on 1 January. The month Targets of a year now add up exactly to the year Target (#209).

### Changed

- The Time Tracking button is now at the top of the board menu.

## [3.2.2] - 2026-10-15

### Added

- CI now runs a Semgrep security scan (`p/security-audit` and `p/secrets`) and blocks deploy jobs until the scan passes.

### Fixed

- Boards and tasks now keep syncing between signed-in devices after a few days. The login is renewed at startup, hourly, and whenever you return to the tab. A login that expired while the app was closed now signs you out, so you are asked to log in again instead of the app showing "Live" while nothing synced.

## [3.2.1] - 2026-10-15

### Fixed

- CI now fails when the test job fails, so large-board performance budgets block regressions. The Chromium harness also measures and budgets real first-start event-log backfill separately from returning-user startup and task moves.
- CI now runs ESLint and stores Chromium performance measurements. Drop and heap limits are based on three GitHub-hosted runs, while a manual calibration workflow collects new startup and backfill baselines. A fast performance smoke test validates startup timing before browser load completes.
- Sorting a column by due date or priority now stays sorted when a late change from another device arrives, and the new order shows on your other signed-in devices too (#184).

## [3.2.0] - 2026-10-14

### Added

- Open the new Time Tracking page from the board menu. It has a collapsible sidebar with Time Tracker, Reports, Projects and Settings sections, works on mobile, and links back to the board.
- Add customers and their projects inline on the Projects page by pressing Enter. Each gets a colour automatically. Empty or duplicate names show a message and nothing is saved. Customers and projects sync to your other signed-in devices.
- Keyboard shortcuts on the Time Tracking page: `g t`, `g r`, `g p` and `g s` switch sections and move focus to the section's heading, so `Tab` continues inside that section. `?` shows the shortcut list with focus inside it (`Tab` stays in the list, other shortcuts are paused) and `Esc` closes it and returns focus to where you were.
- Log time on the Time Tracker: enter a description, pick a `Customer / Project`, and set date, start, end or duration, then press Enter. Start, End and Duration stay in sync, an end before the start counts as the next day (`+1 day`), and shorthand such as `930`, `2:30pm`, `90m`, `1.5`, `t` or `y` is understood. Entries without a project, with an archived project or with zero duration show a message and are not saved. Logged time syncs to your other signed-in devices.
- Time entries are listed by day, newest first, under `Today`, `Yesterday` or the weekday and date, with a total per day. An entry that runs past midnight counts towards the day it started.
- Time Tracker shortcuts: `n` jumps to a new entry, `Enter` saves, `Esc` leaves a field, and `Alt+↑` / `Alt+↓` move Start, End or Duration by 15 minutes.
- Correct your time log from the keyboard: `j` / `k` select an entry, `e` (or double-click) opens it for editing with the same linked fields as the entry bar (`Enter` saves, `Esc` cancels), `d` duplicates it starting now with the same project, description and duration, and `Del` asks for confirmation inline (`y` deletes permanently, `Esc` keeps it). Hovering or selecting a row also shows edit, duplicate and delete buttons. An entry can keep a project that has since been archived, but cannot be moved to or duplicated on an archived project. Edits and deletions sync to your other signed-in devices.
- Archive and unarchive customers and projects on the Projects page. Archived items are greyed out and no longer offered when logging time (archiving a customer hides all its projects), but their existing entries stay in the list and in the day totals. A project with no time entries, or a customer with no projects, can be deleted; otherwise the delete button is disabled and explains "In use — archive instead". Archiving and deleting sync to your other signed-in devices, and a delete from another device never removes an item that is still in use — it is archived instead.
- Filter the time entry list by customer, project or both; `/` jumps to the filter and "All" resets it. Picking a customer narrows the project list to that customer's projects. Archived customers and projects can still be picked, marked as archived. Day totals, the entry count and `j` / `k` selection only cover the entries shown.
- Configure Time Tracking on the Settings section: a default customer and project (pre-filled in the entry bar; changing the customer picks its first active project; a default that has since been archived stays shown as "(archived)" but is not pre-filled), date format (`DD.MM.YYYY`, `MM/DD/YYYY`, `YYYY-MM-DD`), 12- or 24-hour time, timezone, and duration as `7:30` or `7.50 h`, with a live preview. The entry bar, list and edit dialog follow the settings immediately, typed dates follow the chosen date format, and 24-hour and `h:mm` input keep working in the other formats. Changing the timezone re-groups entries without changing them. Settings are app-wide, separate from board settings, and sync to your other signed-in devices. Until you pick a timezone, each device uses its own browser timezone.
- The entry bar remembers the project you last saved or duplicated an entry on and pre-fills it for the next entry, also after a reload. Editing an entry does not change it. If that project (or its customer) has been archived or deleted, the default project from Settings is used instead, otherwise the field stays empty. The last-used project is remembered on this device only and is not synced.
- See where your month went on Reports: total time, number of entries and number of projects, a bar chart with one bar per day stacked by project colour (hover a segment for the project and duration), and a table of customers by total with their projects, share bars and a grand total. It opens on the current month and stays on it when the month rolls over or the timezone changes, until you pick another month; `‹` / `›` or `[` / `]` switch months. The same customer / project filter as the entry list applies to the whole page, and `/` jumps to it. Entries count wholly to the day and month they started, so 31 Oct 22:00 – 1 Nov 02:00 is October time. A month with no time shows "No time tracked this month". Durations follow the duration-format setting, and the chart follows light / dark mode.

### Changed

- Internal: local edits and events from other devices now enter the event log through one ingest interface (`event-sourcing/ingest.js`, #177). The unused `dispatcher.js` is removed. No behaviour change.
- The Time Tracking page now opens on the Time Tracker instead of Projects.
- The Time Tracking page background now follows dark mode.
- In dark mode, the Time Tracking page's hovered and selected rows, active sidebar item and blue accents (links, `+1 day`, focus rings) now use dark-theme colours that stay readable, instead of light-grey highlights.

- Sync now carries a separate time-tracking data stream alongside boards and global settings, in preparation for Time Tracking. No visible change.

### Fixed

- A deleted task stays deleted, even when an older change to it arrives from another device later or after a reload. After a reload, a change from this device that the server echoes back no longer overwrites a newer edit.
- Edits made offline are no longer lost when you keep working long enough for Kanvana to tidy up local history. Changes that have not reached the server yet are kept and sent once you are back online.
- Two devices that edit the same thing now show the same result, whatever order the changes arrive in (#179). A change that arrives late, for example from a device that was offline, is put in its place by time instead of overwriting newer edits. Changes up to 30 days old are kept for this on the device and on the server; a change that reaches the server more than 30 days after it was made is ignored on every other device and logged, whatever each device has saved locally. This needs the new server migration that records when the server received each change. The live update and the catch-up after reconnecting now treat late changes the same way.
- Deleting a board now also removes its stored delete records and sync memory instead of leaving them behind (and no longer writes the board's tasks, columns and labels back right after deleting them).
- Uploading a saved state no longer fails part-way when the server's clock lags this device's and it refuses to clean up a change that is just inside the 30-day window; that change is kept and the rest of the cleanup goes on.
- Changes you have not synced yet no longer disappear from the board, the global settings or Time Tracking when this device picks up a newer saved state from the server at launch or after reconnecting (#180). They stay visible and are still sent. When the server's saved state is newer than all your changes, the board shows exactly that state, without items it has since removed.

### Security

- A malformed or hostile event from another device can no longer break the board or Time Tracking view (#181). Every event, local or synced, is checked before it is saved or shown. Events with an unknown type, a missing id, a malformed timestamp, an unknown scope, a board event without a board, or a missing payload are rejected and logged once, and sync skips them and carries on with the rest. Unknown entity fields are dropped, an entity's id is taken only from the event itself (so a forged id in the payload can no longer bring a deleted task back or rename an item), customer, project, label and column colours must be hex colours (anything else falls back to a default colour, or is ignored in an update), and an event stamped more than 60 seconds ahead of this device's clock is rejected (it is picked up by a later sync once that time has come), so a device with a clock far in the future can no longer override every later edit.

## [3.1.7] - 2026-10-05

### Fixed

- Boards created from a template now sync their real columns, tasks and settings to other devices instead of showing only To Do, In Progress and Done.
- Opening a board while its columns are still syncing no longer adds an extra Done column.
- Downloading one board's snapshot no longer adds unrelated, empty boards on another device.

## [3.1.6] - 2026-10-04

### Added

- Install Kanvana as a standalone app with its proper logo on Android and Apple devices. Cache the production app for offline launches, and offer a reload when a new version is ready while preserving local boards and tasks.

## [3.1.5] - 2026-10-04

### Fixed

- Download all account boards on login even when the realtime connection stalls or fails. Fetch missed changes after automatic realtime reconnects, and retain delayed board events that arrive behind the catch-up watermark.

## [3.1.4] - 2026-09-17

### Changed

- Re-baselined the large-board performance harness's structural budgets. The drag fix in 3.1.3 cut swimlane DOM retention roughly in half — a 1,000-task swimlane board now retains 30,155 nodes where it retained 55,843 — so the recorded limits carried about 2x headroom and would no longer have caught a regression. Timing and heap baselines are unchanged; they belong to the reference runner.
- Made the E2E suite deterministic. Specs waited on `#board-container` being visible, which is static markup in `index.html` and proves nothing about the app, then ran against a board that had not rendered. Readiness is now `data-view-mode`, set by `renderBoard()`. Drag specs share one SortableJS-safe pointer-drag helper instead of three divergent copies plus `locator.dragTo()`, which cannot drive a drag now that every Sortable runs with `forceFallback`, and box measurement retries through the re-renders that fire while the board boots. The dev server now warms its module graph at start-up, so the first navigation no longer costs ~21s.

### Fixed

- Fixed the board controls menu (the toolbar's ellipsis button) ignoring clicks during app start-up. Its click handler was wired after `initStorage()` and the first render, leaving a window in which the button was on screen but inert; it is now wired before anything is awaited.

## [3.1.3] - 2026-09-16

### Fixed

- All drag interactions (task moves, column reordering, sub-task reordering, swim lane ordering) now use JavaScript dragging on desktop and touch devices, avoiding native browser drag sessions and card-text `DataTransfer` writes that may interact with workplace security software. Added browser coverage for 10- and 500-task boards, collapsed columns, swimlanes, repeated moves, and persistence after reload.

## [3.1.2] - 2026-09-03

### Fixed

- WIP colors now apply only to counter badges.

## [3.1.1] - 2026-09-03

### Fixed

- remove top column edge wip color from the column's accent colour
- Prevent CI-only startup render storms from event-log backfill, persist column edits before reload, and serialize consecutive drag-drop reconciliation.

## [3.1.0] - 2026-09-01

### Added

- Added per-column WIP limits. Each column carries a `wipLimit` (0 = unlimited) set in the Add Column and Edit Column modals. The column header counter shows `count/limit`, turning amber at the limit and red above it, and a column over its limit takes a red top edge so the breach stays readable when the header is collapsed or squeezed on mobile. Being at the limit is normal operation, so it is signalled by the counter alone — no top edge to compete with the column's accent colour. Limits are advisory and never block adding, dragging, importing, or syncing a task: under event-sourced sync a remote event cannot be rejected without breaking convergence, so a hard block would be a guarantee the sync model cannot keep. The Done column is exempt, counts are measured board-wide across swimlanes, and limits ride the existing `column.updated` event with no new event type.

### Changed

- Simplified the mobile board header into a single top row. On Samsung S23-sized screens the visible header now stays to logo or board name plus notifications and menu, while search and account or sync controls open in the mobile menu overlay instead of stacking across three persistent rows.
- Expanded the mobile controls menu into a full-screen overlay with an explicit close button so the search field, sync or account status, and board actions open at the top of the viewport instead of starting far down the screen.

### Fixed

- ci fix
- Fixed Online Mode losing some boards across devices after local snapshots. Board snapshots now only consider and garbage-collect events from their own board scope, so one board's snapshot cannot erase unsynced history for other boards before it reaches PocketBase.
- Fixed the legacy full-pull sync helper leaving pulled boards invisible locally by merging remote board rows into the local board list before returning.

## [3.0.8] - 2026-08-31

### Added

- Added a deterministic real-Chromium large-board performance harness (`npm run test:perf`) for 400-task and 1,000-task standard and swimlane boards. It runs against a production build and separately budgets synthetic IndexedDB fixture seeding, startup, real SortableJS pointer-drop latency, live cards, live DOM nodes, post-GC detached and retained DOM nodes, JavaScript heap, render counts, and browser crashes locally and in CI. Board-render marks are emitted only when the harness opts in, so production sessions do not accumulate them.

### Changed

- The `fetch-air-lake-temperatures` cron no longer records Faaker See; it now tracks Wörthersee water temperature and Viktring air temperature only. Existing `air_lake_temperatures` rows for Faaker See are left in place.

## [3.0.7] - 2026-08-02

### Fixed

- Fixed the `fetch-air-lake-temperatures` cron aborting with `ReferenceError: formatViennaTimestamp is not defined`. PocketBase's JSVM re-executes each hook callback in a fresh, isolated VM, so the date helpers declared at file scope in `backend/pb_hooks/air_lake_temperatures.pb.js` were never in scope at run time. They now live inside the `cronAdd` callback.

## [3.0.6] - 2026-08-01

### Removed

- Purged pre-event-sourcing rows from the PocketBase `events` collection (migration `1746100012`). They carried no `hlc` and no `scope` and used the old activity-log vocabulary (`task.column_moved`, `task.label_added`, …), so catch-up dropped them, the projector dropped them, and the reducer logged `Unknown event type` for every one on each device that pulled.

### Fixed

- Fixed local boards and tasks never reaching PocketBase. Events are only emitted going forward, so anything already in IndexedDB when event sourcing landed had no event log at all — it was invisible to sync while the header still read `Live ●` (queue depth 0 means "nothing queued", which a device with zero events also satisfies). A one-shot backfill (`event-sourcing/backfill.js`, run from `initStorage()`) now emits `board.created` / `column.created` / `label.created` / `task.created` for every pre-existing entity that has no `*.created` event yet, in an order a replaying device can rebuild from. Dedup is board-scoped, since column ids like `done` repeat across boards.
- Fixed boards deleted on one device reappearing on another. `applyBoardDeleted` records a soft-delete tombstone, but `listBoards()` returned every board regardless — unlike `loadTasksForBoard` / `loadColumnsForBoard` / `loadLabelsForBoard`, which all filter `deleted`. A device replaying `board.deleted` resurrected the board.
- Fixed snapshots being upload-only. `uploadSnapshot()` deletes the server events a snapshot covers, but nothing ever read one back, so a device joining after that GC pulled a log with the board's history already deleted and reconstructed nothing. Catch-up now hydrates from the newest server snapshot per scope (`downloadSnapshot()` / `downloadAllSnapshots()`) before replaying newer events, advancing `lastSeenHlc` to the snapshot's HLC. The read model is written through the projector (`hydrate()`), which stays its sole writer per ADR-0005.
- Fixed events left unsynced when a tab closes sitting in IndexedDB until the user happened to make an edit. `initSyncQueue()` now drains on startup when authenticated, matching `initRealtime()`, which already caught up on load.

## [3.0.5] - 2026-07-31

### Changed

- Made `dragdrop-done-crash.spec.js` deterministic on headless CI: it now drags via stepped `page.mouse` events instead of `locator.dragTo()`, which fired `dragstart`/`dragover` faster than SortableJS promotes `Sortable.active` and intermittently reverted the drop before `onEnd` ran. Same fix the 300-task perf spec already used.

## [3.0.4] - 2026-07-31

### Changed

- `render.js` now exposes two render adapters behind one read model — `renderBoard()` (full rebuild) and `reconcileBoard()` (in-place patch). The drop path's manual `syncTaskCounters`/`syncCollapsedTitles`/`syncMovedTaskDueDate` pass is gone; those helpers are now `reconcileBoard()`'s implementation, and the dead `syncTaskCounters` export was removed. Covered by `tests/dom/reconcile.test.js` (10 behaviors) plus the real-Chrome `dragdrop-done-crash.spec.js`.

### Fixed

- Fixed the Chrome renderer crash on drag-to-Done at its root cause instead of racing its timing. The `requestAnimationFrame`/`setTimeout` barriers of 3.0.1–3.0.3 only moved *when* the teardown fired; the crash returned because the barrier was racing Chrome's drag-finalize IPC, which is unobservable from JS. The mechanism itself is now removed: a drop opens a **drag-reconcile window** (`beginDragReconcile()`/`endDragReconcile()` in `render.js`), so the `DATA_CHANGED` the move emits is routed through the new `reconcileBoard()` adapter — a keyed, in-place DOM patch — instead of `renderBoard()`'s `innerHTML` reset. The just-dragged node Chrome still references is never detached, and Sortable is never re-initialised mid-`onEnd`. `reconcileBoard()` mirrors the full render (card moves/reorder, counters, collapsed titles, due dates, Done virtualization, board filter, notifications) and falls back to a full rebuild for swimlane mode or a structural column-set change.

## [3.0.3] - 2026-07-30

### Fixed

- Fixed Online Mode sync getting stuck at `Syncing… (N)` after login: `auth-changed` now starts an outbound event drain for pre-existing offline events, and the sync indicator rerenders on queue status changes when events finish, retry, or pause.

## [3.0.2] - 2026-07-30

### Fixed

- Fixed Chrome renderer crash on first drag-to-Done: the single `requestAnimationFrame` barrier was insufficient on Windows Chrome because Chrome's DnD browser-process IPC response arrives as a new task after the frame paints, not during the RAF. The barrier is now `requestAnimationFrame(() => setTimeout(resolve, 0))` — the RAF yields past `dragend`'s synchronous dispatch, and the nested `setTimeout(0)` yields past the frame paint into the next task-queue slot, after the IPC has settled and Chrome has released its references to the dragged nodes.
- Fixed drag/drop teardown leaks when the board re-renders or reinitializes during an active drag: Sortable cleanup now clears task and column drag body classes, pointer listeners, autoscroll state, collapsed drop-zone state, and hover classes. Done-column drops also avoid a redundant top-pin event because the primary drop handler already orders Done tasks through state.

## [3.0.1] - 2026-07-30

### Fixed

- Fixed Chrome renderer crash on second consecutive drag-to-Done: `onEnd` now defers all state mutations to the next animation frame (`requestAnimationFrame`) before calling `scheduleDomainEvent`, preventing `renderBoard()`'s synchronous `innerHTML` reset from detaching nodes that Chrome's DnD engine still holds references to.
- Fixed `dragdrop.spec.js` `should drag task from In Progress to Done` test with the 300-task performance fixture: replaced `dragTo` with `page.mouse` events and a 50 ms yield. Playwright's `dragTo` fires `dragstart` and `dragover` via CDP in rapid succession; SortableJS defers setting `Sortable.active` to the next event-loop tick (`setTimeout(0)` in `_dragStarted`), so `_onDragOver` saw a null `Sortable.active` and reverted every drop into a non-empty Done column. The `page.mouse` approach gives the timer time to fire between moves.

## [3.0.0] - 2026-07-16

### Added

- Event-sourced sync foundation: HLC module with persisted node IDs and IndexedDB v2 stores for events, snapshots, and reducer read models.
- Event-sourced reducer foundation with idempotent handlers for task, label, column, board, settings, subtask, and relationship events; feature modules now emit persisted domain events while keeping offline behavior intact.
- Snapshot module with local GC: periodic board snapshots written to IndexedDB; old events pruned after each snapshot; configurable snapshot interval.
- Event-sourced sync backend schema and outbound push queue (issue #112): PocketBase `events` collection extended with `hlc`/`scope`/`entity_id`, nullable `board`, `details`→`payload`, immutable updates; new `snapshots` collection; legacy collections locked read-only. Client `sync-queue` drains unsynced events to PocketBase in HLC order with a 5-deep in-flight cap, 500 ms debounce, three-tier retry (network backoff, auth-pause, permanent 4xx), online-event resume, and no-rollback semantics.
- Inbound realtime sync (issue #114): a PocketBase SSE subscription applies remote events live across devices, plus a launch/reconnect catch-up pull so a just-opened device converges without manual sync.
- Board scaffolding now emits domain events with a stable default board id (issue #114): a new device and an existing one converge on the same default board without a board-sharing handshake.
- Header sync-state indicator (issue #115): a single live indicator replaces the manual Sync button — `Live ●` (green) when online and synced, `Syncing… (N)` (yellow) while events drain, `⚠ N unsynced` (orange) when retrying or paused, and `Offline` (gray) when offline or signed out; updates without a page reload.

### Changed

- Reducer is now the sole writer of the read model (issue #118, ADR-0005): local mutations emit domain events only — the direct `save*()` read-model writes were removed. Events are projected synchronously on the local path so the UI stays instant, while remaining HLC-ordered for sync. Domain events were made self-complete so the read model reproduces from events alone: relationship inverses now emit for the target task, task creation/reorder emit the sibling-order change, `doneDate` is derived in the move reducer, swimlane drag reassignments emit their field changes, and subtask title edits propagate. This also fixes latent cross-device gaps where relationship inverses and column order never synced. Deletes are hard removals via `task.deleted` (no read-model tombstone).
- Read-model projection extracted from the `storage.js` god module into a dedicated `event-sourcing/read-model-projector.js` (issue #119, ADR-0005): `createReadModelProjector()` receives the in-memory `state` + schedulers by injection and owns `EVENT_EMITTED` subscription and projection. Behavior-preserving — the reducer stays pure and remains the sole read-model writer; no change to projection semantics, dedup, or snapshot scheduling.

### Removed

- Activity log feature retired: `activity.html`, `activity-log.js`, `activity-log-ui.js`, and `activity.js` removed; navigation links and all write-paths cleaned from tasks, columns, labels, storage, import/export, and sync modules.
- ADR-0001 (dual-log audit trail) superseded by ADR-0004 (domain-event stream).
- Online Mode PocketBase sync PRD documenting the current Go Online, auth, manual sync, auto-sync, and no-merge V1 contract.
- Global `softDeleteEnabled` setting and "Soft-delete tasks" toggle in App Settings.
- "Purge deleted tasks" settings action and `runPurge` flow.
- Settings UI now separates App-level settings from Board-level settings, making global preferences distinct from per-board configuration.
- Sync branching on `softDeleteEnabled` and `pendingHardDeletes`; deletion propagation now follows the domain-event stream/tombstone model.

### Changed

- CI now runs `npm audit` on every push and pull request, and Dependabot is configured for weekly npm and GitHub Actions dependency updates.

### Security

- Added HTTP security response headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Strict-Transport-Security`) to the production nginx config.
- Removed a duplicate Content-Security-Policy meta tag on the Impressum page; its stricter `script-src` was silently blocking the page's analytics script.

### Fixed

- Sync documentation now matches current Online Mode behavior: failed PocketBase health probes disable "Go Online" and show the probed health URL.
- Health probe URL now correctly uses `VITE_PB_URL` (e.g. `https://pb.kanvana.com/api/health`) instead of resolving relative to the app origin, preventing false "unreachable" reports.
- Login modal now shows the HTTP status code and backend URL on 5xx errors instead of a generic "Something went wrong" message.
- Sync server unreachability now shows a modal notification with the full backend URL so users know immediately when login/sync is unavailable rather than seeing a silent failure.
- Fixed desktop task drag autoscroll so long task lists scroll vertically while dragging a card near the list edge.
- Fixed Impressum page overflow so the legal content can scroll vertically on desktop and mobile.
- Fixed sub-task font size.
- Fixed missing scale icon for the legal/impressum page.
- Deleting a board while signed in now also deletes the mapped PocketBase board and its board-scoped columns, labels, tasks, relationships, and events before removing the local board.
- Board changes from another device now refresh the board selector live (issue #114): remotely created or renamed boards appear in the dropdown without a reload.
- Event-sourced PocketBase migration fixed for PocketBase v0.38.1 (issue #114): `events.board` is stored as TEXT (a client-side local UUID, not a `kanvana_boards` relation), so board-scoped events no longer fail validation; uses the v0.38.1 field API (`removeByName`/`add`).
- Added a follow-up PocketBase migration that defensively repairs deployed databases where `events.board` is still a relation, preventing `validation_missing_rel_records` failures when signed-in users save task changes.
- Corrected the frontend reverse-proxy URL in the Nginx configuration.
- Vite now loads the `client/.env.local` (dev) and `client/.env.production` (build) files: `envDir` was previously resolving to `client/src/`, so `VITE_PB_URL` was silently ignored and the app fell back to the same origin; the production build now correctly targets `https://pb.kanvana.com`. The Playwright e2e configs pin `VITE_PB_URL=/` so the sandboxed browser stays same-origin via the `/api` proxy.

## [2.0.0] - 2026-05-16

### Added

- `schema.js` — canonical factory functions (`createTask`, `createColumn`, `createLabel`, `createBoard`, `createSubTask`, `createRelationship`, `createActivityLogEntry`) that initialize all domain object fields to their documented defaults; `RELATIONSHIP_TYPES` and `ACTIVITY_ACTOR_TYPES` constants exported from the same module
- `activity-log.js` `createActivityEvent` now includes an `id` (UUID) field on every entry for deterministic PocketBase sync deduplication
- PocketBase migrations: `sub_tasks` (json), `swimlane_label_id` (text), `deleted` (bool) fields added to the `tasks` collection
- PocketBase migrations: `role` (text) and `deleted` (bool) fields added to the `columns` collection
- PocketBase migrations: `deleted` (bool) field added to the `labels` collection
- PocketBase `task_relationships` collection — stores directed relationship edges (type, task, target_task) with board-scoped ownership; replaces the previous JSON-only approach for cross-task queries and real-time subscriptions
- PocketBase `events` collection — unified event log for task-level `activityLog` and board-level `boardEvents`; task relation is optional so board events are first-class

### Changed

- Split `storage.js` into three modules: `idb-store.js` (IDB plumbing and key helpers), `board-serializer.js` (board import ID-remapping via `normalizeBoardModelIds`), and `storage.js` (in-memory state, CRUD, init, migration). No behavior change; `getBoardEventsKey` and `_flushPersistsForTesting` remain importable from `storage.js` via re-export.
- Moved `defaultColumnColor` to `normalize.js` alongside `isHexColor`.
- `sync.js` `pushBoardFull` and `pullAllBoards` now round-trip all task fields (`subTasks`, `swimlaneLabelId`, `deleted`), column `role`/`deleted`, label `deleted`, task relationships via the `task_relationships` collection, and activity log entries + board events via the `events` collection; legacy entries without an `id` are skipped during event sync
- `sync.js` syncMap extended with `task_relationships` and `events` buckets; existing stored sync maps are backfilled with empty buckets on load
- Restored the root production `Dockerfile` used by CI/GHCR builds and aligned the production Docker compose PocketBase service with the repository backend image.

### Fixed

- Fixed the CI Docker build path so `docker/build-push-action` can find the production Dockerfile and push the `prod` image target.
- Fixed Docker build context exclusions so local frontend dependencies and build output are not copied into production image builds.
- Fixed `sync.test.js` mock missing `loadBoardEvents` and `saveBoardEvents` exports added to `storage.js`; updated `pullAllBoards` test cases to mock the two new parallel PocketBase fetches (`task_relationships`, `events`)
- Fixed `activity-log.test.js` assertion to include the `id` field now returned by `createActivityEvent`
- Fixed CI workflow installing `firefox` Playwright browser while `playwright.config.js` only configures a `chromium` project; changed install step to `chromium`

## [1.7.1] - 2026-05-15

### Added

- Quick board switch: clicking the board name in the header (`#brand-text`) opens the Manage Boards modal
- `Ctrl+B` global keyboard shortcut opens the Manage Boards modal (ignored when an input/textarea/select is focused)
- Arrow key navigation (`ArrowDown`/`ArrowUp`) cycles through board items in the open Manage Boards modal; `Enter` activates the highlighted board and closes the modal
- `showBoardsModal` exported from `boards-modal.js` and re-exported via `modals.js`
- User-facing keyboard shortcut documentation with a complete shortcut table in `docs/user/keybindings.md`

### Fixed

- Add secret with production pocketbase url  VITE_PB_URL: ${{ secrets.VITE_PB_URL }}

## [1.7.0] - 2026-05-09

### Added

- Added Udami web analytics for kanvana gdpr compliant no tracking web analytics, so I know how many people visit.
- Soft-delete for tasks, columns, and labels: `deleteTask`, `deleteColumn`, `deleteLabel` now mark entities with `deleted: true` instead of hard-removing them; all read paths (`loadTasks`, `loadColumns`, `loadLabels`, board-scoped variants) filter deleted records so callers never see them
- `loadDeletedTasksForBoard(boardId)`, `loadDeletedColumnsForBoard(boardId)`, `loadDeletedLabelsForBoard(boardId)` — sync layer access to soft-deleted records before purge
- `purgeDeleted(boardId)` — hard-removes all `deleted: true` records from IDB for a given board; called by sync layer after confirmed PocketBase deletes
- `saveColumnsForBoard(boardId, columns)`, `saveTasksForBoard(boardId, tasks)`, `saveLabelsForBoard(boardId, labels)`, `saveSettingsForBoard(boardId, settings)` — board-scoped write fns in `storage.js`; used by pull to write data for any board without changing the active board
- `sync.js` — PocketBase sync module: `isAuthenticated`, `ensureAuthenticated` (returns false on refresh failure), `loginUser`, `registerUser` (no auto-login), `logoutUser`, `loginWithProvider`, `pushBoardFull(boardId)` (loads data from storage, upserts live entities, hard-deletes soft-deleted entities from PocketBase, calls `purgeDeleted`), `pullAllBoards` (fetches all boards, maps PB IDs to local IDs, writes via board-scoped storage fns, preserves active board)
- `auth-changed` custom event dispatched on `pb.authStore.onChange`
- `kanban.js` entry point now calls `initializeAuthSyncUI()` and `initializeAutoSync()` after `initializeBoardsUI()` — auth/sync fully live on page load
- `authsync.js` — auth/sync UI orchestration: `initializeAuthSyncUI()` wires login/logout/sync/pull handlers; PocketBase health probe on init (disables `#login-btn` with tooltip when unreachable); registration shows confirm-email message and returns to login mode (no auto-login); push calls `pushBoardFull(boardId)` per board + `enableAutoSync` + `scheduleAutoSync`; pull calls `pullAllBoards` + `renderBoard` + `initializeBoardsUI`; `alert()` replaced with `alertDialog`; `auth-changed` event updates UI
- Login modal (`#login-modal`) in `index.html`: email/social tabs, email login form with signup toggle, Google/Apple/Microsoft provider buttons, `#auth-message` status region
- Header auth controls in `index.html`: `#login-btn` (Go Online), `#user-info` chip with `#user-name` + `#sync-btn` + `#logout-btn` (hidden until logged in)
- `hideLoginModal()` exported from `modals.js`; login-modal added to Escape key handler
- `icons.js`: added `Cloud`, `RefreshCw`, `LogOut`, `Chrome`, `Apple`, `LayoutGrid` icons
- `auth.css` — auth and sync UI component styles using design tokens: `.user-info`, `.user-name`, `.login-tabs`, `.login-tab`, `.login-pane`, `.auth-message`, `.social-providers`, `.login-provider-btn`, `#sync-btn` spin animation, `.btn-text`; imported in `styles/index.css`
- `autosync.js` — per-board debounced auto-sync: `scheduleAutoSync(boardId)` debounces 700ms per board, per-board in-flight guard with queue, `kanban-local-change` listener scoped to boardId, `initializeAutoSync()` registers listener + catch-up push on page load, `isAutoSyncEnabled/enableAutoSync/disableAutoSync` feature flag; replaces global single-timer approach with per-board Map state
- `npm run test:overview` generates `tests/TEST-OVERVIEW.md`, an AI-readable inventory of test files, test cases, source plan links, and heuristic coverage gaps

### Changed

- chore: update version in README and enhance audit trail documentation fixed drift in spec
- `docker-compose.yml`: PocketBase service now builds from `devops/local/backend/Dockerfile`, port corrected to `8090`, healthcheck fixed to `http://localhost:8090/api/health`, data volume path corrected to `/pocketbase/data`
- nginx `default-dev.conf`: PocketBase upstream corrected from `pocketbase:80` to `pocketbase:8090`
- `kanban-local-change` custom event emitted from `saveTasks`, `saveColumns`, `saveLabels` with `{ boardId, entity }` detail — foundation for scoped auto-sync trigger
- Unit test window event mock in `tests/unit/setup.js` to support `CustomEvent` assertions in Node environment
- PocketBase backend Dockerfile at `devops/local/backend/Dockerfile` — builds from `adrianmusante/pocketbase:latest` with migrations baked in
- PocketBase JS migrations for all four collections (`boards`, `columns`, `labels`, `tasks`) with owner-only access rules (`owner = @request.auth.id` on all CRUD operations); migrations baked into Docker image at `/pocketbase/migrations/`

## [1.6.0] - 2026-05-01

### Added

- Audit trail: two-log architecture — each task now carries an embedded `activityLog` array; a separate per-board event store (`events:{boardId}` in IDB) records board-level events (column mutations, task deletions, column moves)
- `activity-log.js`: `createActivityEvent()` constructs validated event envelopes; `appendTaskActivity()` and `appendBoardEvent()` write to the appropriate store; `DEFAULT_HUMAN_ACTOR` constant for UI-driven mutations
- All task mutations now emit typed events: `task.created`, `task.title_changed`, `task.description_changed`, `task.priority_changed`, `task.due_date_changed`, `task.label_added`, `task.label_removed`, `task.relationship_added`, `task.relationship_removed`; column mutations emit `column.created`, `column.renamed`, `column.deleted`, `column.reordered`; task and column deletions emit `task.deleted`
- `activity-log-ui.js`: `formatActivityEvent()` converts any event to a human-readable string; `createTaskActivitySection()` returns a collapsible accordion for the task modal (collapsed by default, events newest-first)
- Task edit modal now includes a collapsible Activity section at the bottom of the right column showing the task's full history
- Board Activity page (`activity.html`) lists all board-level events newest-first with an empty state when no events exist; accessible via the Activity nav button in the header
- `normalizeActivityLog()` in `normalize.js` strips structurally invalid activity log entries on load
- Board export/import round-trips both `activityLog` per task and the board event store; malformed entries are dropped silently on import
- `deleteBoard()` now removes the associated board event store key to prevent orphaned IDB entries
- Docker Compose stack: nginx (static file server + PocketBase proxy) + PocketBase service (`spectado/pocketbase`)
- `Dockerfile`: multi-stage build — `node:20-alpine` builder stage bakes Vite output into `nginx:alpine` prod image
- `docker-compose.yml`: main compose file for local and VPS deployment
- `.env.example`: documented environment variables (NGINX_PORT, PB_VERSION, IMAGE_TAG)
- `nginx/nginx.conf` + `nginx/conf.d/default.conf`: nginx config with PocketBase proxy, security headers (X-Frame-Options, X-Content-Type-Options, Referrer-Policy), static asset caching
- `.dockerignore`: lean build context
- CI `ci.yml`: replaces `deploy.yml`; adds Docker multi-arch build + GHCR push (npm audit gate) before FTP deploy
- CI `deploy-docker.yml`: SSH-based VPS deployment triggered after successful CI build
- URLs in task descriptions are automatically rendered as clickable links on task cards — links open in a new tab and do not trigger the edit modal. Only `http://` and `https://` URLs are linkified; rendering uses DOM APIs (no innerHTML) for XSS safety.
- Live link preview strip in the task modal: when a `http://` or `https://` URL is present in the description field, clickable chips appear below the textarea in real time — no need to save first. Duplicate URLs are deduplicated. The strip hides itself when no URLs are present.

### Changed

- CI: replaced `deploy.yml` with `ci.yml` (docker-build + ftp-deploy jobs); FTP deploy now gated on Docker build success
- CI: all workflows standardized to Node 20
- Docker development now runs the frontend from `client/` in Vite dev mode via `docker compose up`, and the Dockerfile build paths now match the frontend package and nginx config locations
- Docker development now uses a single `docker-compose.yml`; the former `docker-compose.override.yml` dev settings were folded into the main compose file
- Board, column, label, and task model IDs are now normalized to UUIDs. The permanent Done column is identified by `role: "done"` so its ID can also be a UUID, while legacy imports, templates, and migrated storage rewrite old string IDs and references automatically.

### Fixed

- Docker Compose dev startup no longer throws `Error: spawn xdg-open ENOENT`; the containerized Vite command now disables browser auto-open (`--open false`)
- Docker Compose dev startup no longer fails with `npm ERR! enoent Could not read package.json`; the container now mounts the actual frontend package root at `/app`

## [1.5.0] - 2026-04-03

### Added

- RAID template board for project management and customer labels with label groups
- Legal/Impressum page (`impressum.html`) with publisher info, privacy policy, and obfuscated email reveal
- "Legal/Impressum" link at the bottom of the control menu with visual separator
- Label text color is now automatically set to black or white based on perceived luminance of the label background color for better readability

### Changed

- Label search in the task modal now highlights the first matching label and supports keyboard navigation (Arrow Up/Down to move highlight, Enter to toggle selection and clear search)
- When no labels match the search query, the "Create label" button is auto-highlighted and navigable with keyboard (Enter opens Create Label modal with search text pre-filled; arrow keys can move between it and any partial matches); after creation the new label is auto-added and the search box is cleared
- Updated `docs/spec/overview.md` to reflect IndexedDB storage (was still referencing localStorage in three places) and added all missing modules to the module map (normalize, security, dom, events, constants, task-card, task-modal, column-element, column-modal, boards-modal, labels-modal, swimlane-renderer, impressum)
- Updated `docs/specification-kanban.md` ownership map to include all current modules with their corresponding spec files
- Replaced the header's Lucide kanban icon with the Kanvana SVG logo while keeping the brand text bound to the active board name
- **Storage backend migrated from `localStorage` to IndexedDB** (`idb` wrapper, `kanvana-db` database). All board data now persists in a key-value IDB object store (`kv`) instead of localStorage, removing the hard 5–10 MB browser limit. Writes are non-blocking (async fire-and-forget). One-time automatic migration runs on first load for existing users.
- Added `initStorage()` async entry point called once per page load in `kanban.js`, `reports.js`, and `calendar.js` before any board rendering. All other storage functions remain synchronous via in-memory state.
- Added `loadTasksForBoard(id)`, `loadColumnsForBoard(id)`, `loadLabelsForBoard(id)`, `loadSettingsForBoard(id)` helpers for cross-board reads (used by board export).
- Added non-blocking quota monitoring: logs a console warning when IDB usage exceeds 80% of the browser's storage quota.
- Unit tests now use `fake-indexeddb` to polyfill IDB in Node.js; `_resetStorageForTesting()` resets in-memory state between tests. The reset function closes the IDB connection before nulling it so subsequent `deleteDB()` calls in test teardown are never blocked.
- Added `_flushPersistsForTesting()` export that awaits all in-flight IDB writes (`_pendingPersists` Set) before assertions run, eliminating timing races in cross-session roundtrip tests.
- Added `tests/unit/storage-idb.test.js` — 19 tests covering IDB-specific paths: fresh-start behaviour, cross-session persistence for tasks/columns/labels/settings/boards, `deleteBoard` IDB cleanup, multi-board and legacy single-board localStorage migration, idempotent re-migration guard, corrupt IDB resilience, and cross-board read helpers (`loadTasksForBoard` etc.).
- Renamed the project from "personal-kanban" to "kanvana"  kanvana == "Kanban" + "nirvana" # smooth flow
- Renamed link in page footer to Github Docs instead of "Documentation"
- Documentation .md docs to refer to kanvana better reflect new name within the documentation.
- Migrated all E2E tests from localStorage to IndexedDB seeding and assertions (`swimlanes-persistence`, `swimlanes-dnd`, `swimlanes-toggle`, `subtasks`, `create-task`, `dragdrop`); added `readIDBValue` / `readIDBSettings` helpers to `swimlanes.helpers.js`

### Fixed

- Sub-task inline edit: pressing Escape no longer saves the edited value (blur handler was committing after cancel)


## [1.4.0] - 2026-03-30

### Added (1.4.0)

- Sub-tasks: lightweight checklist items inside tasks with inline creation, completion tracking, drag-to-reorder, inline editing, and a donut progress indicator on task cards

### Changed (1.4.0)

- Sub-task progress indicator on task cards redesigned from a linear progress bar to an inline donut circle visualization with `completed/total Done` label in the footer row
- Relationship indicator row on task cards is now right-aligned
- Task cards are fully clickable to open the edit modal — click anywhere on the card except the delete button to edit; drag-and-drop remains unaffected

## [1.3.0] - 2026-03-30

### Added (1.3.0)

- Task relationships: link tasks together with typed relationships — **Prerequisite** (another task must complete first), **Dependent** (this task is needed by another), and **Related** (general connection).
- Relationships are bidirectional — adding a relationship automatically creates the inverse on the target task; removing one removes the inverse.
- Relationship badges displayed in the task edit modal as color-coded pills showing type and short ID (e.g. `prerequisite #ae2ry`). Clicking the short ID opens the linked task directly.
- Autocomplete search in the modal to find tasks by short ID (`#ae6a`) or title text; already-linked tasks show their current type and can be replaced by selecting them with a new type.
- Task cards show a `git-branch` icon with `relationships (N)` count when one or more relationships exist.
- New spec document `docs/spec/relationships.md` covering data model, bidirectional sync rules, UI behavior, and normalization.

### Changed (1.3.0)

- Import and export are now unified under Manage Boards; the main board toolbar no longer shows separate import/export buttons.
- Board export now includes `exportMeta` metadata with app version, schema version, and export timestamp.
- Export and import now share the same strict structural validation path for board payload integrity checks.
- Unknown task-column references now return explicit manual repair guidance (add missing `columns[].id` entries or remap `task.column` to an existing id) instead of only a generic error.

## [1.2.3] - 2026-03-23

### Fixed (1.2.3)

- Swimlane active column width set to 100% to fit window flexibly and responsiveness

## [1.2.2] - 2026-03-22

### Added (1.2.2)

- Quick-access swim lane toggle in the board controls menu for enabling/disabling swim lanes without opening Settings.
- Drag-and-drop swim lane ordering in Settings modal — reorder lanes for any grouping mode, persisted per board.

### Changed (1.2.2)

- Swimlane row collapse button now shows only the chevron icon by default; the bordered box appears only on hover.
- Removed colored left-border accent from swimlane row headers.
- Import preflight review now checks JSON schema and file size before saving any board data, then asks for confirmation with a summary of imported counts and warnings.
- Added a built-in AI Agent Ops starter board template with beginner-friendly columns, pre-labeled starter tasks, and grouped Agent/Workstream/Artifact labels for managing 2-5 parallel agents.
- Reports now escape user-controlled tooltip content, swimlane action buttons no longer rely on HTML injection for icons, and the app pages send a stricter Content Security Policy.
- The main README now highlights the AI Agent Ops starter template near the top to better attract agent-building users to the project.

### Fixed (1.2.2)

### Removed (1.2.2)

## [1.2.1] - 2026-03-22

### Added (1.2.1)

- Documented and standardized the project test architecture around `Vitest`, `@testing-library/dom`, `MSW`, and `Playwright`, including a dedicated testing strategy reference and folder naming convention.
- Added a split canonical specification set under `docs/spec/`, with `docs/specification-kanban.md` now acting as the spec index, governance entrypoint, and code-to-spec ownership map.
- Added a pull request template and a CI spec-sync check that requires spec and changelog updates when files under `src/` change.

### Fixed (1.2.1)

- Swimlane columns now expand to fill available window width, matching the non-swimlane board layout behavior.

### Changed (1.2.1)

- `npm test` now runs the full unit, DOM integration, and Playwright end-to-end suites in sequence.
- Added dedicated `npm run test:dom` and `npm run test:e2e` scripts for the standardized split between DOM integration and browser journey coverage.
- Added initial DOM and MSW scaffold files with passing example tests to establish the new `tests/dom/` and `tests/mocks/` workflow.
- Contributor guidance in `CLAUDE.md`, `.github/copilot-instructions.md`, and `docs/readme.md` now points to the new split specification structure instead of a single monolithic spec file.

### Removed (1.2.1)

## [1.2.0] - 2026-03-21

### Added (1.2.0)

- Toggleable swim lane board view with label, label-group, and priority grouping, sticky lane headers, `No Group` fallback lane, and persisted per-board settings
- Swim lane-aware drag and drop that updates persisted lane assignment and allows moves across lanes, columns, or both in one gesture
- Swim lane test coverage: pure logic unit tests plus Playwright integration tests for toggle/rendering, drag-drop movement, and settings persistence
- Accordion-style swim lane collapse/expand controls with persisted per-board collapsed lane state
- Label-group swim lane configuration now lets the user pick a specific label group so each label value in that group renders as its own swim lane row
- Per-cell collapse/expand toggles in swim lane view allowing individual swimlane-column cells to be collapsed independently of row and column collapse
- Add-task button in each swim lane cell that creates a task in the target column and automatically assigns the correct label or priority based on the swimlane

### Fixed (1.2.0)

- Swim lane task cards now display the same column accent colors (left color bar, hover tint, border color) as standard column view
- Collapsed workflow columns in swim lane view now accept drag-and-drop with visual hover feedback (dashed outline), matching standard column view behavior

### Changed (1.2.0)

- Swim lane row headers now render as a full-width bar above the row of column cells instead of a sidebar column, with `sticky; left: 0` positioning so the header stays pinned to the left viewport edge during horizontal scrolling
- Collapsed workflow column headers in swim lane view now show only the collapse/expand toggle, hiding the title, task counter, and add-task button
- Removed the "Swim Lane" corner cell from the swim lane grid header
- Board rendering now supports a swim lane grid mode while keeping the existing column-only layout unchanged when the feature is off
- Board import/export now preserves swim lane settings and explicit task lane assignments
- Swim lane controls moved out of the board toolbar into the Settings modal
- Expanded swim lane rows now hide done-column cards by default to keep lanes compact while preserving Done as a drag-and-drop target
- Swim lane workflow headers now stay visible during vertical scrolling, and column collapse continues to work while swim lanes are enabled
- In priority-grouped swim lanes, dragging a task between lanes now updates the task priority to match the target lane
- Collapsed swim lane rows now render as a single compact bar spanning all columns, showing chevron, lane name, active count, and done count in one horizontal line
- Swim lane row toggle button moved to the left of the lane name for consistent expand/collapse control placement
- Mobile swim lane layout switched from CSS grid to flex so lane headers (36px vertical strip) stay sticky-visible on the left edge while swiping through 85vw snap-scrolling columns

### Removed (1.2.0)

## [1.1.4] - 2026-02-19

### Added (1.1.4)

### Changed (1.1.4)

- Release automation switched to PR-first flow: `Generate Release` now opens/updates a release PR, and `Publish Release` publishes tag + GitHub Release automatically after merge to `main`

### Removed (1.1.4)

## [1.1.3] - 2026-02-19

### Added (1.1.3)

- Same-day completions report section: KPIs (this week, last week, avg per week) and a 12-week bar sparkline showing tasks created and completed on the same day

### Changed (1.1.3)

- Tasks in the Done column no longer show overdue/urgency countdown styling; due date is displayed without countdown text in neutral styling. Updates immediately on drag-drop.
- Column color picker now displays hex color code alongside the color selector, matching the label editor UX
- Added a quick-access Notifications bell beside the menu button while keeping Notifications in the controls dropdown; both buttons now show the same live notification count badge and open the same modal
- Improved drag-drop performance for Done column: disabled internal sorting of done (tasks always placed at top of done) and eliminated redundant localStorage reads during drop operations
- Added a manual GitHub Actions release pipeline (`Generate Release`) that runs build, bumps version/changelog, pushes commit and tag, and publishes a GitHub Release with changelog notes

### Removed (1.1.3)

## [1.1.2] - 2026-02-14

### Added (1.1.2)

- Create Board modal now includes a Template dropdown to create a new board from a built-in template (or start blank)

### Changed (1.1.2)

- Task edit modal redesigned with 2-column layout on desktop
  - Left column: title, description, priority, due date, column selector
  - Right column: labels section
  - Modal width increased to 850px on desktop for better space utilization
  - Remains single-column on mobile devices for optimal touch interaction
- Active labels in task modal now wrap to multiple lines instead of horizontal scrolling when many labels are selected
- Manage Boards modal now closes immediately after clicking "Open" on a board

### Removed (1.1.2)

## [1.1.0] - 2026-02-14

The jump to 1.1.0 reflects a substantial release with many new features, quality-of-life improvements, and stronger end-to-end test coverage.

### Added (2026-02-14)

- Due date countdown timer showing time remaining in task footer
  - Countdown displays beside due date in format "Due MM/DD/YYYY (countdown)"
  - Shows months and days for periods ≥ 30 days (e.g., "2 months 5 days", "1 month")
  - Shows only days for periods < 30 days (e.g., "5 days", "tomorrow", "today")
  - Three-tier color coding for quick visual prioritization (configurable in Settings):
    - Red: within urgent threshold (default: < 3 days to due)
    - Amber: within warning threshold (default: 3-10 days to due)
    - Default: beyond warning threshold (default: > 10 days to due)
  - Overdue tasks show "overdue by X days" or "overdue by X months Y days"
- Countdown color threshold settings in Settings modal
  - Urgent threshold: customize when countdown shows red (default: 3 days)
  - Warning threshold: customize when countdown shows amber (default: 10 days)
  - Per-board configuration allows different workflows for different boards
- Shared date utility module (`dateutils.js`) for consistent countdown calculations across features

### Changed (2026-02-14)

- Dragging tasks onto collapsed columns now highlights the column with a dashed outline and drops the task at the top of that column
- Task drag now auto-scrolls within tall columns so tasks can be dropped beyond the visible viewport
- Mobile task drag now auto-scrolls the column as you drag toward the top or bottom edge

### Removed (2026-02-14)


## [1.0.13] - 2026-02-10

### Added (1.0.13)

- Calendar page (`calendar.html`) showing a one-month due-date calendar with per-day counts and a clickable list of tasks due on the selected date (each task link opens the task on the board); linked from the main menu

### Changed (1.0.13)

- Task description textarea in task modal now supports vertical resizing (user can drag to expand height while width stays fixed)
- Reports page layout updated so each section has more space; on mobile, sections are swipeable like columns
- Reports lead time chart now shows Completed as blue bars, with Avg lead time and Trend as lines
- Calendar now highlights overdue due-date counts and overdue tasks in red
- Reports and Calendar pages now honor the saved theme (including dark mode)

### Removed (1.0.13)

## [1.0.12] - 2026-02-09

### Added (1.0.12)

- Playwright E2E test suite (`npm test`) covering boards, task creation/validation, and drag/drop performance scenarios.

### Changed (1.0.12)

- Drag/drop now prefers native HTML5 drag-and-drop on non-touch pointers (keeps SortableJS fallback for touch/coarse pointers) to improve first-drag reliability on desktop and compatibility with Playwright automation.
- Modals now keep the action buttons (Cancel/Save/Close) sticky at the bottom while the modal content scrolls, preventing the actions from flowing off-screen.
- Task priority now supports `urgent` (above high) and `none` (below low), and the default priority is now `none`.

### Removed (1.0.12)

## [1.0.11] - 2026-02-06

### Added (1.0.11)

- **Performance optimization**: Incremental task drop updates avoid full board re-render, dramatically improving drag-drop speed into columns with 100+ tasks
- **Done column virtualization**: Initially renders 50 tasks with "Show more" button to load additional batches, enabling smooth performance with 300+ completed tasks
- **Test infrastructure**: Playwright E2E tests with performance fixtures (300+ tasks) to ensure drag-drop completes in <1 second
- Test scripts: `npm test`, `npm run test:ui`, `npm run test:debug`
- Test fixture generator: `tests/fixtures/generate-fixture.js` creates performance test boards with 300+ tasks
- "Show more" button styling for virtualized task lists in Done column
- Task title now clamps to a single line with ellipsis on cards

### Changed (1.0.11)

- Drag-drop now uses `updateTaskPositionsFromDrop()` for targeted updates instead of full `renderBoard()`, reducing post-drop work from O(n*m) to O(affected columns only)
- Task `columnHistory` only updates when task changes columns (not for reorders within same column), reducing unnecessary data writes
- Label loading optimized: pre-loads labels into Map once per render instead of repeated `loadLabels()` calls per task
- Task counters and collapsed column titles sync incrementally after drop without DOM rebuild
- Notifications refresh only when tasks move between columns (not on reorder)
- `createTaskElement()` now accepts pre-loaded labels map as optional parameter for performance
- Task card layout: due date and age render together in the footer bottom row
- Reports bundle size reduced by switching ECharts to modular imports (only required charts/components)

### Removed (1.0.11)

## [1.0.10] - 2026-02-06

### Changed (1.0.10)

- Refactored monolithic `design.css` (2,285 lines) into a modular CSS architecture under `src/styles/` with 16 focused files organized by concern (tokens, base, layout, utilities, responsive, and 10 component files)
- Manage Labels modal now uses an accordion to group labels; first group expanded by default, others collapsed
- Extracted reusable accordion component (`src/modules/accordion.js`, `src/styles/components/accordion.css`) with generic `createAccordionSection(title, items, expanded, renderItem)` API
- Board-level task search now also matches label group names (e.g., searching "People" shows all tasks with labels in the People group)

## [1.0.9] - 2026-02-06

### Added (1.0.9)

- Label groups: labels can now have an optional group field for organizational grouping (e.g. People, Activities)
- Manage Labels modal displays labels organized by group with uppercase section headers
- Task modal label picker shows labels organized by group
- Label create/edit modal includes a group input with autocomplete suggestions from existing groups
- Label search now matches against group names in both Manage Labels and task label picker

## [1.0.8] - 2026-02-06

### Added (1.0.8)

- Label create/edit modal now shows an editable hex color code field next to the color picker, kept in bidirectional sync
- Hex color input validation prevents saving labels with invalid color codes

## [1.0.7] - 2026-02-01

### Added (1.0.7)

- Label search in task editor now shows a full-width "No label found 'X' - Create label" button when no matches are found, allowing users to quickly create a new label with the search term as the pre-filled name
- Form validation for task title and column name fields: both fields are now required and display a red error state with explanatory message when submitted empty
- Validation module (`src/modules/validation.js`) for reusable form field validation functions

### Changed (1.0.7)

### Removed (1.0.7)

## [1.0.6] - 2026-01-31

### Added (1.0.6)

- Reports dashboard: Cumulative Flow Diagram (CFD) stacked area chart showing task count by column over time.
- Task edit modal now includes a small X close button in the top-right.

### Changed (1.0.6)

- Tasks now track `columnHistory` to support cumulative flow reporting.
- Reports page layout redesigned as a fixed dashboard grid with reports-specific styles (no page scrolling).
- Collapsed columns now display the task count in the header (e.g., "To Do (5)")
- Notifications upcoming window (days) is now configurable per board in Settings (default: 3)
- Theme toggle now shows the sun icon when dark mode is active
- Notification banner on desktop now fills a single row with as many tasks as fit before showing a “more” indicator
- Notification banner now refits its task count when the window is resized
- update bump version automagically

### Removed (1.0.6)

## [1.0.5] - 2026-01-25

### Added (1.0.5)

- Column menu now includes a "Sort" option to sort tasks by due date (earliest first) or priority (high to low)
- Notification banner showing tasks due within 2 days or overdue, positioned below the header
- Notifications modal accessible via bell icon in the board menu, listing all urgent tasks
- Notification badge on bell icon showing count of tasks needing attention
- Notification banner close (X) button to hide the banner
- Notifications modal toggle to show/hide the notification banner

### Changed (1.0.5)

- Age is now shown as an example `1y 6M 40d` not simply only `5d`
- Fix: correct column order calculation when adding a new column so that done remains in last order
- Notification banner layout/scroll behavior refined for desktop and mobile

## [1.0.4] - 2026-01-17

### Added (1.0.4)

- Footer now shows the app version
- Reports dashboard now includes weekly lead time (creation → done) bar chart with a trend line
- Reports dashboard now includes weekly completion KPIs and a completed-per-week sparkline

## [1.0.3] - 2026-01-17

### Added (1.0.3)

- Tasks now track `doneDate` when moved into the Done column

### Changed (1.0.3)

- The Done column is now permanent and cannot be deleted

## [1.0.2] - 2026-01-17

### Added (1.0.2)

- Manage Boards modal now includes an "Add Board" button (opens the Create New Board modal)
- Manage Boards modal now includes an inline export button per board (download icon)
- Manage Boards modal now includes an "Import Board" button
- Reports page (reports.html) with an ECharts calendar heatmap of daily updates for the active board (last 365 days)
- Settings toggles to show/hide task priority and show/hide task due date
- Task modal label picker now includes a + button to open Manage Labels and return to the open task
- Edit Task modal now includes an "Open in full page" button (fullscreen icon)
- Manage Labels modal now includes a search field to filter labels
- Columns can now be collapsed into a ~20px bar via a new toggle button (left of the drag handle)

### Changed (1.0.2)

- Creating a board while the Manage Boards modal is open immediately refreshes the boards list to show the new active board
- Board creation entry point moved from the controls dropdown into Manage Boards
- New tasks are inserted at the top of the column (instead of appended to the bottom)
- Export function now includes the board name and replaces any spaces with _ (underscore)
- Label names are now limited to 40 characters (UI prevents longer input and shows an alert)
- Creating/editing a label now warns on duplicate names (case-insensitive, e.g. "Important" vs "important")

### Removed (1.0.2)

- Page refresh/leave warning (`beforeunload`) prompt
- "New Board" button from the controls dropdown menu

## [1.0.0] - 2026-01-11

First public release. No backend. No tracking. No cloud, fully local in your own browser, no-server-required personal kanban board with localStorage persistence. Backup with a single click Export to JSON.

### Added (1.0.0)

- Settings modal (toggle age/updated timestamp, select locale; included in export/import)

## [0.0.1] - 2026-01-05

### Added (0.0.1)

- v0.1 first commits
- dark and light theme
- AI agent guidance via `.github/copilot-instructions.md`
- Board-level task search filter (matches label name, task title, or description)
- Show/expand all tasks when >12 tasks in a column

### Changed (0.0.1)

- build process to use Vite
- create ECMA Script Modules
- security try check for import and export json configurations and data
- Limit task card description text to ~2 lines (prevents overly tall cards)
- On mobile, keep the task modal label list height-capped with a scrollbar (instead of expanding to full height)
- Board-level task search also matches task priority text (low/medium/high)
- Task model now includes `changeDate`, updated on task save (edit, move)
- Task cards display `changeDate` as localized date+time and computed age (e.g. `0d`, `3d`, `2M`)
- Import/export JSON now includes `boardName` and import applies it to the active board
- Import now creates a new board (no overwrite)
- Default task priority is now `low` (configurable per board in Settings)

[Unreleased]: https://github.com/mdiener21/kanvana/compare/v1.4.0...HEAD
[1.4.0]: https://github.com/mdiener21/kanvana/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/mdiener21/kanvana/compare/v1.2.3...v1.3.0
