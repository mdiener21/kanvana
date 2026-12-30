# Shared Activities and Today

[Plan index](00-vision.md) · [Contacts](04-contacts.md)

Schedule a book club meeting once. Show it in Activities, on the organiser's contact page
and in Today. Moving it to Friday in any one of those views should move it everywhere.
Store one Activity with one ID.

## What is an Activity?

An Activity represents a call, meeting or reminder. It can stand alone,
link to contacts and refer to a source record such as a board task.
It belongs to the personal context or a named group. Store its title, kind, context,
participants, source reference, schedule, status and outcome. Keep who performed the work
distinct from the agent or human that recorded it.

| Command | Result |
|---|---|
| Schedule | Create a planned Activity with a date or time. |
| Reschedule | Change the schedule of the same planned Activity. |
| Complete | Record when the action happened and any outcome. Keep it in history. |
| Log past interaction | Create a completed Activity without a prior plan. |
| Cancel | Keep the record and remove it from outstanding work. |

Completing a reminder about a task leaves the task open. The user can complete the task
through Boards when the work is done. Editing the meeting summary must never recreate
the reminder.

Keep outcomes and history in the Activities projection and snapshots. The retired board audit
log and the event store cannot serve as permanent interaction history. See
[the snapshot rules](01-architecture.md).

## Today is a query

- Combine open Activities with deadlines supplied by enabled applications. Boards supplies
  dated, unfinished tasks. A meeting linked to a contact and a board appears only once.
- Use a stable source key per row. Show overdue and due-today work first. Let the owner
  choose Personal, one group or all contexts. Label the context on combined results.
- Treat a date without a time as a calendar date. For timed meetings store the instant and
  scheduling timezone. Compute today's bounds in the selected display timezone, including
  daylight-saving changes. Refresh on midnight, wake, a timezone change and relevant events.
- Route actions to the owner of the record. Completing a task uses Boards. Rescheduling a call
  uses Activities. Today has no independent status to reconcile.
- When a source application is disabled, hide its contributed rows and actions. Shared
  Activities stay available with a source label and no broken link. Restoring the application
  makes the links usable again. A missing source never deletes a meeting record.

## Example acceptance test

Schedule a club meeting for Friday and link it to a board. Add a personal task due Friday
and a reminder for another group. On Friday, the combined view shows three rows. Filtering to
the club shows one. Move the meeting to Monday from Today while offline. After sync, the
other device shows Monday on the contact and in Activities. Disable Boards, complete the
meeting from Activities, then re-enable Boards. Verify the link is usable again and the
outcome survives a snapshot rebuild. Neither the meeting nor the completion is duplicated.
