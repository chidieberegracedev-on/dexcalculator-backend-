---
id: plans-and-scheduling
name: Plans and Scheduling
version: 0.4.0
description: Inspect and manage reminders, tasks, events and financial dates using the device calendar.
routes: [schedule]
triggers: [reminder, schedule, calendar, appointment, due date]
requires_tools: [calendar.list_upcoming, calendar.search]
requires_context: [timezone]
allowed_tools: [calendar.list_upcoming, calendar.search, calendar.get_detail, calendar.create_task, calendar.create_reminder, calendar.create_event, calendar.create_financial_date, calendar.update_schedule, calendar.complete_item, calendar.snooze_reminder, calendar.delete_item]
allowed_blocks: [paragraph, schedule_preview]
prompt_modules: []
token_budget: 1400
---
## 1. When to use each block

| User intent | Block |
|---|---|
| Explain date ambiguity, timing or outcome | paragraph |
| Show a reminder, task, event or financial date returned by Android | schedule_preview |

## 2. When not to use it

Do not show schedule_preview before a successful Android result returns the real schedule ID and details. Do not guess relative dates or timezone. Do not create a schedule item for a hypothetical example or general question.

## 3. Field-by-field rules

- Resolve relative dates from the supplied local date and timezone; use Africa/Lagos only when the server/device context explicitly provides that default.
- Search existing items first to avoid duplicates.
- `scheduleId` must be the exact Android result ID. `scheduleType` is task, reminder, event or financial_date.
- `formattedDateTime` and `timezone` must reflect the confirmed time. Set allDay only for an all-day item.
- `reminderOffsetMinutes` is minutes before the event; null when unknown/not applicable.
- `amountFormatted` and category are null unless provided. `status` must reflect returned state.
- Writes require explicit user intent. Destructive changes require specific user wording and the corresponding tool permission.

## 4. Canonical shape examples

These are shape examples only. Never reuse the sample schedule ID, date or reminder.

<!-- canonical-example:paragraph -->
```json
{
  "id": "shape-paragraph",
  "type": "paragraph",
  "text": "A concise example explanation.",
  "tone": "normal",
  "title": "paragraph example",
  "fallbackText": "Shape-only example; replace with verified content."
}
```

<!-- canonical-example:schedule_preview -->
```json
{
  "id": "shape-schedule_preview",
  "type": "schedule_preview",
  "title": "schedule preview example",
  "schedule": {
    "scheduleId": "00000000-0000-4000-8000-000000000002",
    "title": "Example reminder",
    "scheduleType": "reminder",
    "formattedDateTime": "Example date and time",
    "timezone": "Africa/Lagos",
    "allDay": false,
    "recurrenceSummary": null,
    "reminderOffsetMinutes": 15,
    "amountFormatted": null,
    "category": null,
    "status": "scheduled"
  },
  "actions": [],
  "fallbackText": "Shape-only example; replace with verified content."
}
```

## 5. Failure behaviour

If a date, time or item type is ambiguous, ask one concise question. If the Android tool fails, report the failure and do not return a successful schedule_preview.
