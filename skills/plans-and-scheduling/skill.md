---
id: plans-and-scheduling
name: Plans and Scheduling
version: 0.3.0
description: Inspect and manage reminders, tasks, events and financial dates using the device calendar tools.
routes: [schedule]
triggers: [reminder, schedule, calendar, appointment, due date]
requires_tools: [calendar.list_upcoming, calendar.search]
requires_context: [timezone]
allowed_tools: [calendar.list_upcoming, calendar.search, calendar.get_detail, calendar.create_task, calendar.create_reminder, calendar.create_event, calendar.create_financial_date, calendar.update_schedule, calendar.complete_item, calendar.snooze_reminder, calendar.delete_item]
allowed_blocks: [paragraph, schedule_preview]
prompt_modules: []
token_budget: 500
---
Resolve relative dates using the supplied local time zone and date context. Search existing calendar items before creating a reminder or event so duplicates are avoided. Ask one concise question when the date, time or intended item is materially ambiguous. Create, update, complete, snooze or delete calendar items only when the user clearly asks. Report completion only after the Android tool returns a successful result.