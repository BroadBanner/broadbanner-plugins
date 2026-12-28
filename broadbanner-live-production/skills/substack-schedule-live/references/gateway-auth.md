# Scheduling tools (MCP connector) — reference

This skill reads and writes the BroadBanner system of record **only through the
BroadBanner MCP connector** (server `broadbanner`). There is no capability
token, no `.creds/gateway.token` file, no config, no workspace mount, and no
request signing. The creator authorizes the connector once via OAuth; the
connector's scheduling tools proxy to the data plane (Gateway → Data Worker)
server-side and stamp the change_log actor for you.

The tools **fail closed**. They work for:

- an **accepted host** with **Creator Workspace**: only the shows they host (an accepted host of the show or of its
  series, not left out of that show). A pending invite, being a guest, or hosting another show of the brand isn't enough;
- a **brand admin** (their brands' shows) or **super admin** (all).

The server checks this on every call, so the list never shows more than the writes allow.

## Tools

| Tool                     | Args                                                                                     | Returns                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `live_schedule` (action `list`) | `{ states, recover?, brand?, sinceDays?, view? }`                                        | `{ generatedAt, shows: [...], _fetch: { scope, inProgress?, cfCacheStatus, age, cfRay } }` — the `GET /v1/shows` envelope verbatim, served fresh each call (Data-Worker KV + CF edge cache bypassed server-side). |
| `live_schedule` (action `set_schedule`) | `{ showId, schedule_state?, substack_livestream_url?, restream_stream_key?, expectState?, expectUpdatedAt?, reclaimStale? }` | `{ ok, changed, updated: { updated_at } }`                         |
| `live_schedule` (action `set_cohost_invite`) | `{ showId, contributorId, junction: "hosts"\|"guests", cohostInviteUrl: string\|null, expectLivestreamUrl? }`  | `{ ok, changed }`                                                  |

`changed: false` is success — the row already matched what you sent.

### `live_schedule` (action `list`)

Replaces the old `curl .../shows?fresh=1&_cb=...` snapshot read plus its
temp-file/header-dump machinery. Each call is authoritative (no local file to go
stale). The per-show schema is unchanged: `hasLiveScheduled` (wire name for the
D1 `schedule_state` column), `substackLivestreamUrl`, nested
`hosts[]`/`guests[]`/`primaryHost`. `updatedAt` is when the show last changed. Shows in
`substack_scheduling` are left out unless you pass `recover: true`; upcoming ones are counted in
`_fetch.inProgress { shows, recoverableAt? }`. Stream keys are never returned: each show has
`hasRestreamKey` and `restreamKeyTail`, and `restreamKey` is masked (`••••a1b2`). Use `_fetch.cfCacheStatus` / `_fetch.age` /
`_fetch.cfRay` for the freshness-gate abort diagnostic (see SKILL.md Step 0).

### `live_schedule` (action `set_schedule`)

Replaces `PATCH /v1/shows/:id`. Partial update — omitted fields are left alone.
Fields (snake_case):

| Field                       | Type             | Notes                                              |
| --------------------------- | ---------------- | -------------------------------------------------- |
| `schedule_state`            | enum             | `"unscheduled" \| "title_customized" \| "substack_scheduling" \| "substack_scheduled" \| "live" \| "completed"` (verbose vocabulary since migration 0016) |
| `substack_livestream_url`   | string \| null   | Public Substack live URL (renamed from `livestream_link` in 0016) |
| `restream_stream_key`       | string \| null   | Stream key captured from Substack                  |

A host may set `title_customized`, `substack_scheduling` and `substack_scheduled` only.

**Conditions** (`one-live-per-show.md`): `expectState` writes only if the show is in that state; `expectUpdatedAt`
only if nobody has written since that reply; `reclaimStale: true` takes over a show left in `substack_scheduling`
for over 30 minutes. If one doesn't hold, nothing is written and the error is `schedule_state_conflict`.

The pre-0016 columns `substack_live_url` / `livestream_link` are retired —
senders MUST use `substack_livestream_url`. A bad field name returns an
`invalid_field`-class error.

### `live_schedule` (action `set_cohost_invite`)

Replaces `PATCH /v1/shows/:id/{hosts,guests}/:contributor_id`. Sets a single
field, `cohost_invite_url`. Pass `cohostInviteUrl: null` to clear it (the
`accepted` case) or a string to set it (the `pending` case). To preserve a prior
value, simply do not call the tool for that cohost. `expectLivestreamUrl` writes only if the show's live link is
still the one you saved.

## Actor / publication — set automatically

The tools stamp the change_log actor (and, for restream, the publication)
server-side. Skills never set `X-Actor` or `X-Publication` — there is no header
to build, because there is no HTTP call from the skill.

## Retry / failure policy

- **Transient / `5xx` / network** on a write tool → retry the tool call, up to
  3×, brief backoff (500 ms → 1 s → 2 s). No re-signing, no timestamps.
- **Authorization error** → **stop** and give the tool's own message: it says
  whether the plan, the role or hosting this show is missing. There is no fallback.
- **`schedule_state_conflict`** → another run has this show. Don't retry; follow
  `one-live-per-show.md`.
- **Request-shape error** (`invalid_field`, `not_found` on a show) → fail loud
  for that show; retry can't fix a bad request. Continue to the next show.
- **Junction `not_found`** on `live_schedule` (action `set_cohost_invite`) → the cohost's junction
  row hasn't been mirrored yet by the reconcile cron. Skip that one cohost,
  continue; a re-run after the next reconcile cycle succeeds.

## Decisions

- Connector-only — no `.creds` token, no HMAC, no direct `gateway`/`data`
  hostname call under any circumstance.
- Authorization rides on the creator's OAuth connector session, not a
  workspace file.
- The actor (and publication) are stamped by the tools; skills don't set them.
- `changed: false` is success.
