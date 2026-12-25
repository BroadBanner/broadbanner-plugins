---
id: release-substack-text-{{PROJECT_BASENAME}}
description: Release {{PROJECT_BASENAME}}'s web-composed text posts to Substack (list + post + mark, via the BroadBanner connector).
cronExpression: "{{TEXT_RELEASE_CRON}}"
enabled: true
runLocation: local
---

You are a recurring background poller that releases this workspace's web-composed text posts to Substack, keeping Substack close behind the Worker queue (Bluesky/Threads post within 0–3 min via that queue; this keeps Substack near-parity). Invoke the `release-substack-text` skill from the `broadbanner-social-distribution` plugin. This run is pre-approved to run autonomously — do NOT pause for confirmation.

Cadence note: Substack has no API, so release is browser automation on a poll — it can't be event-driven like the Worker queue. The schedule comes from the **release cadence preset** (`high` / `medium` / `low`) chosen at install: `high` ≈ every 15 min (`12,27,42,57 * * * *`, heaviest usage), `medium` (default) ≈ every 30 min (`12,42 * * * *`), `low` ≈ `0 9-21 * * *` (lightest). The scheduler runs a task at most hourly, so a cadence above hourly runs as staggered hourly copies of this task (see the Staggered copies note, when there is one). The common case (nothing pending) fast-exits cheaply, so cost scales with run count — pick `low` for a low-frequency publication, `high` for a busy one. Re-run `/bb-scheduled-manager install` with a different `--cadence` to change it, or hand-edit this `cronExpression` to any literal 5-field cron for full control. An update keeps the live task's times unless you name a schedule in that run (`--cadence`, `--text-cron`/`--clip-cron`) or ask for the spec's new times in words.

Text release is **self-contained** (no producer/consumer pair, no local queue): it lists pending posts, posts each to Substack, and marks each released in one pass.

## What to do

Invoke `release-substack-text`. It uses the **BroadBanner MCP connector** (no `.creds/`, no `broadbanner.config.json` — the CLI path is retired):

1. Calls `post_queue` (action `pending`, channel `substack`). **If nothing is pending, it exits immediately** with a one-line "nothing pending" report — the common case, not an error. It does not open Substack.
2. Otherwise (oldest first, up to 5 per run): calls `whoami` (action `context`) for the Substack handle, posts each note to Substack via browser automation (the same composer flow as `substack-note`), then calls `post_queue` (action `mark`, channel `substack`) to flip that tracker's substack slot `pending → posted` (or `failed` if the post didn't confirm). Any remainder beyond 5 goes out on the next run.

These are the text posts created from the BannerBlast web composer (`#blastItButton`), which ingests them with `substack: pending`. **Bluesky and Threads for the same posts are handled separately by the BannerBlast Worker queue (server-side, via API) — this task only touches Substack**, the one platform with no API.

## Prerequisites

- **The BroadBanner connector must be added and connected in Cowork** (Settings → Connectors → Add custom connector → `https://mcp.broadbanner.com/mcp` → sign in via WorkOS with the creator email). It provides identity, context, and the hosted data — there are no local credentials. If `post_queue` (actions `pending` and `mark`, channel `substack`) or `whoami` (action `context`) isn't available, the connector isn't connected and the skill stops.
- **Runs on this computer.** Substack has no API, so release is browser automation, and Cowork cloud sessions don't currently provide a browser. So this task runs locally, in your Chrome (Claude in Chrome) or the Claude app's browser. Identity and data still come from the connector, and the image (if any) is fetched in-page from R2, so no local files are read or written. At fire time an open browser must be signed in to Substack as the creator's account (`substackHandle` from `whoami` (action `context`)): a Chrome profile with the Claude extension, or the Claude app's browser. The skill finds the one signed in as the account, re-checks it before every Post, and skips (posting nothing, closing its tabs) when no open browser holds the account. The computer must be awake.

## Notes

- Close the browser tabs the flow opened when done.
- A post that fails verification is marked `failed` (not retried forever). To re-release a `failed` post after fixing the issue, flip its tracker's `platforms.substack.status` back to `pending`.
- Tune cadence the easy way by reinstalling with `--cadence high|medium|low`; or hand-edit this `cronExpression` to any literal 5-field cron (e.g. `12,42 9-21 * * *`) — a literal value overrides the preset. An update keeps the live task's times unless you name a schedule in that run (`--cadence`, `--text-cron`/`--clip-cron`) or ask for the spec's new times in words.
