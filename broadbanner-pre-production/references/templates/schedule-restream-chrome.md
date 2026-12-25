---
id: schedule-restream-chrome-{{PROJECT_BASENAME}}
description: Run restream-schedule-live daily for the Restream accounts in the Chrome (Claude in Chrome) only — pairs Substack channels and schedules draft Restream events.
cronExpression: 0 4 * * *
enabled: true
runLocation: local
optIn: true
desk: restream
replaces: schedule-restream-live
---
<!-- Pre-Production Assistant (Production+ add-on, pre_production_assistant / cap scheduling:auto). Opt-in lane task: installed only when the user asks for the Restream lanes; it replaces the all-accounts schedule-restream-live task. -->
You are running on a daily ~4:00am schedule on the operator's **local machine**, after the substack-live task has scheduled shows on Substack. Invoke the `restream-schedule-live` skill from the `broadbanner-live-production` plugin with **scope `browser: chrome`**. This run is pre-approved to run autonomously — do NOT pause for per-show confirmation.

## Your lane: the Chrome (Claude in Chrome)

Handle only the shows whose Restream account routes to the Chrome (Claude in Chrome) (for BroadBanner today: the Sick of This Shit Publications account, i.e. its Sots and Time For Life workspaces, which also hold the `babm-pv` series). Leave every other show for its own lane: don't schedule, repair or report it as a failure. Route by the account in `restream_events` (action `workspaces`), never by the series prefix.

**Nothing in this lane → exit before opening any browser** ("No shows need Restream scheduling in the Chrome (Claude in Chrome)."). That is the common case, not an error.

## ⚠️ Local machine only — cannot run in the cloud

This task drives Restream Studio in the Chrome (Claude in Chrome) on this computer. The skill checks who is signed in (Restream user and the account's workspaces in the sidebar) before any change and stops, scheduling nothing, on the wrong account or a login page. It never switches to the other browser. If the Chrome (Claude in Chrome) isn't available, it reports that and stops. The computer must be awake and the Claude desktop app open at fire time.

## Prerequisites

- The **BroadBanner MCP connector** connected, on a session authorized to schedule these shows (a host of the series with the Creator Workspace, or a brand/super admin). Connector-only.
- The lane's Restream account(s) signed in in the Chrome (Claude in Chrome).
- The matching Substack channel already exists in Restream (the Restream-Worker channel sync makes it).

## What to do

1. Calls `live_schedule({ action: "list", states: ["substack_scheduled", "restream_paired", "restream_scheduled"] })` and `restream_events` (action `workspaces`), and keeps this lane's shows.
2. Filters shows already scheduled on Substack with a stream key.
   - {{BRAND_ISOLATION}}
3. Applies the default 7-day horizon. Whether a show needs scheduling is decided by the event's badge in Restream Studio, not by D1.
4. Schedules each Draft (find by title, set date/time, pair the Substack channel, Schedule) and records it with `restream_events` (action `upsert`); repairs already-Scheduled events whose show changed (`references/repair-scheduled-events.md`).
5. A show whose Substack channel doesn't exist yet is not scheduled; the skill re-checks at the end and creates a one-shot retry task ~15 minutes out with the same lane scope (up to 3 retries).

## Notes

- Only schedule Draft events. Never touch Live events.
- Process shows one at a time, completing each fully before the next.
