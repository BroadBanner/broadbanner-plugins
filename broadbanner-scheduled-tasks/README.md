# BroadBanner Scheduled-Tasks Plugin

The scheduled-task engine for BroadBanner Cowork projects. (Renamed from
`broadbanner-scheduling`; the skill is now `bb-scheduled-manager`, action-driven.)

> **New operator? Start with [`OPERATOR-RUNBOOK.md`](OPERATOR-RUNBOOK.md)** — the
> step-by-step, machine-independent procedure for installing and managing these
> tasks, including a worked example of routing clip release to both a brand
> account and a personal Substack.

## Why this exists

`banner-admin install-schedules` only **writes** `SKILL.md` files into
`~/Documents/Claude/Scheduled/`. The current Cowork scheduler does **not**
auto-discover dropped files — a task only becomes real (registered, enabled,
visible in the sidebar) when it is created through Cowork's own
`create_scheduled_task` tool. The CLI runs outside Cowork and cannot call that
tool, so file-drop alone never registers anything.

This plugin closes that gap. Its skill reads **declarative task specs** from the
active project and registers each one via `create_scheduled_task`, so the task
is filed under the project the skill is run from.

> **Project filing rule:** a scheduled task is filed under the Cowork project of
> the session that creates it. There is no project parameter on the create tool.
> **Run this skill from the project you want the tasks to live in.** Running it
> from a different project files the tasks in the wrong place.

## Skills

| Skill | Description |
|---|---|
| `bb-scheduled-manager` | Action-driven (`install` \| `update` \| `pause` \| `resume` \| `uninstall`). **install**: read declarative specs from `<PROJECT_ROOT>/.broadbanner/scheduled-tasks/*.md`, resolve per-project vars, and create/update them in the Cowork scheduler (idempotent; a live task's prompt is never overwritten without explicit confirmation). **update**: re-sync/`--refresh` existing tasks. **pause / resume** (0.7.0): turn a desk's runs, or one person's, off and on without deleting them, e.g. while another project runs the same work (`references/pause-resume.md`). **uninstall**: delete this project's registered tasks (and optionally their specs). Invoke `/bb-scheduled-manager <action>`; run from the target project. |

## Task specs

Specs live in the **project repo**, not the plugin, so they are versioned with
the brand they belong to:

```
<PROJECT_ROOT>/.broadbanner/scheduled-tasks/
├── schedule-substack-live.md
├── schedule-restream-live.md
└── <your-custom-task>.md
```

Each spec is a self-contained Markdown file: YAML frontmatter
(`id`, `description`, `cronExpression` **or** `fireAt`, `enabled`) plus a body
that is the prompt executed on each run. Bodies may use `{{VARS}}`
(e.g. `{{POD_PREFIX}}`, `{{PROJECT_ROOT}}`) which are resolved per-project from
`broadbanner.config.json`. See
[`skills/bb-scheduled-manager/references/spec-format.md`](skills/bb-scheduled-manager/references/spec-format.md)
for the full schema and variable list.

Ready-made templates ship in
[`skills/bb-scheduled-manager/references/templates/`](skills/bb-scheduled-manager/references/templates/)
for both the release pair (`release-substack-text`, `release-substack-clips` — from
`broadbanner-social-distribution`) and the live-scheduling pair
(`schedule-substack-live`, `restream-schedule-live` — from
`broadbanner-live-production`). All four are **connector-only** (BroadBanner MCP
connector — no `broadbanner.config.json`, no gateway token). The skill can scaffold
them into a project that has none yet (`collect-tasks.mjs --scaffold`).

`brand-account-substack-release` (opt-in, desk `brand-account`) releases a **brand account's** queue
(BannerBlast → Posting as <Brand>) under your own sign-in: it runs `release-substack-text` then
`release-substack-clips` with `account: <brand>`. Install it only for a brand you own or admin:
`/bb-scheduled-manager install --only brand-account-substack-release --brand-slug babm`. Its task id ends with
the project basename (`brand-account-substack-release-babm-<basename>`), so "uninstall all of this project's
tasks" removes it too; a copy installed with the older id is swapped on the next install or update. It never posts
posts due more than 7 days ago (they're reported as held).

## Expanding it

To add a new scheduled task to a brand: drop a new `<name>.md` spec into that
project's `.broadbanner/scheduled-tasks/`, then run `/bb-scheduled-manager install` from that
project. No plugin changes required. To add a new **reusable** template for all
brands, add it under `references/templates/` (or ship it in a tier plugin and
pass `--templates-dir`).

## Requirements

- **Desktop Cowork on your computer.** The scheduled skills drive a browser
  (Substack/Restream have no API), and Cowork cloud sessions don't currently provide
  one, so every shipped template is `runLocation: local` and runs through Claude in
  Chrome. Chrome must be logged into the creator's Substack (and Restream Studio for
  schedule-live). Create local tasks before 2026-10-06 (Cowork stops allowing new ones
  then; existing ones keep running).
- **The session cleanup agent** (`skills/bb-scheduled-manager/scripts/install-session-prune.sh`),
  installed once per Mac from Terminal. Each local run leaves a session file the desktop
  app loads at launch, and enough of them crash it. The agent deletes finished
  scheduled-task sessions older than 3 days.
- Cowork with the `scheduled-tasks` MCP (`create_scheduled_task`,
  `update_scheduled_task`, `list_scheduled_tasks`).
- The **BroadBanner MCP connector** connected (`https://mcp.broadbanner.com/mcp`) —
  provides identity, context, and hosted data for the connector-only skills.
- A Cowork project to host the tasks. `broadbanner.config.json` at its root is
  **optional** — with it the collector derives brand-scoped vars automatically;
  without it (connector/no-CLI path) the skill supplies them from
  `whoami` (action `context`).
- `node` on PATH for the collector script (zero external dependencies).
