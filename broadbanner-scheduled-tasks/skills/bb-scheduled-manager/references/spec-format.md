# Scheduled-task spec format

A spec is one Markdown file in a project's
`<PROJECT_ROOT>/.broadbanner/scheduled-tasks/` directory. One file = one
scheduled task. Filename (minus `.md`) is the default task id.

## Frontmatter

```yaml
---
id: schedule-substack-live-levremembers   # optional; default = filename, slugified
description: One-line summary shown in the sidebar.   # required
cronExpression: 10 3 * * *                # recurring (LOCAL time, 5-field cron)
# fireAt: 2026-07-01T09:00:00-04:00       # OR one-time (ISO 8601 w/ offset)
enabled: true                             # optional; default true
runLocation: local                        # optional; any (default) | local — browser tasks MUST be local
desk: checking                            # optional; writing | checking | library — picked by --only
personas: mo, bruce                       # optional; who runs it (ki, bucky, mo, bruce) — picked by --only
replaces: article-check-nightly           # optional; the old spec name / task id prefix this one renames
optIn: true                               # optional; scaffold only when --only names it (default false)
bindsBrand: true                          # optional (templates); scaffold as <stem>-<slug>.md with --brand-slug fixed in (boundBrand:)
---
```

Rules:

- Provide **`cronExpression`** (recurring) **or** `fireAt` (one-time) **or
  neither** (ad-hoc — only runnable manually). If both are present,
  `cronExpression` wins and a warning is emitted.
- `cronExpression` is evaluated in the user's **local timezone**, 5-field
  (`minute hour day-of-month month day-of-week`).
- `id` is slugified to `[a-z0-9-]`. It is the scheduler storage key — keep it
  stable across runs so updates are idempotent.
- `enabled: false` registers the task but leaves it paused.
- `desk` and `personas` let a scoped request ("install the nightly runs for the checking desk", or for a name) pick
  this spec: the collector's `--only` matches a desk, a name in `personas`, the id or the file name.
  A spec without them is picked only by id or file name.
- `optIn: true` keeps a template out of a plain install: it is scaffolded only when
  `--only` names it (its desk, id or file), then refreshed like any other spec. Until it is
  in the project its `replaces` retires nothing, and once it is, a plain install never
  scaffolds the spec it replaced again. Used by the Restream lane tasks
  (`broadbanner-pre-production`, desk `restream`).
- `replaces` renames a task: scaffolding this spec moves `<old>.md` to `retired/`, and
  the collector reports a migration so the skill deletes live tasks named `<old>-*` and
  creates this one. An old spec whose replacement is in the folder is never registered.
- `runLocation` says where the task may run: `local` (must run on the operator's
  computer) or `any` (default: this computer **or** the cloud). Cowork cloud sessions
  have **no browser**, so any spec that drives Substack/Restream must declare `local`
  (all shipped templates do); the collector warns on a browser-driving spec that isn't
  `local`. The engine checks each registered task against it; the actual location comes
  from the Cowork Home run-mode at install time.

## Body

Everything after the frontmatter is the **prompt** executed on each run. It must
be fully self-contained — a scheduled run has no memory of the session that
installed it. Include which skill/connectors to use, the workspace pin, any
brand scoping, and success criteria.

## Template variables

Bodies and frontmatter may contain `{{VARS}}`, resolved per-project from
`broadbanner.config.json` at collect time. This is what makes one spec portable
across brands.

| Variable | Source | Example (LevRemembers) |
|---|---|---|
| `{{PROJECT_BASENAME}}` | basename of project root | `LevRemembers` |
| `{{PROJECT_ROOT}}` | `~/<basename>` | `~/LevRemembers` |
| `{{CREDS_DIR}}` | `~/.broadbanner/<basename>` | `~/.broadbanner/LevRemembers` |
| `{{BRAND_SLUG}}` | `--brand-slug` only (empty ⇒ brandless) | `lr` |
| `{{BRAND_ID}}` | `--brand-slug` only | `lr` |
| `{{BRAND_DISPLAY}}` | `--brand-display` only | `Lev Remembers` |
| `{{BRAND_LABEL}}` | `{{BRAND_DISPLAY}}` else `your onboarded brands` | `Lev Remembers` |
| `{{POD_PREFIX}}` | `{{BRAND_SLUG}}` + `-` (empty ⇒ brandless) | `lr-` |
| `{{POD_IDS}}` | `user.effectivePodIds` joined | `lr-lr, lr-vfu, lr-ctwld` |
| `{{BRAND_ISOLATION}}` | computed: single-brand `podId` filter, else "process all brands you host" | — |
| `{{PUBLICATION_TARGET}}` | `the <brand> Substack publication`, else "…that matches each show's brand" | — |
| `{{SUBSTACK_USERNAME}}` | `user.substackUsername` | `levparnas` |
| `{{TEXT_RELEASE_CRON}}` | cadence preset (text) | `12,42 * * * *` |
| `{{CLIP_RELEASE_CRON}}` | cadence preset (clips) | `0 8-22 * * *` |

Unknown `{{VARS}}` are left untouched and reported as warnings.

> **Brandless by default.** The `release-substack-text` / `release-substack-clips`
> templates are **brandless** (no `{{BRAND_SLUG}}`) and always were. The
> **schedule-live** pair is now **also brandless by default** — with no
> `--brand-slug`, `{{BRAND_ISOLATION}}` renders "process every ready show across all
> series you host", so a multi-brand creator's install covers ALL their brands.
> Pass `--brand-slug` (and optionally `--brand-display`) ONLY to restrict a
> single-brand workspace to that one brand; the collector no longer falls back to
> the first configured brand.

### Release cadence

`{{TEXT_RELEASE_CRON}}` / `{{CLIP_RELEASE_CRON}}` let the release-substack pair
pick a schedule from a **named preset** instead of a hard-coded cron, so a
low-frequency creator isn't stuck on the heavy default. Choose one of
`high | medium | low` (default `medium`) at collect time:

```bash
node collect-tasks.mjs --project ~/X --cadence low
```

| Preset | `{{TEXT_RELEASE_CRON}}` | `{{CLIP_RELEASE_CRON}}` |
|---|---|---|
| `high` | `12,27,42,57 * * * *` (every 15 min, 4 hourly copies) | `0,30 8-22 * * *` (2 copies) |
| `medium` (default) | `12,42 * * * *` (every 30 min, 2 hourly copies) | `0 8-22 * * *` (hourly 8am–10pm) |
| `low` | `0 9-21 * * *` | `0 10,14,18 * * *` |

The scheduler runs a task at most hourly, so a cron with more than one minute an hour is
registered as hourly copies (`<id>`, `<id>-<mm>`, at most 4; see SKILL.md → Hourly copies).

Resolution order: a raw override (`--text-cron` / `--clip-cron`, or
`scheduling.textCron` / `scheduling.clipCron` in config) > the named preset
(`--cadence`, or `scheduling.cadence` in config) > `medium`. A literal cron typed
directly into a scaffolded spec's `cronExpression` also wins — it isn't a `{{VAR}}`
so the collector leaves it untouched. These set the **spec**; an update applies a changed
time to a live task only when the run names `--cadence` / `--text-cron` / `--clip-cron`
(`scheduleExplicit`) or the member asks for the new times (SKILL.md Step 3). Config form:

```json
{ "scheduling": { "cadence": "low" } }
```

## Normalized output

`collect-tasks.mjs` emits:

```json
{
  "projectRoot": "/Users/.../LevRemembers",
  "projectBasename": "LevRemembers",
  "specDir": ".broadbanner/scheduled-tasks",
  "scaffolded": [],
  "vars": { "...": "..." },
  "tasks": [
    {
      "id": "schedule-substack-live-levremembers",
      "description": "...",
      "cronExpression": "10 3 * * *",
      "enabled": true,
      "prompt": "...resolved body...",
      "sourceFile": ".broadbanner/scheduled-tasks/schedule-substack-live.md"
    }
  ],
  "warnings": []
}
```
