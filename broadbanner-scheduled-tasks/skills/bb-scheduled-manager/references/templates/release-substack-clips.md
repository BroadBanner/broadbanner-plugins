---
id: release-substack-clips-{{PROJECT_BASENAME}}
description: Release {{PROJECT_BASENAME}}'s queued video clips to Substack (list + post + mark, via the BroadBanner connector).
cronExpression: "{{CLIP_RELEASE_CRON}}"
enabled: true
runLocation: local
---

You are a recurring background poller that releases this workspace's queued video clips to Substack. Invoke the `release-substack-clips` skill from the `broadbanner-social-distribution` plugin **brandless** — do **NOT** pass a `brand` argument. Brandless resolves your default Substack handle (`@{{SUBSTACK_USERNAME}}`) and releases **all** of your pending clips (every series/brand you host) to it. This run is pre-approved to run autonomously — do NOT pause for per-clip confirmation.

> **Do not hard-code a brand here.** This is a personal/creator hub task: one identity, one default Substack account, all your clips. Baking in a single `brand:` would silently drain only that brand's clips and skip the rest. Multi-account routing (each brand's clips to *its own* Substack account) is a separate **opt-in** setup — run a brand-scoped clip task from each brand's own workspace instead. See OPERATOR-RUNBOOK.md → "clip routing".

## Runs on this computer

Posting is browser automation (Substack has no API), and Cowork cloud sessions don't currently provide a browser, so this task runs locally, in your Chrome (Claude in Chrome) or the Claude app's browser. Identity and the clip list still come from the connector, and each clip is fetched in-page from `media.broadbanner.com`, never downloaded to disk. At fire time an open browser must be signed in to Substack as your account (`@{{SUBSTACK_USERNAME}}`): a Chrome profile with the Claude extension, or the Claude app's browser. The skill finds the one signed in as the account, re-checks it before every Post, and skips (posting nothing, closing its tabs) when no open browser holds the account. The computer must be awake.

Cadence note: video posts are slow and heavy, so this paces deliberately — the skill posts at most 2 clips per run and the cron drips the rest out over the day rather than blast-posting. The schedule comes from the **release cadence preset** (`high` / `medium` / `low`) chosen at install: `high` ≈ every 30 min 8am–10pm (`0,30 8-22 * * *`, two staggered hourly copies), `medium` (default) ≈ `0 8-22 * * *` (hourly, 8am–10pm), `low` ≈ `0 10,14,18 * * *` (three passes a day). The common case (nothing pending) fast-exits cheaply without opening a browser — pick `low` for a low-frequency publication, `high` for a busy one.

This **replaces the old `refill-clip-queue` + `drain-clip-queue` producer/consumer pair**. The local-queue split existed only because Cowork bash had no network — the MCP connector does, so the two collapse into this one self-contained task: it lists pending clips, posts each to Substack, and marks each released in one pass. No local queue, no `.creds/`, no `broadbanner.config.json`.

## What to do

Invoke `release-substack-clips` (brandless — no `brand` argument). It uses the **BroadBanner MCP connector** (the CLI path is retired):

1. Calls `post_queue` (action `pending`, channel `substack_clips`, no `brand`) → **all** of your pending clips. **If nothing is pending, it exits immediately** with a one-line "nothing pending" report — the common case, not an error. It does not open Substack.
2. Otherwise (oldest first, up to 2 per run): calls `whoami` (action `context`) for your default Substack handle, uses the open browser signed in as that handle (checked again before each Post), fetches each clip in-page from `media.broadbanner.com` and injects it into the Substack Notes composer (the `substack-video-note` technique — no download-to-disk, no 10 MB cap), posts it, then calls `post_queue` (action `mark`, channel `substack_clips`) to flip that tracker's substack slot `pending → posted` (or `failed`). Any remainder goes out on the next run.

Run only **one** brandless clip task per identity (its staggered hourly copies, if any, count as one) so the same clip pool isn't double-drained.

These are the video clips from the restream-clip pipeline. **Bluesky and Threads for the same clips are handled separately — this task only touches Substack**, the one platform with no API.

## Prerequisites

- **The BroadBanner connector must be added and connected in Cowork** (Settings → Connectors → Add custom connector → `https://mcp.broadbanner.com/mcp` → sign in via WorkOS with the creator email). It provides identity, context, and the clip list — there are no local credentials. If `post_queue` (actions `pending` and `mark`, channel `substack_clips`) or `whoami` (action `context`) isn't available, the connector isn't connected and the skill stops.
- An open browser (a Chrome profile with the Claude extension, or the Claude app's browser) signed in to your Substack (`@{{SUBSTACK_USERNAME}}`). See the run-location note above.
- **CORS must be configured on the media endpoint.** The skill fetches the clip from `media.broadbanner.com` inside the Substack composer, which requires `Access-Control-Allow-Origin: https://substack.com` on that endpoint. If missing, the skill marks the clip `failed` with `error: "media CORS not configured"` and moves on.

## Notes

- Close any browser tabs the post flow opened.
- A `failed` clip is not retried until reset to `pending` (flip its tracker's `platforms.substack.status` back to `pending` to re-release).
- Tune cadence the easy way by reinstalling with `--cadence high|medium|low`; or hand-edit this `cronExpression` to any literal 5-field cron (e.g. `0,30 8-22 * * *` to post more often; more than one minute an hour becomes staggered hourly copies) — a literal value overrides the preset. An update keeps the live task's times unless you name a schedule in that run (`--cadence`, `--text-cron`/`--clip-cron`) or ask for the spec's new times in words.
