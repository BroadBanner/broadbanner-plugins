# BroadBanner Social Media Distribution Plugin

Social **posting** toolkit for **Banner and Backbone Media** — Core tier, the
`banner_blast` entitlement. Post text/image/video notes to Substack/Bluesky/Threads and
release queued Substack notes and clips. Browser automation runs in whichever open browser
is signed in as the Substack account (any Chrome profile with the Claude extension, or the
Claude built-in browser), so a member can keep any number of Substack accounts. Every skill
checks who is signed in again right before each Post and refuses on a mismatch
(`references/account-routing.md`, `references/browser-routing.md`).

> **Live-stream scheduling moved.** `substack-schedule-live` (and Restream scheduling)
> now live in the **`broadbanner-live-production`** plugin (Substack: hosts with Creator Workspace, Creator+, and brand admins;
> Restream: brand admins), so this Core-tier plugin ships no scheduling skill.

## Skills

| Skill                      | Auth path                | What it does                                                                                                                   |
| -------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `substack-note`            | MCP connector (+ browser) | Post a text Note to Substack via browser automation, or put an image note in the member's queue. What goes to Bluesky/Threads waits for the member's OK in BannerBlast → Queue. Worker KV is SoT.             |
| `substack-video-note`      | Local-only / technique ref | Post a Substack Note with a video clip via browser automation (fetches the clip from R2 in-page). Interactively reads/updates a tracker JSON; also the **browser-technique reference** reused by `release-substack-clips`. |
| `release-substack-text`    | MCP connector (+ browser) | **Consumer (text).** Scheduled poller for web-composed text posts: calls the **BroadBanner MCP connector** (`whoami` action `context`; `post_queue` actions `pending` and `mark`, channel `substack`) — **no local creds or config** — and posts each as a Substack Note via browser automation (reuses substack-note). Substack-only; Bluesky/Threads go via the Worker queue. Single self-contained task. |
| `release-substack-clips`   | MCP connector (+ browser) | **Consumer (clips).** Scheduled poller for video clips — the MCP successor to the old `refill-clip-queue` + `drain-clip-queue` pair. Calls the connector (`whoami` action `context`; `post_queue` actions `pending` and `mark`, channel `substack_clips`) — **no local creds, config, or local queue** — and posts each clip as a Substack video Note (reuses substack-video-note's in-page R2 fetch + inject). Substack-only; caps 2/run. |

> Live-stream scheduling (`substack-schedule-live`, `restream-schedule-live`) lives in the
> sibling plugin **`broadbanner-live-production`**, not here.

**Brand accounts.** Both release skills take an explicit `account: <brand>` to release a brand's managed account
queue under your own sign-in (owner or brand admin): the handle comes from `whoami({ action: "context" }).brandAccounts`,
posts due more than 7 days ago are reported as held and never posted, and a personal `brand` run leaves out what
the brand account holds. See `references/brand-account-release.md`; the scheduled task is
`brand-account-substack-release` in `broadbanner-scheduled-tasks`.

## How it works (substack-note)

1. You tell Claude to post a note (e.g., "post this to Substack").
2. Claude confirms the text with you, then automates the browser to post it.
3. The skill ingests a tracker into the BannerBlast Distribution Worker via the Gateway BFF (`https://gateway.broadbanner.com/v1/posts`) with Substack marked `posted` and Bluesky/Threads `pending`.
4. Once the member approves the post in BannerBlast → Queue, the Worker cross-posts to Bluesky and Threads on a staggered schedule. The Worker's KV record is the system of record; no local tracker JSON is written by this skill.

## Requirements

- An authenticated Substack session in your browser (none of the skills automate login).
- The browser for the account — Claude in Chrome for most handles, the Claude built-in
  browser (Claude desktop app) for `@bannerandbackbone`. The skills read the signed-in user
  in-page and stop if it isn't the expected account; they never switch browsers. The connector-based
  release skills (`release-substack-text`, `release-substack-clips`) need nothing local,
  so their scheduled tasks can run in the cloud (see `broadbanner-scheduled-tasks`).
- The **BroadBanner MCP connector** (`mcp.broadbanner.com`) connected — the connector-based
  skills (`substack-note`, `release-substack-text`, `release-substack-clips`) get identity,
  the Substack handle, and authorized series from it; no local `broadbanner.config.json` or
  `.creds/` is required for those. (The interactive `substack-video-note` tracker path still
  reads a local tracker JSON.)

## Distribution tracker schema (substack-note request body)

The substack-note skill sends this JSON to `POST https://gateway.broadbanner.com/v1/posts` (cap-token bearer). The Worker persists it in KV — no local file is written by this skill.

```json
{
  "uuid": "<USER_ID>",
  "tracker": {
    "id": "<timestamp>_substack-note",
    "source": "substack-note",
    "created_at": "ISO 8601",
    "text": "the posted text",
    "platforms": {
      "substack": { "status": "posted", "posted_at": "ISO 8601" },
      "bluesky":  { "status": "pending" },
      "threads":  { "status": "pending" }
    }
  }
}
```

Interactively, `substack-video-note` updates an existing JSON file under `Social-Distribution/` in-place. The scheduled clip flow, however, is **`release-substack-clips`**: it pulls the creator's pending clips from Worker KV through the **MCP connector** (`post_queue`, action `pending`, channel `substack_clips` → the Gateway's `/v1/creators/pending-clips`) and marks each released via `post_queue` (action `mark`, channel `substack_clips`) — no local queue file. KV stays the SoT; the clip video is never copied locally (it's fetched from R2 in-page at post time). This MCP path replaced the old `refill-clip-queue` (producer) + `drain-clip-queue` (consumer) local-queue pair, which existed only because Cowork bash has no network.

## For the production team

This plugin is installed via Cowork. Updates are published automatically when changes are pushed to the `main` branch of the BroadBanner repo. You don't need to do anything to stay current — the plugin syncs via CI.

## Evaluation

The `substack-note` skill includes an eval suite in `skills/substack-note/evals/evals.json`. Evals require a live authenticated Substack session and must be run manually (not via parallel subagents). See the eval file for test cases and results.

## Self-contained resources

This plugin ships with all reference files it needs — no external source directories or CLI repos required (the legacy `BroadBanner/Skills/` and `BroadBanner/CLI-Assistant/` sources are retired):

- **Skill instructions** — each skill under `skills/` includes its own SKILL.md, error-handling references, and JS verification snippets
- **`references/account-routing.md`** — the shared routing text: find the open browser signed in as the account, re-check before every click, the two snippet wrappers (identical copy in every Substack plugin)
- **`references/browser-routing.md`** — how this plugin applies it, the Chrome / built-in driver table and window-size rules
- **`references/substack-composer.md`** — the shared composer rules every Substack skill follows (0.46.0, from the
  BABM browser tests of Nov 24–25, 2026): type, then `End` and a real space so a trailing URL isn't corrupted; post only
  when the editor text equals the approved text; never click Post twice and verify exactly one copy on the profile;
  Escape → Discard on an abandoned composer; article notes as **Restack with a note** (never `Undo restack`); Substack's
  own scheduler for a requested time up to ~5 days ahead; built-in browser notes

Runtime working directories (`Social-Distribution/`) remain in the host BroadBanner tree. Live show data is fetched at runtime from the BroadBanner Gateway (`https://gateway.broadbanner.com/v1/shows`, D1-backed via Service Binding to the Data Worker); the deprecated local `wix-latest.json` written by `banner-admin wix-poller` is no longer the source of truth, and skills no longer hit `data.broadbanner.com` directly.

## Development

Source of truth for skill logic is **this directory** — `Plugins/broadbanner-social-distribution/skills/<skill-name>/SKILL.md`. Edit files here directly and push to `main`. The previously-used `BroadBanner/Skills/` directory and `scripts/sync-from-source.sh` bridge are retired and the script is preserved only as a historical reference (it errors out if run).

The plugin is built from this source via GitHub Actions. The CI workflow:

1. Detects changes to skill files
2. Rebuilds the `.plugin` zip
3. Creates a GitHub release with the new version

To add a new skill to this plugin, create a new directory under `skills/` with a `SKILL.md` following the same frontmatter format.
