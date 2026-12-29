---
name: bb-scheduled-manager
description: "Install, update, pause/resume or uninstall Cowork scheduled tasks for a BroadBanner project: install (register/sync specs), update (re-sync or --refresh), pause/resume (on/off only), or uninstall. Use for 'install/update/remove the scheduled tasks', 'set up scheduling', or 'install the nightly runs for the writing desk / checking desk', or for a named person, which installs only that desk's or person's runs and replaces their old-named tasks. Registers each via the Cowork scheduler, filed under the project it's run from."
---

# Manage Scheduled Tasks

Register a BroadBanner project's declarative scheduled-task specs into the Cowork
scheduler. Each spec under `<PROJECT_ROOT>/.broadbanner/scheduled-tasks/*.md`
becomes one scheduled task created via `create_scheduled_task`.

This skill exists because `banner-admin install-schedules` only *writes* SKILL.md
files — the current Cowork scheduler does not auto-discover dropped files. Only a
call to `create_scheduled_task` actually registers a task. This skill makes that
call for every spec.

## Run location — this computer (read first)

The BroadBanner scheduled skills drive a **browser**, because Substack and Restream
Studio have no posting/scheduling API. **Cowork cloud sessions don't currently provide a
browser.** A cloud run of any of these tasks stops at the first browser step with "no
browser available" and posts or schedules nothing. This happened on 2026-10-01: the
cloud-only rollout made the Substack auto-scheduler miss a same-day live. So **every
browser template is `runLocation: local`** and must be created as **"Runs on this
computer"**, driving your Chrome through Claude in Chrome.

| `runLocation` | Meaning | Shipped templates |
| --- | --- | --- |
| `local` | Must run **on this computer** (Claude in Chrome). | `release-substack-text`, `release-substack-clips`, `schedule-substack-live`, `schedule-restream-live` (all of them) |
| `any` (default) | May run on this computer **or** in the cloud. Only for a spec with **no** browser step. | the desks' nightly runs (`writing-desk-*`, `checking-desk-*`) |

At fire time, an open browser must be signed in to the creator's Substack (any Chrome
profile with the Claude extension, or the Claude app's browser: the Substack skills find
the one signed in as the account), Restream in its account's browser for
`schedule-restream-live`, and the computer must be awake. A run
that finds no browser, a login wall, or the wrong account stops cleanly and reports
(nothing posted).

**Run location is the Cowork _Home run-mode_ setting, not a per-task argument.** Tasks
you create while Home is in **"run in cloud"** mode file as cloud tasks; with it off they
file as "Runs on this computer". Turn the cloud mode **off** before Step 4 for any
`local` spec. (If a future build exposes a run-location argument on
`create_scheduled_task`, set it from `runLocation` instead.)

> **Timing: create local tasks before 2026-10-06.** Cowork is retiring tasks that run on
> your computer: no new ones can be created from 2026-10-06. Tasks created before then
> keep running. Install (or migrate) local tasks before that date. A durable cloud option
> that has a browser is being investigated separately.

### Session cleanup for local tasks (required)

Every task that runs on this computer leaves a Cowork session behind (~350 KB of
metadata each), and the desktop app loads all of them at launch. In Sept 2026, ~21k
sessions from the release pollers ran the app out of memory, so it crashed on open. Before
installing local tasks, have the user run this **once in Terminal on the Mac** (not in
Cowork; its sandbox can't reach `~/Library`):

```bash
curl -fsSL https://raw.githubusercontent.com/BroadBanner/broadbanner-plugins/main/broadbanner-scheduled-tasks/skills/bb-scheduled-manager/scripts/install-session-prune.sh | bash
```

It installs a launchd agent that deletes **finished scheduled-task sessions older than 3
days** at login and every 6 hours. Manual chats are never touched. Options:
`| bash -s -- --dry-run` previews, `--days 7` keeps a week, `--uninstall` removes it. Pair
it with the `medium` or `low` cadence: `high` posts text every 2 minutes (~720
sessions/day).

### Migrating tasks that run in the cloud

If `list_scheduled_tasks` (or the sidebar) shows any of this project's browser tasks as
**"Runs in cloud"** (installed by the short-lived cloud-only build, scheduled-tasks
0.5.0 / pre-production 0.3.0), move them back. A created task keeps its location, so it
must be recreated:

1. With Home's cloud mode **off**, run this skill's **uninstall** flow for those tasks
   (keep their spec files: answer "keep" in U4).
2. Run **install with `--refresh`** (Step 2) so the specs are re-scaffolded from the
   current templates. This matters: specs from the cloud-only templates tell the run to
   drive "the cloud environment's own browser". (For the schedule-live pair, refresh via
   the pre-production `auto-schedule-lives` skill, which passes its own
   `--templates-dir`.) Warn the user that `--refresh` replaces local edits to the shipped
   specs.
3. Confirm Chrome (Claude in Chrome) is logged into Substack (and Restream Studio), then
   **Run now** once on each task and confirm it completed.

## ⚠️ Project filing — read first

A scheduled task is filed under the Cowork **project of the session that runs
this skill**. There is no project parameter on the create tool.

**Run this skill from the project the tasks belong to.** If the active project is
not the one whose tasks you are installing, stop and tell the user to switch to
that project's Cowork chat first. Confirm the match in Step 2 before creating
anything — installing into the wrong project is the exact bug this plugin fixes.

## Desk runs — install only what the user named

The desks' nightly runs are named by the desk that owns them, and each
spec carries `desk:` and `personas:` so a scoped request installs only those runs:

| Task id | Desk | Runs it | When | Ships in (templates dir) | Replaces |
| --- | --- | --- | --- | --- | --- |
| `writing-desk-news-run` | writing | `ki, bucky` | 4:00 daily | `broad-news` | `news-prompts-nightly-*` |
| `checking-desk-mo-bruce-check` | checking | `mo, bruce` | 6:00 daily | `broadbanner-post-production` | `article-check-nightly-*` |
| `writing-desk-ki-revise` | writing | `ki` | 7:00 daily | `broad-news` | `ki-revise-nightly-*` |
| `checking-desk-bruce-recheck` | checking | `bruce` | 8:00 daily | `broadbanner-post-production` | `fact-check-followup-*` |
| `library-monthly-recheck` | library | | 1st, 7:30 (local, browser) | `broadbanner-post-production` | `reference-recheck-monthly-*` |

**"Runs it" is each spec's `personas:` line, and it decides whose run is whose.** Install, pause,
resume and uninstall all select by it: a name takes every row that lists it, a desk takes all of that
desk's rows, a task id takes that row. A longer form of a name means the value `NAME_ALIASES` in
`scripts/collect-tasks.mjs` gives it, for pause, resume and uninstall too. If a name matches no row, say so and
show the table's tasks.

When the user scopes the request ("install the nightly runs for the writing desk", "…for
<a name>", "the checking desk", "…for <two names>"):

1. **Selection** = what they named: a desk (`writing`, `checking`, `library`), one or more names from
   the "Runs it" column (the collector knows the long forms too) or task ids. Never drop a row that
   lists the name. The library check is never part of a desk or name request: install
   it only when they name it.
2. **Templates dir** = the plugin the table names: `references/templates/` at that plugin's
   root (find the installed plugin folder; or hand off to its own setup: `news-prompt-run`
   Mode C for the writing desk, `/fact-check`'s Nightly task for the checking desk). If the
   plugin isn't installed, say which one to add and stop.
3. **Project.** Each desk's runs file in the project whose instructions declare that desk
   (the roster in the project instructions says which one this
   is). If they ask for the other desk's runs here, tell them to run the install from that
   project's chat instead and stop. A project that declares **both desks, or none** (one project
   for everything) holds **both**: install either desk's runs here, and "the nightly runs", "the
   team" or the team's own name there means all four runs (never pass that phrase to `--only`).
4. Run the collector with `--only` and `--templates-dir` (Step 2), e.g.
   `--templates-dir "$BN_TEMPLATES" --scaffold --only "writing"`. `tasks[]` then holds only
   the selected runs, `skipped[]` lists the specs left out, and `migrations[]` the renamed
   ones (Step 3). Never install a run the user didn't ask for (step 5 only reports what's
   missing; it never installs it).
5. **The chain needs both desks.** The 4:00 run only drafts; the edit, the fact-check and the revise come
   from the other three runs. After any desk install, call `list_scheduled_tasks`
   and check all four ids (`writing-desk-news-run`, `checking-desk-mo-bruce-check`,
   `writing-desk-ki-revise`, `checking-desk-bruce-recheck`) are registered and enabled in
   **some** project. If any is missing or paused, end the report with a line the user can't
   miss: "Drafts won't be checked or revised overnight until `<missing ids>` are installed:
   say 'install the nightly runs for the checking desk' in `<the project that holds it>`."

Setting up the desk **project** itself (name, instructions, first chat) isn't this skill:
the connector's `desk_setup` gives the member a printable setup kit, and the WebApp has the
same kit. This skill only installs the runs once the project exists.

These task ids carry **no project name**: each run works on the member's whole account, so
one copy per member is right. If `list_scheduled_tasks` shows the id already registered
(from another project), report it as installed there and don't create a second.

## Step 0 — Determine the action (install | update | uninstall)

This skill **requires an action**. Resolve it in order:

1. An explicit action in the invocation/args — `/bb-scheduled-manager install`,
   `/bb-scheduled-manager update`, `/bb-scheduled-manager uninstall`.
2. Else infer from the user's phrasing: "install / register / sync / set up" →
   **install**; "update / refresh / re-sync" → **update**; "pause / turn off" →
   **pause**; "resume / turn back on" → **resume**; "uninstall / remove / delete /
   clean up" → **uninstall**.
3. If neither is present or it's ambiguous, **ask once**: "install, update, or
   uninstall the scheduled tasks?"

Then route:

- **install** → Steps 1–5 (locate project → collect specs → diff → create/update →
  report). Scaffolds missing specs. The default register/sync flow.
- **update** → the same flow as install, for a project whose tasks are already
  registered: re-sync schedule/enabled from specs, and — only when the user wants the
  shipped template content refreshed — run the collector with `--refresh` first
  (Step 2) to overwrite stale specs, then apply. The prompt-regression guard (Step 3)
  still holds: never replace a live task's prompt without explicit confirmation.
- **pause / resume** → `references/pause-resume.md` (only `enabled` changes; nothing is
  deleted). The setup kit of a nightly project sends members here to pause the desk runs it replaces.
- **uninstall** → the **Uninstall / remove tasks** section below (skip Steps 2–5).

All three obey the **Project filing** rule — they act only on the active project's tasks.

## Step 1 — Locate the active project

Determine the active project root: the mounted workspace folder for this Cowork
project (e.g. `~/LevRemembers`). If you cannot identify it or it is not mounted,
call `request_cowork_directory` for it and wait.

Translate that to its bash-sandbox mount path for running the collector.

**No local folder to mount?** Use the session's own
working directory as the project root instead (e.g. a `broadbanner-tasks/` folder in the
outputs dir) and pass `--basename "<ProjectName>"` in Step 2 so the task ids still carry
the project's name. The specs get scaffolded there from the shipped templates; that's
fine — the scheduler stores each task's prompt itself, so nothing at run time reads the
spec file back. (Keep the project's versioned specs in the real project folder when you
have one; this fallback is for connector-only creators without a project folder.)

`broadbanner.config.json` in that folder is **optional**:

- **It's present** (a project set up with `banner-admin init`): the collector
  derives the brand-scoped template vars from it. Nothing extra to do.
- **It's absent** (a creator on the connector / no-CLI path): the brand-scoped
  vars come from the **MCP connector** instead. Call `whoami` (action `context`) (the
  BroadBanner connector tool) and note the creator's **brand slug**, **Substack
  username**, and any **series ids** — you'll pass them to the collector in Step 2.
  If the connector isn't connected, stop and tell the user to add it first
  (Settings → Connectors → `https://mcp.broadbanner.com/mcp`).

## Step 2 — Collect the specs (deterministic)

Run the bundled collector. Its zero-dependency, so plain `node` is enough:

```bash
node "<SKILL_DIR>/scripts/collect-tasks.mjs" --project "<PROJECT_MOUNT_PATH>"
```

When there is **no `broadbanner.config.json`**, pass the connector-derived values
as flags. `--substack-username` is always useful (it's shown in the release tasks).
`--brand-slug` is **only** for the schedule-live pair's brand-isolation filter on a
**single-brand** workspace — the release tasks (text **and** clips) are **brandless**
and do not need it:

```bash
node "<SKILL_DIR>/scripts/collect-tasks.mjs" --project "<PROJECT_MOUNT_PATH>" \
  --substack-username "<handle from whoami action context>" \
  # --brand-slug "<slug>"   # only if installing schedule-live for a single-brand workspace
```

**The one exception: `brand-account-substack-release`** (releases a brand account's queue). It needs
`--brand-slug <brand>` at install, named by the user (`--only brand-account-substack-release --brand-slug babm`),
and is written into the project as `brand-account-substack-release-<brand>.md` with the brand fixed in it
(`boundBrand:`). A later `install`/`update`, with or without `--brand-slug`, never changes which brand it
releases (`--refresh` rewrites each copy for its own brand). One copy per brand. Its task id ends with the
project's basename like every other project task (`brand-account-substack-release-<brand>-<basename>`); a copy
installed with the older id (`brand-account-substack-release-<brand>`) comes back as a rename in `migrations[]`
with an exact `oldId` (Step 3).

**Do NOT pass a `--brand-slug` you merely guessed for a multi-brand / personal-hub
creator** (someone who hosts more than one brand, e.g. hosts series across BABM +
SOTSP + LR). The clip task is brandless by design — it releases *all* of that
creator's pending clips to their one default Substack handle. Baking in a single
brand would silently drain only that brand's clips.

To set how often the release pollers run, pass a cadence preset (the release
templates read their cron from it — `medium` is the default if you omit it):

```bash
node "<SKILL_DIR>/scripts/collect-tasks.mjs" --project "<PROJECT_MOUNT_PATH>" \
  --cadence low   # high (busy, 24/7) | medium (default) | low (light, ~daytime)
```

If the user asks to run the release tasks more or less often, that's this flag —
reinstall with a different `--cadence` and the schedules update in place. `high` ≈
text every 15 min (`12,27,42,57 * * * *`), clips every 30 min 8–22; `medium` ≈ text every
30 min (`12,42 * * * *`), clips hourly `0 8-22`; `low` ≈ text `0 9-21`, clips `0 10,14,18`.

**Hourly copies.** The scheduler runs a task at most once an hour. A cron that fires more
often comes out of the collector as **staggered hourly copies**: the task's own id at the
first minute, then `<id>-<mm>` for each other minute (`release-substack-text-<basename>-42`),
at most 4 (a busier cron is thinned, with a warning). Each copy has `copyOf` (the task's id)
and `copies` (all of them), and its prompt ends with a **Staggered copies** note so copies
sharing one queue never post an item twice. Register every copy; treat them as one task
in Step 3 and in uninstall. For a one-off custom schedule, pass
`--text-cron "<expr>"` / `--clip-cron "<expr>"` (or hand-edit the spec's
`cronExpression`, then ask for the new times: a hand edit or a config `scheduling.*` value alone
doesn't change a live task, Step 3). See `references/spec-format.md` → **Release cadence** for the
full table.

- `<SKILL_DIR>` is this skill's directory (from the skill location). If that path
  is not reachable from the bash sandbox, copy `scripts/collect-tasks.mjs` into
  the outputs dir and run it from there — it has no dependencies.
- Add `--list` instead of bare invocation for a human-readable preview (it prints
  the resolved release cadence so you can confirm before installing).
- The collector emits a warning when running without a config; an empty
  `BRAND_SLUG` is the **default** — the schedule-live tasks then process shows
  across **all** brands you host (the release tasks are brandless too), which is
  the correct behavior for a multi-brand / personal-hub creator. Pass
  `--brand-slug` only to intentionally restrict a single-brand workspace.

With a scoped request, add `--only "<what they named>"` (see **Desk runs**). The
collector then scaffolds and emits only matching specs; anything else in the spec folder is
listed in `skipped[]` and left alone.
Templates marked `optIn: true` (the Restream lane tasks, `--only "restream lanes"`) install
only when named this way; see `references/spec-format.md`.

Parse the JSON. **Confirm `projectBasename` is the project you intend to install
into.** If it is not, stop (see the filing warning above). Surface any
`warnings[]` to the user.

**Stale specs — use `--refresh`.** Spec files live in the *project*
(`.broadbanner/scheduled-tasks/`), and the collector **never overwrites** an
existing spec on a normal run. So after a plugin update, a project scaffolded from
older templates keeps running the **old** prompt text (e.g. stale profile wording,
a hard-coded brand, or a task the new version no longer skips). If the user reports
the installed task text looks out of date, or you've just upgraded the plugin,
re-scaffold from the current templates with **`--refresh`** (it overwrites the
shipped specs and lists what it replaced in `refreshed[]`; it does not touch specs
that aren't shipped templates):

```bash
node "<SKILL_DIR>/scripts/collect-tasks.mjs" --project "<PROJECT_MOUNT_PATH>" --refresh
```

Warn the user that `--refresh` replaces any local edits to the four shipped specs.
`--refresh` only touches **spec files on disk** — it does **not** re-push to any
already-registered task. A live task's prompt is still only replaced later through
the Step 3 confirm-first regression guard, so refreshing a stale spec can't silently
revert a running task on its own.

If `tasks[]` is empty because there is no spec directory yet, offer to scaffold
the shipped templates:

```bash
node "<SKILL_DIR>/scripts/collect-tasks.mjs" --project "<PROJECT_MOUNT_PATH>" --scaffold
```

Then tell the user which files were scaffolded and ask them to review each
spec — **especially `cronExpression` and the brand-scoping `{{POD_PREFIX}}`** —
before you register anything. Re-run the collector after they confirm.

## Step 3 — Diff against what's installed

Call `list_scheduled_tasks`. Build a map by `taskId`. For each collected task,
decide:

- **create** — `id` not in the installed list.
- **update (schedule/enabled only)** — `id` exists but `cronExpression`/`fireAt`
  or `enabled` differs. These don't touch the prompt. **Schedule:** apply a cron change only
  when the collector output has `scheduleExplicit: true` (this run named `--cadence`,
  `--text-cron` or `--clip-cron`) or the user asked for new times in words. Otherwise keep
  the live schedule (the member may have set it by hand, like staggered minutes) and report
  "kept your schedule (spec says …)". `enabled` changes apply as before.
- **copies** — for a task with `copies`, the live set is the task's id plus every live
  `<id>-<mm>` (two digits). Decide for the set as a whole, before the per-id rows above:
  - **None of the set is live** → **create** the collected task and every copy.
  - **`scheduleExplicit` is true** → make the live set match the collected one: create the
    missing copies, update times, and list live copies the collector didn't emit with the
    deletes, confirmed as in **U2**.
  - **Otherwise** (some of the set is live, no schedule named) the live set is the member's:
    create a missing collected copy **only if every live task of the set has exactly the
    cron the collector emits for that same id** (nobody moved it, e.g. a single task still
    on the spec's first minute). If any live one differs, or a live copy is at a minute the
    collector doesn't emit (an extra hand-made copy, or one a rename kept at its old
    minute), create nothing and delete nothing for the set, and say "copies weren't added
    because your times differ". This holds on every later update too, not just the first.
- **unchanged** — `id` exists, schedule matches, enabled matches → skip.
- **renamed** — each `migrations[]` entry: find live tasks whose `taskId` starts with its
  `oldIdPrefix` (e.g. `news-prompts-nightly-`), in any project. Plan: **delete** each of
  them and **create** `newId`. Keeping the old one would run the same work twice. The
  collector already moved the old spec to `retired/` so it can't be re-registered. If
  `oldCron` differs from the new spec's cron (a warning says so), the user had changed the
  time: ask which to keep and put the answer in the new spec's `cronExpression` before
  creating. The old task's prompt can't be read back, so say that hand edits to the old
  prompt (if any) don't carry over. Delete with the delete tool as in **U3**; if there is
  none, list the old ids for the user to remove in the sidebar and create the new ones
  anyway, warning that both run until they do.
  An entry with **`oldId`** (no `oldIdPrefix`) names one exact old id. Task ids are per
  account, so at most one live task has it: delete the live task whose `taskId` is exactly
  `oldId`, never a prefix match (the new id starts with the old one). With `oldCopies: true`
  also delete its hourly copies: live ids `<oldId>-<mm>` (exactly two digits, nothing after
  them). **Delete first, create after:** if a delete is refused (for example because the
  task belongs to another project), create nothing for this entry: tell the member which
  task is live and to run the update from that project's chat or remove it in the sidebar.
  Creating the new id while the old one is live would run two releases on one queue
  (duplicate Notes). After the deletes, recreate the set under the new id at the **old live
  minutes** (`newId` at the first, `newId-<mm>` for the rest, each with the Staggered copies
  note from the collected task, its copy list rewritten for the new ids): the rename must
  not change when it runs. **The recreated set replaces the collected `newId` and its
  `newId-<mm>` copies for this run:** drop their **create**/**copies** rows, and don't create
  a collected copy at a minute the old set didn't have unless `scheduleExplicit` is true
  (then plan it as in **copies**). Delete the old copies even when the bare old id is gone,
  and recreate at the minutes of whatever was live. If neither the old id nor any
  `<oldId>-<mm>` copy is live, there is nothing to delete: create the collected task and
  copies as usual and say nothing about it.
- **brand task in another project** — before creating `brand-account-substack-release-<brand>-<basename>`
  (or its copies), look in `list_scheduled_tasks` for any other live task of **the same
  brand**: the bare `brand-account-substack-release-<brand>`, or
  `brand-account-substack-release-<brand>-<x>` where `<x>` isn't this project's basename or
  one of its `-<mm>` copies. **Ignore the ids this run's `oldId` entries delete** (`<oldId>`
  and its `<oldId>-<mm>` copies; a `<x>` of exactly two digits after the bare old id is an
  old hourly copy, not another project's basename): the rename handles them. Check **after**
  those deletes, so a refused delete (the task belongs to another project) is what reports
  "installed elsewhere". If another task of the brand is still live, it's installed
  elsewhere: report it and create nothing, unless the member asks to move it here (then
  delete it there first, as above).
  Two live brand tasks for one brand release one queue twice. Brand slugs can share a
  prefix (`babm` and `babm-news` both match `…-babm-`): when more than one brand could
  match, list them and ask which is which before deciding.

> **⚠️ Never silently overwrite a live task's PROMPT — regression guard.**
> `list_scheduled_tasks` does **not** expose the stored prompt, so you **cannot see**
> whether the live task was hand-customized (brandless rewrite, tuned cadence, added
> notes). **By default, leave the prompt of an already-registered task ALONE.** Only
> replace a live prompt when the user *explicitly* asks to "refresh"/"reinstall the
> prompt" for that task — and even then, **warn first**: "I can't read the current
> task text, so this will blindly replace any manual edits on `<id>` with the spec
> version. Confirm?" Get a per-task (or explicit all-tasks) yes before pushing.
> This is the exact regression the operator hit — a reinstall reverting a
> deliberately-brandless clip task back to the template default. Default to
> preserving the live prompt; make replacing it a deliberate, confirmed act.

Present the plan to the user before mutating anything. Renamed runs are part of this one
plan ("delete `ki-revise-nightly-ki`, create `writing-desk-ki-revise`"): one yes covers the
swap, so don't ask again in U2.

## Step 4 — Apply

> **Run location follows each task's `runLocation`** (see "Run location" at the top).
> It's governed by the Cowork _Home run-mode_ setting, not a per-task argument: tasks
> created while Home is in **"run in cloud"** mode file as cloud tasks, otherwise as
> "Runs on this computer". Every browser template is `runLocation: local`, so confirm
> Home's cloud mode is **off** before creating those. A `runLocation: any` spec (no
> browser step) is correct either way. (If a future build exposes a run-location argument
> on `create_scheduled_task`, set it from `runLocation` instead.)

For each task in the plan:

- **create:** call `create_scheduled_task` with `taskId` = `id`, `description`,
  `prompt`, and **either** `cronExpression` **or** `fireAt` (never both; omit both
  for an ad-hoc task). If the spec's `enabled` is `false`, immediately follow with
  `update_scheduled_task` `{ taskId, enabled: false }`.
- **update:** call `update_scheduled_task` with only the changed **schedule/state**
  fields (`cronExpression`/`fireAt`, `enabled`, and `description`). **Do NOT include
  `prompt`** unless the user explicitly confirmed a prompt-refresh for that task per
  the Step 3 regression guard — replacing a live prompt blindly can revert a
  hand-customized task.
- **enable/disable:** `update_scheduled_task` with `{ taskId, enabled }`.

Recurring tasks apply a few minutes of dispatch jitter — the resulting run time
may differ slightly from the cron minute. That's expected.

### Verify run location (do NOT skip)

After creating, confirm via `list_scheduled_tasks` (or the Cowork scheduled-tasks
sidebar) where each task landed and check it against its `runLocation`:

- `runLocation: any` → **"Runs on this computer"** and **"Runs in cloud"** are both
  fine. Just confirm it matches what the user chose.
- `runLocation: local` → must be **"Runs on this computer"**. If it filed as "Runs in
  cloud", the Home run-mode was in cloud mode: have the user switch it off, then
  **delete and recreate** that task (a created task keeps its location).

Remind the user that local tasks only fire while the computer is awake with Chrome
(Claude in Chrome) connected and logged into Substack (and Restream Studio for
schedule-live). A run that finds no browser or a login wall stops and reports; nothing
posts.

After install, check the **next run** time the scheduler shows for each task; if
daytime-bounded crons (e.g. clips `0 8-22 * * *`) are shifted, adjust the hour range with
`--clip-cron` / `--text-cron` and re-run install.

## Step 5 — Report

Print a summary table: each `taskId`, its schedule, the action taken
(created / updated / enabled / disabled / unchanged), its `runLocation`, and where it
actually **runs** (this computer / cloud). Echo any collector warnings. Flag loudly any
`runLocation: local` task that still reports "Runs in cloud" after the Step 4 check.

For any task that drives a browser or remote connector, recommend the user click
**Run now** once so tool approvals are captured and future scheduled runs don't
pause on permission prompts. That first **Run now** also confirms Chrome is logged into
Substack (and Restream Studio).

**After a plugin update that renamed connector tools, an installed task needs that click again.**
Claude keeps a task's approvals per tool, so the next scheduled run would stop on a prompt for the new name.
On **update**, find these tasks in `list_scheduled_tasks` (every task id, each staggered copy too:
approvals are kept per task) and end the report with: "These runs now use renamed connector tools. Click
**Run now** once on each, and choose Always allow when Claude asks: `<task ids>`." The 2026-12 rename
(`post_queue`, `live_schedule`, `restream_events`) covers `release-substack-text-*`,
`release-substack-clips-*`, `brand-account-substack-release-*`, `restream-publish-clips-*`,
`schedule-substack-live-*` and `schedule-restream-*`. The next one (`article`, `article_save`, `article_media`,
`check`, `writing_context`, `style_rules`) covers every row of the Desk runs table except `library-monthly-recheck`,
under its task id or the older id it replaces.

If the user hasn't installed the session cleanup agent yet (see "Session cleanup for
local tasks"), remind them now; without it, local runs pile up until the desktop app
crashes at launch.

## Uninstall / remove tasks

When the user asks to **"uninstall / remove / delete / clean up the scheduled
tasks"** (rather than install), run this flow instead of Steps 2–5. Same
**project-filing rule** applies: you can only remove tasks filed under the **active
project's** session, so run this from that project's Cowork chat.

### U1 — Determine which tasks to remove

Call `list_scheduled_tasks`. Desk runs are matched by id, desk or the "Runs it" column the
same way as install (`writing-desk-*`, `checking-desk-*`, `library-monthly-recheck`, and
their old names in the **Desk runs** table). Select the other tasks of this project
— they're the ones whose `taskId` ends with the project's basename suffix (the templates mint ids like
`release-substack-clips-<PROJECT_BASENAME>`, `schedule-substack-live-<PROJECT_BASENAME>`,
`brand-account-substack-release-<brand>-<PROJECT_BASENAME>`, etc.), **and their hourly
copies** (`<that id>-<mm>`, e.g. `release-substack-text-<PROJECT_BASENAME>-42`). Also select
a brand task still registered under its older id `brand-account-substack-release-<brand>`,
and its `-<mm>` copies, when this project's specs hold that brand's copy (the collector
lists it as an `oldId` rename). Optionally run the collector (`collect-tasks.mjs --list`) to get the exact
ids the project's current specs would produce — but **match on the live list**, not
only the specs, so you also catch tasks whose spec was already deleted (e.g. the
retired `drain-clip-queue-*` / `refill-clip-queue-*` pair).

Scope options, in order of what the user asked:

- **A specific task** they named → just that `taskId`.
- **"the retired/old ones"** → the disabled/legacy tasks (e.g. `drain-clip-queue-*`,
  `refill-clip-queue-*`).
- **"all the scheduled tasks" for this project** → every task with this project's
  basename suffix. **Never** remove tasks belonging to another project.

### U2 — Confirm before deleting (always)

Deletion is destructive and not undoable from here. **List the exact tasks you're
about to delete** (id + description + schedule) and get an explicit **yes**. Do not
proceed on ambiguity — if the scope is unclear, ask.

### U3 — Delete each task

For each confirmed task, call the Cowork scheduler's **delete tool**
(`delete_scheduled_task { taskId }` — use whatever the scheduled-tasks MCP names it;
it's the inverse of `create_scheduled_task`). If no delete tool is available in this
environment, **stop and tell the user to remove the task from the Cowork
scheduled-tasks sidebar manually** (the trash icon), and list exactly which ids.
Do not try to "disable" as a substitute for delete unless the user asked to pause
rather than remove.

### U4 — Offer to remove the spec file(s)

A registered task and its **spec file** (`<PROJECT_ROOT>/.broadbanner/scheduled-tasks/<name>.md`)
are separate. Deleting the task does NOT delete the spec — and if the spec remains, a
future `bb-scheduled-manager install` run will **recreate** the task. So after deleting,
**ask** whether to also delete the matching spec file(s):

- **Yes** → remove the spec file so it won't be reinstalled.
- **No / keep** (default when unsure) → leave the spec; warn that re-running install
  will recreate the task. Specs are versioned project files the user may want to keep.

Never delete a spec the user didn't confirm.

### U5 — Report

Summarize: each `taskId` deleted (or "manual removal needed" if no delete tool),
and for each, whether its spec file was removed or kept. Note any leftover specs
that would recreate a task on the next install.

## Spec format & variables

See `references/spec-format.md` for the full frontmatter schema, the
`cronExpression`-vs-`fireAt` rules, and the `{{VAR}}` list. Those vars resolve
from `broadbanner.config.json` when it exists, otherwise from the collector's
override flags (`--brand-slug`, `--substack-username`, `--basename`, …) — which
this skill fills from the connector's `whoami` (action `context`) on the no-CLI path.
This engine bundles the **release pair** templates (`release-substack-text`,
`release-substack-clips`, banner_blast/Core) in its own `references/templates/` — the
default `--scaffold` source. The **auto-scheduling pair** (`schedule-substack-live`,
`schedule-restream-live`) is the **Pre-Production Assistant** add-on and ships in the
**`broadbanner-pre-production`** plugin; its `auto-schedule-lives` skill installs them
through this engine by passing `--templates-dir <its templates>`. All templates are
**connector-only** (BroadBanner MCP connector; no `broadbanner.config.json`, no
`.creds/gateway.token`, no mount). The collector resolves brand-scoped vars from
`broadbanner.config.json` when present, otherwise from the connector-derived override flags.

## Expanding

To add a new scheduled task for a brand, the user drops a new `<name>.md` spec in
that project's `.broadbanner/scheduled-tasks/` and re-runs this skill from that
project. No plugin change is needed. New org-wide templates go in
`references/templates/`.
