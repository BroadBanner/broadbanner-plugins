# BroadBanner Pre-Production Plugin

**Who can use it:** anyone with the Pre-Production Assistant add-on (`pre_production_assistant`) who can
schedule. **Hosts** with Creator Workspace get the Substack run, for the shows they're an accepted host of;
**brand admins** and super admins can add the Restream run. Auto-schedules your live shows on a
recurring basis: the **unattended automation** of the manual schedule-live skills.

## What it is

"Scheduling" comes in two kinds:

- **Manual** live scheduling (`substack-schedule-live`, `restream-schedule-live`) is
  something you run, and it schedules your ready shows.
  Those skills live in `broadbanner-live-production` and are unchanged.
- **Automated** live scheduling is *this* plugin: recurring scheduled tasks that run
  those skills on a daily cron so shows get scheduled without you doing anything.

## Skills

| Skill | Description |
|---|---|
| `auto-schedule-lives` | Gated front door for the add-on. Checks that the account can schedule (`live_schedule`) and has the add-on (`whoami` status, `available.autoScheduling`), then delegates to the `broadbanner-scheduled-tasks` engine (`/bb-scheduled-manager install`) to scaffold + register the auto-scheduling tasks from this plugin's templates. |

## How it works

This plugin ships the two auto-scheduling task templates in `references/templates/`
(`schedule-substack-live.md`, `schedule-restream-live.md`). It does **not** reimplement
the scheduler — it installs them through the shared **`broadbanner-scheduled-tasks`**
engine by passing `--templates-dir <this plugin's templates>` to its collector, reusing
all spec-resolution, cadence, `--refresh`, and prompt-regression-guard logic.

**A plain install adds the Substack task only.** `schedule-restream-live.md` is `optIn: true` (0.6.0): install it with
`--only schedule-substack-live,schedule-restream-live`. Restream tasks already installed stay.

**Restream lanes (opt-in).** `schedule-restream-chrome.md` and `schedule-restream-builtin.md`
(`optIn: true`, desk `restream`) run `restream-schedule-live` once per browser on its own
schedule: Chrome accounts at 4:00 (for BroadBanner, SOTSP's Sots + Time For Life workspaces),
built-in browser accounts at 4:15 (Banner and Backbone Media). A plain install skips them;
`--only "restream lanes"` installs both and retires the all-accounts `schedule-restream-live`
task. A lane with nothing to schedule exits before opening a browser. To go back to one task, delete the lane specs and
tasks and install `--only schedule-restream-live`.

## Requirements

- The **Pre-Production Assistant** add-on (`pre_production_assistant`), and Creator Workspace or a **brand
  admin** role. The skill checks both and stops if one is missing. The Restream
  task is installed only for an account whose connector has the Restream scheduling actions.
- The **`broadbanner-scheduled-tasks`** plugin installed (the engine this delegates to).
- **Desktop Cowork on a local machine**, Cowork Home set to "run on your computer" (not
  the beta cloud mode) — these are browser-automation tasks that drive a browser on this
  computer (Chrome, or the Claude built-in browser for Banner and Backbone Media's Restream
  account) and cannot run in the cloud.
- The **BroadBanner MCP connector** connected, on a session authorized to schedule.
- Substack signed in in Chrome, on an account that is an admin of the publication; each Restream account signed in in its browser.

## Related

- `broadbanner-scheduled-tasks` — the generic install/update/uninstall engine.
- `broadbanner-live-production` — the manual schedule-live skills this automates.
