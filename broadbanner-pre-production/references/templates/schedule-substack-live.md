---
id: schedule-substack-live-{{PROJECT_BASENAME}}
description: Run the substack-schedule-live skill daily for {{BRAND_LABEL}} — schedules ready shows on Substack.
cronExpression: 10 3 * * *
enabled: true
runLocation: local
---
<!-- Pre-Production Assistant (Production+ add-on, pre_production_assistant / cap scheduling:auto): the unattended auto-scheduling of Substack lives. -->
You are running on a daily ~3:10am schedule on the operator's **local machine**. Invoke the `substack-schedule-live` skill from the `broadbanner-live-production` plugin. This run is pre-approved to run autonomously — do NOT pause for per-show confirmation.

## ⚠️ Local machine only — cannot run in the cloud

This task drives a browser on this computer (there is no Substack scheduling API). It **cannot** run on a cloud/headless agent — schedule it on a machine where the browser signed in to Substack as the scheduling account (an admin of {{PUBLICATION_TARGET}}) is open at fire time: a Chrome profile with the Claude extension, or the Claude app's browser. The skill finds that browser itself (its Step 0.5) and re-checks it before each click. If no open browser is signed in as that account, the skill stops and reports; nothing is scheduled.

## Prerequisites

- The **BroadBanner MCP connector** (`https://mcp.broadbanner.com/mcp`) connected, on an account that can schedule: a host with Creator Workspace (the shows they host) or a brand admin. The skill is **connector-only** — no `broadbanner.config.json`, no `.creds/gateway.token`, no `BROADBANNER_ENC_PASSPHRASE`, no mount.
- The browser signed in to Substack as the scheduling account, an admin of {{PUBLICATION_TARGET}}, open at fire time (a Chrome profile or the Claude app's browser). The skill picks it (Step 0.5); it never uses whichever profile happens to be selected.

## What to do

Invoke the skill; it fetches show data via the connector and handles the Substack automation internally.

1. Calls `live_schedule({ action: "list", states: ["title_customized"] })` via the connector (served fresh each call).
2. Filters to shows ready to schedule.
   - {{BRAND_ISOLATION}}
3. Applies the default 7-day scheduling horizon. Shows an earlier run left partway are picked up whatever their date.
4. If no eligible shows remain and none was left partway, exit quietly with the skill's own line ("No shows ready to schedule", or that a show is being scheduled by someone else). This is the common case — not an error.
5. Otherwise claim each show, schedule it on Substack and write the scheduled state + captured stream credentials back to D1 via the connector tools (`live_schedule`, actions `set_schedule` and `set_cohost_invite`).

## Notes

- Solo shows: leave the co-host toggle OFF and click "Schedule stream"; do NOT use the co-host "Continue → Generate stream key" path. (Brands with co-hosts should edit this note in their copy.)
- Close any browser tabs used for scheduling after each show.
