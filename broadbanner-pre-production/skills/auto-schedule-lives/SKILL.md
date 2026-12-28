---
name: auto-schedule-lives
description: "Set up UNATTENDED auto-scheduling of your live shows on Substack and Restream — the Pre-Production Assistant add-on. Use when the user says 'auto-schedule my lives', 'automate the live scheduling', 'set up pre-production auto-scheduling', or 'schedule my shows automatically every day'. Installs recurring scheduled tasks that run the schedule-live skills on a cron (no manual run each time), via the broadbanner-scheduled-tasks engine. Needs the add-on. Hosts get the Substack run for the shows they host; brand admins can add Restream."
metadata:
  requiresTool: pre_production_assistant
---

# Auto-Schedule Lives (Pre-Production Assistant)

Set up the **unattended automation** of live scheduling: recurring scheduled tasks
that run `substack-schedule-live` and `restream-schedule-live` on a daily cron so your
upcoming shows get scheduled on Substack and Restream **without you running anything by
hand**. It needs the **Pre-Production Assistant** add-on (entitlement
`pre_production_assistant`). Hosts get the **Substack** run, for the shows they're an accepted host of.
The **Restream** run is for brand admins and super admins today.

This skill is a thin gated front door: it confirms the entitlement, then hands off to
the **`broadbanner-scheduled-tasks`** engine (its `bb-scheduled-manager` skill) to scaffold and
register the auto-scheduling tasks. The manual scheduling skills themselves
(`substack-schedule-live` / `restream-schedule-live`, in `broadbanner-live-production`) are unchanged — this add-on just runs them on a schedule.

## Step 0 — Entitlement preflight (advisory)

Two checks, both before any other work.

**1. Can this account schedule at all?** Hosts with Creator Workspace, brand admins and super admins can.
Look at the connector's own tools (no call needed): `live_schedule` must list the actions `list`,
`set_schedule` and `set_cohost_invite`. If the tool or an action is missing, stop with:

> ⚠️ Live scheduling needs Creator Workspace, or a brand admin role. If you have it, reconnect the
> BroadBanner connector and try again. Nothing was installed.

**2. Does it have the add-on?** Call `whoami` (action `status`; `context` doesn't return this)
and read `available.autoScheduling`. Go on only when it is exactly `true` (super admins get `true`
too). If it's `false` or missing, stop with:

> This account doesn't have the Pre-Production Assistant add-on, so I haven't installed anything.
> You can still schedule your lives yourself: ask me to "schedule the lives".

Missing can also mean an older connector session: reconnecting it once is worth a try.

**Which tasks to install.** The Substack task needs only the checks above. Install the Restream
task (or its lanes) only when `restream_events` also lists `workspaces`, `list` and `upsert`.
Otherwise install the Substack task alone and say the Restream one was left out because
Restream scheduling is for brand admins today.

## ⚠️ Local machine only — cannot run in the cloud

The scheduled tasks this installs drive a **browser on this computer** (Substack/Restream
have no API): Chrome for most accounts, the Claude built-in browser for Banner and
Backbone Media's Restream account. They **cannot run on a cloud/headless agent**. Two
requirements: (1) install and run from **desktop Cowork on the machine** where those
browsers stay signed in; (2) set **Cowork Home to run on your computer** (not the beta "run in
cloud" mode) so the tasks file as **"Runs on this computer."** See the
`broadbanner-scheduled-tasks` `bb-scheduled-manager` skill for the full run-location detail.

## Prerequisites

- The **BroadBanner MCP connector** connected (`https://mcp.broadbanner.com/mcp`), on a
  session that can schedule (Step 0). Connector-only — no config, no gateway token.
- The **`broadbanner-scheduled-tasks`** plugin installed (this skill delegates to its
  `bb-scheduled-manager` skill). If it isn't installed, tell the user to add it from the marketplace.
- Substack signed in in Chrome, on an account that is an admin of each show's publication (Substack's own
  rule; shows on other publications are skipped). For Restream, each account signed in in its browser
  (Banner and Backbone Media in the Claude built-in browser, other accounts in Chrome).
  The Restream skill checks the signed-in account before it changes anything.

## Step 1 — Install the auto-scheduling tasks (delegate to the engine)

This plugin ships the two auto-scheduling task templates in its own
`references/templates/` directory (`schedule-substack-live.md`,
`schedule-restream-live.md`). Install them through the shared engine so all the
spec-resolution, cadence, `--refresh`, and prompt-regression-guard logic is reused —
do **not** reimplement it here.

1. Resolve this plugin's templates directory: it is `references/templates/` at this
   plugin's root — i.e. `../../references/templates` relative to this skill's directory.
   Capture its absolute path as `PP_TEMPLATES`.
2. Invoke the **`bb-scheduled-manager`** skill (plugin `broadbanner-scheduled-tasks`) with the
   **`install`** action, telling it to scaffold from `PP_TEMPLATES`: it runs its
   collector as
   `node <bb-scheduled-manager>/scripts/collect-tasks.mjs --project <PROJECT> --templates-dir "$PP_TEMPLATES" --substack-username <handle> --scaffold` (plus `--brand-slug <slug>` only for
   a single-brand workspace's brand-isolation filter), then proceeds through its normal
   diff → create/update → verify-run-location → report flow.
   - A plain `--scaffold` installs the **Substack** task only. **With the Restream actions (Step 0)**
     add `--only schedule-substack-live,schedule-restream-live` to install both. A Restream task that is
     already installed stays, with or without that flag.
   - Pass a cadence if the user asked (`--cadence high|medium|low`, default medium).
   - The `bb-scheduled-manager` regression guard still applies (it won't overwrite a live task's
     prompt without explicit confirmation).

If you prefer, you can just tell the user to run `/bb-scheduled-manager install` themselves after
scaffolding these templates — but the point of this skill is to gate on the add-on and
drive that install for them.

### Restream lanes (one task per browser, opt-in)

One `schedule-restream-live` task covers every Restream account, one browser
after the other. When the user wants each browser on its own schedule ("schedule SOTSP
and BABM Restream separately", "install the Restream lanes"), install the two lane tasks
instead: re-run the collector with `--only "restream lanes"`. That scaffolds
`schedule-restream-chrome` (Chrome accounts, 4:00) and `schedule-restream-builtin` (built-in
browser accounts, 4:15) and retires the all-accounts task (it is in `migrations[]`: delete
that live task as the engine's migration step says, so nothing schedules twice). Each lane
runs `restream-schedule-live` scoped to its browser and exits without opening a browser when
none of its shows need scheduling. A later plain install keeps the lanes. To go back, delete
the lane specs and tasks and re-run with `--only schedule-restream-live` (a plain install adds no
Restream task).

## Step 2 — Confirm + report

After the engine finishes, confirm each task you installed is registered and shows **"Runs on
this computer."**: `schedule-substack-live-*`, and, only if you installed it, `schedule-restream-live-*`
(or the lanes). Report each task id, its cron, and run location. Remind the user to click **Run now**
once on each to capture browser/connector approvals.

To later change cadence, re-run this skill (or `/bb-scheduled-manager update`); to remove, use
`/bb-scheduled-manager uninstall`.

## See also

- `broadbanner-scheduled-tasks` → `bb-scheduled-manager` skill — the engine that installs/updates/
  uninstalls scheduled tasks (the mechanics, run-location, regression guard).
- `broadbanner-live-production` → `substack-schedule-live` / `restream-schedule-live` —
  the manual scheduling skills these tasks automate.
