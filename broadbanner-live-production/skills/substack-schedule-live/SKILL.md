---
name: substack-schedule-live
description: "Schedule a Substack live stream from BroadBanner show data. Use when the user says 'schedule the lives', 'schedule substack streams', or 'set up the live streams' for upcoming shows. Reads show data via the BroadBanner MCP connector, automates the Substack 'Go live with stream key' modal via browser, invites co-hosts, captures stream credentials, and writes them back to D1. Connector-only (OAuth). For hosts with Creator Workspace (the shows they host) and brand admins."
metadata:
  requiresTool: creator_workspace
---

# Substack Schedule Live

Schedule upcoming podcast live streams on Substack using show data from the **BroadBanner MCP connector** (server `broadbanner`). The connector's scheduling tools serve fresh show data and accept managed-field writes, proxying to the data plane server-side — this skill never talks to `gateway.broadbanner.com` or `data.broadbanner.com` directly, and holds no credentials of its own. It automates the "Go live with stream key" modal in the Substack publisher dashboard, fills in the title and schedule, invites co-hosts, captures the generated stream URL and stream key, and writes the results back to D1 via the connector tools.

This skill authenticates **only through the MCP connector**, which the creator has authorized via OAuth — there is no token file, no config file, no mount, and no request signing. The connector's scheduling tools fail closed. They work for **accepted hosts with Creator Workspace** (only the shows they host), **brand admins** (their brands' shows) and super admins. An invite that is still pending, or being a guest, isn't enough. If a tool call is refused, stop and report — there is no direct-API fallback to route around it.

## Scheduling tools (MCP connector `broadbanner`)

All data access goes through these tools — there is no `curl`, no `API_BASE`, no auth header, no local file:

| Tool                     | Args                                                                                     | Replaces                                                                                                                                              |
| ------------------------ | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `live_schedule` (action `list`) | `{ states: ["title_customized"] }`                                                       | `GET /v1/shows` **filtered server-side** to those states. Returns `{ generatedAt, shows: [...matching], _fetch: { scope, inProgress?, cfCacheStatus, totalShows, returnedShows, age, cfRay } }`, served fresh each call. **Always pass `states`** — the unfiltered org-wide snapshot is ~600 KB and overflows the tool-result cap. |
| `live_schedule` (action `set_schedule`) | `{ showId, schedule_state?, substack_livestream_url?, restream_stream_key?, expectState?, expectUpdatedAt?, reclaimStale? }` | `PATCH /v1/shows/:id`. Returns `{ ok, changed, updated: { updated_at } }`.                                                                                                    |
| `live_schedule` (action `set_cohost_invite`) | `{ showId, contributorId, junction: "hosts"\|"guests", cohostInviteUrl: string\|null, expectLivestreamUrl? }`  | `PATCH /v1/shows/:id/{hosts,guests}/:contributor_id`. Returns `{ ok, changed }`.                                                                     |

`changed: false` is success — the row already matched what you sent. The tools stamp the change_log actor server-side; the skill never sets it. On a transient/`5xx` tool error, retry the call (up to 3×, brief backoff). On an authorization error, stop and give the tool's own message. An error of `schedule_state_conflict` means another run has this show: see `references/one-live-per-show.md`. See `references/gateway-auth.md` for the full tool reference.

## Prerequisites

- An open browser (a Chrome profile with the Claude extension, or the Claude app's browser) must be signed in to Substack as you, an admin of each show's publication (Substack's own rule: a host who isn't one can't schedule there). Step 0.5 finds it (`../../references/account-routing.md`). The skill is written in Chrome tool terms; in the built-in browser use the driver table in `../../references/browser-routing.md` §3.
- The BroadBanner MCP connector (server `broadbanner`) must be connected, on an account that can schedule: an accepted host with Creator Workspace, a brand admin or a super admin. If hosting was added recently and the tools are missing, reconnect the connector. No token file, config, or workspace mount is required.
- D1 must contain shows with `hasLiveScheduled === "title_customized"` — surfaced by `live_schedule` (action `list`) in Step 0.

## Tool reliability and technical notes

Read `references/technical-notes.md` if a browser tool misbehaves (which tool to use for which step) or for the background on the modal, stream keys and write-back.

## Timezone handling (CRITICAL — read before Step 4)

The snapshot provides two scheduling-related fields per show:

| Field                 | Meaning                                                             | Example                                  |
| --------------------- | ------------------------------------------------------------------- | ---------------------------------------- |
| `scheduledStart`      | UTC ISO timestamp. Source of truth.                                 | `2026-04-14T17:00:00.000Z`               |
| `scheduledStartLocal` | Wall-clock time in the **show's** `localTimeZone` (NOT the user's). | `2026-04-14T13:00:00` (America/New_York) |
| `localTimeZone`       | The show's stored timezone (often `America/New_York`).              | `America/New_York`                       |

Substack's "Schedule for a future date" input is `type="datetime-local"` — the browser interprets the value as wall-clock time **in the browser's timezone**. The browser may be your machine's (typically `America/Chicago`) or a cloud environment's (often UTC) — either way, convert against it; the show's stored `localTimeZone` is usually `America/New_York`. Feeding `scheduledStartLocal` straight in records the show at the wrong wall-clock time.

> **The conversion target is the BROWSER's timezone — not the bash environment's.** In a scheduled/Cowork run, this skill's shell executes in a sandbox whose `TZ` is often **UTC**, while the browser runs elsewhere — your Chrome, or a cloud environment's browser that may itself be in UTC. So `new Date(utc).getHours()` in bash (which reads the *shell's* ambient zone) produces a value that is wrong by the full UTC offset (5–6h), not just the 1-hour ET↔CT case. **Never rely on the shell's ambient timezone.** Resolve the browser's IANA zone explicitly and convert against it.

**Resolve the browser timezone (`BROWSER_TZ`) once, before computing any datetime.** Resolve it as soon as a browser is connected — the `Intl` eval is environment-level (works on any open tab; no Substack navigation needed). If you present the Step 0 eligible-show preview *before* a browser is connected, defer the local-time columns until a browser is available, or ask the user. Re-confirm at Step 4 if in doubt. Resolution order:

1. **Browser eval (authoritative).** With any tab active:
   `javascript_tool` → `Intl.DateTimeFormat().resolvedOptions().timeZone` (e.g. `"America/Chicago"`). Use that as `BROWSER_TZ`.
2. **If `javascript_tool` is blocked:** in an attended run, ask the user "What timezone is your browser set to?" and accept an IANA name (e.g. `America/Chicago`). In an **unattended scheduled run**, never ask — stop and report that the browser timezone couldn't be resolved; nothing is scheduled.

Do **not** fall back to the shell's own timezone — that is the bug this replaces.

**Then convert `scheduledStart` (UTC) → `BROWSER_TZ` wall-clock**, passing the zone explicitly so the result is independent of the shell's ambient `TZ`:

```bash
# SCHEDULED_START_UTC = the show's scheduledStart field; BROWSER_TZ resolved above.
SCHEDULED_START_UTC="2026-04-14T17:00:00.000Z"
BROWSER_TZ="America/Chicago"

DATETIME_LOCAL=$(SS="$SCHEDULED_START_UTC" BTZ="$BROWSER_TZ" node -e '
  const d = new Date(process.env.SS), tz = process.env.BTZ;
  if (!tz || isNaN(d.getTime())) { console.error("bad SCHEDULED_START_UTC/BROWSER_TZ"); process.exit(2); }
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(d).map(x => [x.type, x.value]));
  const hh = p.hour === "24" ? "00" : p.hour;  // Intl emits 24 for midnight in some envs
  console.log(`${p.year}-${p.month}-${p.day}T${hh}:${p.minute}`);
')
# e.g. "2026-04-14T12:00" for BROWSER_TZ=America/Chicago (1:00 PM ET → 12:00 PM CT)
[ -z "$DATETIME_LOCAL" ] && { echo "TZ conversion failed — do not proceed to fill the form" >&2; exit 1; }

LOCAL_DATE="${DATETIME_LOCAL%T*}"   # "2026-04-14"
LOCAL_TIME="${DATETIME_LOCAL#*T}"   # "12:00"

# TZ abbreviation for the user-facing summary — also computed in BROWSER_TZ:
MACHINE_TZ_ABBR=$(BTZ="$BROWSER_TZ" node -e "
  console.log(new Intl.DateTimeFormat('en-US', { timeZone: process.env.BTZ, timeZoneName: 'short' })
    .formatToParts(new Date()).find(p => p.type === 'timeZoneName').value);
")  # e.g. "CDT" / "CST"
```

Use `DATETIME_LOCAL` (the `BROWSER_TZ`-converted value) — **never `scheduledStartLocal`**, **never an ambient-`getHours()` value** — for the datetime-local input in Step 4e.

When you report the show list to the user (Step 0) and the final summary (Step 11), display both the machine-local time (what was actually scheduled) and, when it differs, the show's stored timezone wall-clock — so the user can sanity-check the conversion at a glance.

## Step-by-step workflow

### Step 0 preflight: Entitlement/authority check (no call)

If this connector has `live_schedule` and its `action` list includes `list`, `set_schedule` and
`set_cohost_invite`, carry on: the plan or role allows it. Which shows is decided by Step 0's list.
If the tool or one of the actions is missing, or a call returns `Invalid option … at action`, stop before any browser work with:
"⚠️ Live scheduling needs Creator Workspace, or a brand admin role. If you have it, reconnect the BroadBanner connector and try again. Nothing was scheduled."
On a 403 say the tool's own message instead. Don't call `whoami` just to check.

### Step 0: Fetch show data and run the freshness gate

This skill is connector-only — there is no project to discover, no credential file to read, and no workspace mount. All show data comes from `live_schedule` (action `list`).

**Call `live_schedule({ action: "list", states: ["title_customized"] })`.** Passing `states` is required — it filters server-side to the shows ready to schedule so the result stays small (the unfiltered snapshot overflows the tool-result cap). It returns:

```
{ generatedAt, shows: [...], _fetch: { scope, inProgress?, cfCacheStatus, age, cfRay } }
```

`_fetch.scope` is `hosted` (only shows you're an accepted host of) or `brand` (your brands' shows). `_fetch.inProgress` counts upcoming shows that are being scheduled now and were left out: `{ shows, recoverableAt? }`.

Each call is served fresh — the Data-Worker KV cache and CF edge cache are bypassed server-side, so a successful call is authoritative. The per-show schema is unchanged (`hasLiveScheduled`, `substackLivestreamUrl`, nested `hosts[]`/`guests[]`/`primaryHost`), except that stream keys are never returned: use `hasRestreamKey` / `restreamKeyTail`; `restreamKey` is masked (`••••a1b2`). `hasLiveScheduled` is the wire name for the D1 `schedule_state` column (verbose vocabulary since migration 0016). The reply is the slim view: shows that started more than 2 days ago are left out (counted in `_fetch.olderOmitted`), and each show carries only the fields this skill reads. For a backfill of older shows pass `sinceDays`; pass `view: "full"` only if a field you need is missing.

**Verify the snapshot is actually fresh — retry, then abort.** Check the top-level `generatedAt` on the returned envelope. Because the origin stamps `generatedAt` at build time (`new Date()` in `build.ts`), a fresh rebuild is **always** ~0s old — so an age older than ~10 minutes means the read didn't reach a live origin: either the Data-Worker KV cache or the CF edge cache served a stale blob. An old `generatedAt` is **never** "D1 reconcile lag" — a live rebuild reads current D1 and re-stamps `generatedAt`, so reconcile state cannot manifest as an old age.

A single stale read must **not** abort the run. The cache bypass is honored intermittently — incident 2026-06-08: one read came back ~8h stale and a manual retry seconds later was current (age ~2s); had the gate hard-aborted on the first read it would have silently skipped a real `title_customized` show due that night. So retry with exponential backoff and only abort if it is *still* stale after exhausting attempts:

1. Call `live_schedule({ action: "list", states: ["title_customized"] })`.
2. Compute `age = (Date.now() - Date.parse(generatedAt)) / 1000`. If `age <= 600`, the snapshot is fresh — **break and proceed**.
3. If stale (or the call errored transiently), back off `2s, 4s, 8s, …` capped at **30s**, then retry.
4. Give up after **5** total attempts. On abort, report the last `generatedAt`, the computed age, and `_fetch.cfCacheStatus` (`HIT` = CF edge cache served a cached body; `MISS`/`BYPASS`/`DYNAMIC` = the staleness is upstream in the Data-Worker KV cache). `_fetch.cfRay` pinpoints the request in Cloudflare logs.

Because the tool has no local file to leave behind, a failed or malformed read simply throws and is retried — the "stale leftover file" and false "reconcile-lag" abort classes from the old curl+temp-file design are impossible here. Only **persistent** staleness across all 5 attempts aborts the run — and the abort diagnostic (`_fetch.cfCacheStatus`) points at the real culprit (KV vs CF edge), never a phantom reconcile fault.

After the freshness gate confirms the snapshot is current, filter the `shows` array for entries where `hasLiveScheduled === "title_customized"`. If none are found (and the recovery pass below finds nothing either), stop with the line that fits:

- `_fetch.inProgress` is there and `recoverableAt` is in the future: "{n} show(s) being scheduled now, or a run stopped partway. Try again after {recoverableAt in the user's timezone}."
- it is there and that time has passed: "{n} show(s) left partway by an earlier run. Run this again to recover them." With no `recoverableAt`: "…Try again in 30 minutes."
- `scope` is `hosted`: "You're not an accepted host of any show that's ready." An invite that hasn't been accepted doesn't count, and a show needs its title set.
- otherwise: "No shows ready to schedule".

#### Recovery pass: shows a previous run left in `substack_scheduling`

A run that stopped mid-show (for example while the stream key was still masked) leaves the show in `substack_scheduling`, which the `title_customized` read never returns. Also call `live_schedule({ action: "list", states: ["substack_scheduling"], recover: true })` and keep the shows whose `scheduledStart` is in the future (**not** the 7-day horizon below: these were already chosen once; list past ones with `pastDated`). Another run may be working on one right now, so **take it over first**, after Step 0.5:

```
live_schedule({ action: "set_schedule", showId, schedule_state: "substack_scheduling", reclaimStale: true })
```

It succeeds only when nobody has touched the show for 30 minutes. `schedule_state_conflict` → leave the show alone and report "being scheduled now; the next run will check it". On success keep `updated.updated_at` as `CLAIM` (Step 1) and run the Step 2 pre-check:

- **Live found on Substack** and `hasRestreamKey` is false → recover the key from the scheduled list (`references/stream-key-reveal.md`, "Recovering the key"). Don't schedule it again.
- **Live found** and `hasRestreamKey` is true → `live_schedule({ action: "set_schedule", showId, schedule_state: "substack_scheduled", expectUpdatedAt: CLAIM })`.
- **No live found** → schedule it normally from Step 3 (the earlier run never created it).

Unattended runs do this too; it only reads Substack and writes this show's own fields.

#### Scheduling-horizon filter (default 7 days, overrideable)

After the `hasLiveScheduled === "title_customized"` filter, apply a **scheduling-horizon filter** to keep upcoming-week shows from being scheduled too far in advance — clutter on the Substack publisher dashboard is the operator's stated concern. By default this skill only schedules shows whose `scheduledStart` (UTC ISO) is within the next **7 days from now**:

```bash
# Default horizon — overridable via SCHEDULE_HORIZON_DAYS env var or user instruction
HORIZON_DAYS="${SCHEDULE_HORIZON_DAYS:-7}"

# Compute the cutoff in ISO-8601 UTC. Anything with scheduledStart > NOW + horizon is excluded.
HORIZON_CUTOFF=$(node -e "
  const days = Number(process.env.HORIZON_DAYS) || 7;
  const cutoff = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  console.log(cutoff.toISOString());
" HORIZON_DAYS="$HORIZON_DAYS")
```

Apply the filter to the `hasLiveScheduled === "title_customized"` set:

```javascript
const nowMs = Date.now();
const cutoffMs = Date.parse(HORIZON_CUTOFF);
const eligible = readyShows.filter((s) => {
  const t = Date.parse(s.scheduledStart);
  // LOWER BOUND (required): never schedule a show whose start is already in the
  // past. Stale rows that never advanced off `title_customized` (e.g. an episode
  // 2 weeks ago) would otherwise read as eligible and be scheduled INTO THE PAST.
  // Upper bound is the horizon cutoff. Past-dated rows are skipped, not scheduled.
  return t >= nowMs && t <= cutoffMs;
});

// Surface any past-dated stale rows so the operator can reconcile/advance them —
// they will keep tripping every run until fixed. Report them separately from the
// horizon-deferred (future) shows below.
const pastDated = readyShows.filter((s) => Date.parse(s.scheduledStart) < nowMs);
```

Shows whose `scheduledStart` is past the cutoff are **deferred** — they remain `hasLiveScheduled === "title_customized"` in D1 and will be picked up on a future run once they fall inside the window. Do NOT write anything to "defer" them; the state is correct as-is.

**Overriding the window for backfills.** The default exists to keep the platform tidy. Override it when the user explicitly asks for a wider sweep — common phrases include:

- "schedule all ready shows", "ignore the window", "backfill", "no horizon", "all of them"
- An explicit number: "schedule the next 14 days", "30-day window", "60 days out"
- `--days N` / `--all` style flags if invoked programmatically

When overriding, set `HORIZON_DAYS` to the requested value, or set it to `999999` (effectively "all") if the user says "all" or "no window". Always confirm the override in the Step 0 confirmation prompt so the operator sees what window they're actually using.

When presenting the list to the user (below), mention any shows that were deferred by the horizon filter so the operator knows what was _not_ scheduled in this run:

```
Filtered by 7-day horizon — deferred {M} show(s) scheduled >7d out:
  - {showTitle} ({scheduledStart in machine TZ}) — will be picked up on a later run
```

Also flag any **past-dated** stale rows (`pastDated`, from the lower-bound guard) so the operator can reconcile/advance them — these were NOT scheduled and will keep tripping every run until fixed in D1:

```
⚠️ Skipped {K} past-dated show(s) still at title_customized (their start is in the past — not scheduled):
  - {showTitle} ({scheduledStart in machine TZ}, {N} days ago) — reconcile or advance the schedule_state in D1
```

Present the list of ready shows to the user for confirmation. **Display the machine-local time** (computed per the recipe in "Timezone handling" above) so the user can verify what will actually be entered into Substack. Surface the show's stored timezone only when it differs from the machine TZ — that's the case where the conversion is meaningful and worth eyeballing.

```
Found {N} show(s) ready to schedule (machine TZ: {MACHINE_TZ_ABBR}):

1. {showTitle} — {LOCAL_DATE} at {LOCAL_TIME} {MACHINE_TZ_ABBR}
   {if localTimeZone differs from machine TZ:
     Show-stored: {scheduledStartLocal} ({localTimeZone}) — will be entered as {LOCAL_DATE}T{LOCAL_TIME}
   }
   Publication: {brand}
   Primary host: {primaryHost.name}
   Co-hosts: {hosts + guests names}

Proceed with scheduling all?
```

A host sees only the shows they host. Brand-admin scheduling is production support: the operator can schedule for themselves as primary host and for another user as primary host, across multiple publications, all from one Substack account. Which browser holds that account is decided in Step 0.5 (`../../references/account-routing.md`), never by whichever profile happens to be selected.

### Step 0.5: Find the browser signed in as you (before marking anything)

Read `../../references/account-routing.md` and follow §2–§4 with:
- **target handle** = `substackHandle` from `whoami` (action `context`) with **no** `brand` (your own Substack account: the
  one that schedules lives today, and the primary host the modal offers);
- **publications** = the host of every eligible show's `substackLiveUrl`; each must match an `adminOf` entry
  (`account-routing.md` §1: `<subdomain>.substack.com` or the publication's custom domain, `www.` ignored).

Chrome profiles are probed first (this skill is written for Chrome). A show whose publication isn't in `adminOf` is
skipped and listed in the report (`not an admin of {publication} as @{handle}`); nothing is marked for it. No browser
signed in as the handle → attended: stop with §4's line; unattended: one line, mark nothing, stop. Never switch
Substack accounts or sign out.

Every per-show tab below (Steps 2a, 3, 10) is opened **in the matched browser**: Chrome → `select_browser` the matched
`deviceId` first, then `tabs_create_mcp`.

### Step 1: Claim the show

Two hosts can run this for the same show. Only one may create the live: a second one e-mails every subscriber twice. So claim the show before anything else (a show taken over in the Recovery pass is already claimed; skip this step for it):

```
live_schedule({ action: "set_schedule", showId: <show.id>, schedule_state: "substack_scheduling", expectState: "title_customized" })
```

**Keep `updated.updated_at` from the reply as `CLAIM`.** Every later `set_schedule` for this show sends the latest one as `expectUpdatedAt` and replaces it with the new value from its reply. `references/one-live-per-show.md` has the whole rule, including what to do on each conflict.

On `schedule_state_conflict`: create nothing, go to the next show and report "being scheduled by someone else". If this was a retry of a claim whose reply was lost, the claim may be your own: report "already being scheduled; the next run will check it". On a transient tool error, retry the call; on an authorization error, stop (see Error handling). The tool stamps the change_log actor server-side (the creator's identity, or `skill:substack-schedule-live`); the skill never sets it.

Note: the D1 column is named `schedule_state`; the read side surfaces it on the wire as `hasLiveScheduled` for backward compat with consumers that read the legacy field name. Values use the verbose vocabulary established in migration 0016: `unscheduled`, `title_customized`, `substack_scheduling`, `substack_scheduled`, `live`, `completed`. The pre-0016 set (`pending`/`ready`/`in_progress`/`scheduled`) is no longer accepted — the CHECK constraint will reject it.

### Step 2: Pre-check for existing scheduled live

Before opening the scheduling modal, verify that a live stream with the same title hasn't already been scheduled on Substack. This catches cases where a previous run partially completed (e.g., the live was created but the state wasn't updated) or where someone scheduled the live manually.

#### 2a: Navigate to scheduled lives page

Create a **new tab** via `tabs_create_mcp` and navigate to the publication's scheduled lives page. Derive the URL from the show's `substackLiveUrl` by replacing the path:

- For `sickofthis.substack.com` → `https://sickofthis.substack.com/publish/live-videos/scheduled`
- For `bannerandbackbone.com` → `https://bannerandbackbone.com/publish/live-videos/scheduled`
- General pattern: `https://{publication_domain}/publish/live-videos/scheduled`

Wait 3 seconds for the page to load.

#### 2b: Check for matching title

Use `read_page` (or `get_page_text`) to read the scheduled lives listing. Look for a live stream entry whose title matches the show's expected title (case-insensitive comparison).

```
read_page: filter=all
→ Search page content for the show title
```

#### 2c: Decide whether to proceed

- **If a matching title is found and the show has no saved key (`hasRestreamKey` false):** recover the key from this page's "Stream key and invites" dialog (`references/stream-key-reveal.md`, "Recovering the key"), which also sets `substack_scheduled`. Then move to the next show.
- **If a matching title is found and `hasRestreamKey` is true:** This show is already scheduled on Substack. Call `live_schedule` (action `set_schedule`) to set `schedule_state = "substack_scheduled"` (do NOT include `substack_livestream_url` or `restream_stream_key` — we don't have fresh values from Substack, and the tool leaves omitted fields alone so existing values are preserved):

  ```
  live_schedule({ action: "set_schedule", showId: <show.id>, schedule_state: "substack_scheduled", expectUpdatedAt: CLAIM })
  ```

  Close the tab via `tabs_close_mcp`. Log the skip reason and move to the next show (Step 9).

- **If no matching title is found:** Close the pre-check tab via `tabs_close_mcp` and proceed to Step 3 to schedule normally.

### Step 3: Open browser and navigate to scheduling modal

Create a **new tab** via `tabs_create_mcp` for each scheduling session. Do NOT reuse existing tabs — extension state can carry over and cause interference.

Navigate to the show's `substackLiveUrl`:

```
navigate: {show.substackLiveUrl}
```

Wait 3 seconds for the page to load. Verify the modal loaded via `read_page`:

```
read_page: filter=interactive
```

Look for the dialog element containing `"Enter a title..."` textbox. If the modal is not visible, the URL should have triggered it — look for the modal or try clicking a "Go live" button on the page. If a login prompt appears instead, stop and tell the user to log in manually.

**IMPORTANT:** Substack renders TWO dialog elements in the DOM. The first (lower ref numbers) is the main "Go live" modal. The second (higher ref numbers) appears when the co-host invitation modal opens. When using `find`, it may return duplicate results from both dialogs — always use the **second/higher-numbered ref** for form inputs, or use `read_page` with `ref_id` to scope to the correct dialog.

### Step 4: Fill in the "Go live with stream key" modal

Fill fields in this order: **title → co-hosts toggle → schedule toggle → date/time**. Setting the date/time last avoids extension interference that can occur when the datetime-local input is modified.

#### 4a: Enter the title

Use `find` to locate the title input, then `form_input` to set it:

```
find: "title input Enter a title"
→ Use the higher-numbered ref (second dialog)

form_input: ref=<title_ref>, value="<SHOW_TITLE>"
```

#### 4b: Confirm "This video is for..." setting

Leave set to "Everyone" (the default). Only change if the show data explicitly specifies a different audience tier. Verify via `read_page` that the "everyone" radio is checked.

#### 4c: Select the primary host

The show's `primaryHost` object identifies who should be selected in the "The person going live is..." dropdown. This dropdown is a standard HTML `<select>` element with `<option>` children.

**If `primaryHost` is `null`:** skip this step. Leave the dropdown at its default value.

**If `primaryHost` is present:** use `read_page` to check the current selection. The dropdown options include display names like "Nick Paro", "Beth Cruz", "Banner & Backbone Media". If the current selection doesn't match `primaryHost.name`, use `form_input` on the `<select>` ref:

```
form_input: ref=<select_ref>, value="<primaryHost.name>"
```

The `form_input` tool can set a `<select>` by option text or value. Use the display name for matching.

If no exact match, try a case-insensitive partial match. If still no match, leave the default and note it in the report.

#### 4d: Enable "Invite co-hosts"

Use `find` to locate the "Invite co-hosts" toggle, then click it. After enabling, the main button should change from "Generate stream key" to "Continue". Verify via `read_page`.

```
find: "Invite co-hosts toggle"
→ Click the toggle ref

read_page: ref_id=<dialog_ref>
→ Confirm button text is now "Continue"
```

#### 4e: Enable "Schedule for a future date" and set date/time

**Do this LAST** to avoid extension interference with the datetime-local input.

Use `find` to locate the schedule toggle and click it. Wait 1 second for the datetime-local input to appear.

The date/time input is `type="datetime-local"` and accepts ISO format directly via `form_input`:

```
find: "Schedule for a future date toggle"
→ Click the toggle ref (use higher-numbered ref if duplicates)

find: "datetime-local input"
→ Returns the datetime input ref

form_input: ref=<datetime_ref>, value="<DATETIME_LOCAL>"
```

`DATETIME_LOCAL` is the **`BROWSER_TZ` wall-clock** value computed in "Timezone handling" above (e.g., `2026-04-14T12:00` for `BROWSER_TZ=America/Chicago` on a 1:00 PM ET show). It is converted against the browser's resolved zone, NOT the shell's ambient `TZ`. **Do NOT** use `scheduledStartLocal` directly (it's in the show's stored TZ) and **do NOT** use any value produced by `new Date(...).getHours()` in the shell (in a sandbox the shell is often UTC, drifting the schedule by the full offset). Both bugs put the stream at the wrong hour.

**Do NOT use the calendar picker.** It opens a complex date/time widget that is difficult to automate and can change other modal fields when clicked. Always use `form_input` with ISO format.

#### 4f: Leave Delivery checkboxes checked

Both delivery notification checkboxes should remain checked (they are checked by default):

- "Notify my subscribers via email to add this live video to their calendars" (only appears when schedule is enabled)
- "Notify my subscribers via email when my live video starts"

#### 4g: Click "Continue"

The button should read "Continue" (because co-hosts toggle is ON). Re-check first (`../../references/account-routing.md` §5: re-select the matched profile, run the signed-in snippet in this tab; it must still match the handle with this publication in `adminOf`, else close the tab, leave the show for the Recovery pass and report it). If the button reads "Generate stream key" or "Schedule stream" instead (no co-hosts), this click creates the live: **renew the claim first** (`references/one-live-per-show.md`). Then click it to advance to the co-host invitation modal. If `left_click` is blocked by extension interference, ask the user to click the button (that reference has the wording when the click creates the live).

Wait 2 seconds for the "Invite co-hosts" modal to appear.

### Step 5: Invite co-hosts

The "Invite co-hosts" modal (second dialog) has a search field and displays matching Substack users with checkboxes.

#### 5a: Build the co-host list

Combine all entries from `hosts` and `guests` arrays. The `primaryHost` has already been separated from the `hosts` array in the snapshot (D1 stores them in distinct tables — `series.primary_host_id` for the primary, junction rows in `show_hosts` for the cohosts), so no additional filtering is needed — every person in these arrays is a co-host to invite.

#### 5b: Search for each co-host

For each co-host, use the `substackUsername` field from their record. This is a clean username (no `@` prefix) normalized by the Data Worker reconcile cron when it mirrors Wix into D1:

```
find: "Search input" (in the co-host dialog)
form_input: ref=<search_ref>, value="<substackUsername>"
```

If `substackUsername` is null, fall back to searching by `name`.

Wait 2–3 seconds for Substack to return search results.

#### 5c: Verify and select each co-host

Use `read_page` scoped to the co-host dialog to verify results:

```
read_page: ref_id=<cohost_dialog_ref>
```

The result will show the user's display name, `@handle`, and a checkbox element. **The checkbox is a `<button type="button">` element, NOT a standard `<input type="checkbox">`**. This means:

- `form_input` CANNOT toggle it (it only works on standard form inputs)
- `left_click` with the checkbox ref is needed
- If `left_click` is blocked, ask the user to click the checkbox

After selection, the bottom button should change from "Generate stream key" to "Invite {N} co-host(s) and generate stream key".

Clear the search field before the next co-host (if any).

If no results appear, try alternative search terms (full name). If still no results after 2 attempts, skip this person and note the failure.

#### 5d: Confirm and generate stream key

After all co-hosts are selected, verify the button text via `read_page`:

```
read_page: ref_id=<cohost_dialog_ref>
→ Look for button with text "Invite N co-host(s) and generate stream key"
```

Re-check (`../../references/account-routing.md` §5) as in 4g, then **renew the claim** right before the click, because this click creates the live:

```
live_schedule({ action: "set_schedule", showId: <show.id>, schedule_state: "substack_scheduling", expectUpdatedAt: CLAIM })
```

`schedule_state_conflict` → close the tab, create nothing, report it. On success replace `CLAIM` and click the button at once. If `left_click` is blocked, a person has to click: follow "When a person must click" in `references/one-live-per-show.md` (ask if they're ready, renew after their yes, then ask for the click). Wait 3–5 seconds for Substack to generate the stream credentials.

### Step 6: Capture stream credentials

After the stream key is generated, the co-host dialog transforms into a confirmation screen.

> **The stream key is masked until you press Show / Reveal (Substack change, 2026-11).** The Stream key box holds a row of bullets (`••••…`) until its **Show** (or **Reveal**) control is clicked; only then does it hold the real key. Read and follow `references/stream-key-reveal.md` for this step: it reveals the key with one bounded call (≤10 s, no endless waiting), reads the key only from the dialog titled for THIS show (an old dialog left open once gave one show another show's key, 2026-11-30), refuses a key another show already has, and **never saves a masked value** — if the key stays masked, the show keeps `substack_scheduling`, gets no `restream_stream_key`, and the next run recovers it. The same steps work in Chrome and in the Claude built-in browser.

Use `read_page` to capture the link and Server URL — this is the **most reliable method** and does not depend on screenshots or JS:

```
read_page: ref_id=<cohost_dialog_ref>
```

The dialog will contain:

- A heading confirming the show is scheduled (e.g., `"Show Title" is scheduled`)
- **Link to stream** — a textbox with the public stream URL (e.g., `https://open.substack.com/live-stream/NNNNN`)
- **Server URL** — a textbox with the RTMP URL (e.g., `rtmp://global-live.mux.com:5222/app`)
- **Stream key** — a textbox that shows bullets until revealed; after Show/Reveal it holds a UUID (e.g., `00000000-0000-4000-8000-000000000000`). Take it from the reveal snippet, not from a `read_page` taken before the reveal.

Identify each value by its label (`generic` elements with text "Link to stream", "Server URL", "Stream key") and the adjacent `textbox` element's value.

Store the **Link to stream** as `substackLivestreamUrl` and the revealed **Stream key** (only when the snippet returned `ok: true`) as `restreamKey` for the D1 write. The stream key is a secret: pass it only to `live_schedule` (action `set_schedule`), never print it, write it to a file or put it in another tool call. Show it as `••••` + its last 4 characters (see `../../references/redaction.md`).

### Step 7: Capture cohost invite links

After stream credentials are confirmed, construct the cohost invite URL for this show and scrape each cohost's unique invite link from the Substack publisher dashboard.

#### 7a: Construct the cohost invite URL

Build the URL programmatically using the template from `URL_POSTFIX.yml` (`cohost-invite-links`):

```
Template: {SUBSTACK_BASE_URL}/publish/home?action=setup-live-stream&stream_id={STREAM_ID}
```

Extract the two values from existing show fields:

```javascript
// STREAM_ID — numeric suffix of the substackLivestreamUrl
// e.g. "https://open.substack.com/live-stream/162076" → "162076"
const streamId = show.substackLivestreamUrl.split("/live-stream/")[1];

// SUBSTACK_BASE_URL — origin of the substackLiveUrl
// e.g. "https://sickofthis.substack.com/publish/home?..." → "https://sickofthis.substack.com"
const substackBaseUrl = new URL(show.substackLiveUrl).origin;

const cohostInviteUrl = `${substackBaseUrl}/publish/home?action=setup-live-stream&stream_id=${streamId}`;
```

If `javascript_tool` is available, run this snippet directly and capture `cohostInviteUrl`. Otherwise derive both values manually from the strings above.

**Verification:** The constructed URL should match the pattern in the example:

```
https://sickofthis.substack.com/publish/home?action=setup-live-stream&stream_id=162076
```

#### 7b: Fetch invite data from the Substack API

Use `javascript_tool` to call the invites endpoint directly — this is more reliable than DOM scraping because the "Copy invite link" UI element is a `<div>` with a click handler, not an `<a>` tag, so there is no `href` to read from the page.

```javascript
// Called from any sickofthis.substack.com or bannerandbackbone.substack.com page
window.__cohostInvites = null;
fetch(`/api/v1/live_stream/${streamId}/invites`)
  .then((r) => r.json())
  .then((data) => {
    window.__cohostInvites = data;
  });
```

Wait 2 seconds, then read the result:

```javascript
JSON.stringify(
  window.__cohostInvites.invites.map((inv) => ({
    name: inv.invitedUser?.name,
    handle: inv.invitedUser?.handle,
    status: inv.status, // "pending" | "accepted"
    invite_id: inv.id,
    cohostInviteLink:
      inv.status === "accepted"
        ? null
        : `https://substack.com/?live_stream_invite_id=${inv.id}`,
  })),
);
```

**Invite URL pattern:** `https://substack.com/?live_stream_invite_id={invite.id}`

The `invite.id` comes directly from the API response — it is **not** derived from the `substackLivestreamUrl` or any other field.

#### 7c: Map invite results to cohost records

For each invite returned by the API:

- `status === "pending"` → `cohostInviteLink = "https://substack.com/?live_stream_invite_id={invite.id}"`
- `status === "accepted"` → `cohostInviteLink = null` (already confirmed, no invite needed)

Store the full mapping keyed by `handle` (the Substack username without `@`) for use in Step 8.

### Step 8: Write results back to D1 (via the connector)

D1 is the system of record for managed fields. This step has TWO parts — one call for the show's managed columns (`live_schedule`, action `set_schedule`), then one call per cohost for the invite-link junctions (`live_schedule`, action `set_cohost_invite`). Both actions proxy to the Data Worker server-side and stamp the actor for you.

**Workspace scoping** is enforced server-side (the tools take a show id and resolve the show in D1; you can't accidentally touch a different publication's data). The local `wix-latest.json` file is NO LONGER written by this skill — D1 is authoritative.

#### 8a: Write the show's managed fields

Call `live_schedule` (action `set_schedule`) with only the fields that have new values. If the stream key stayed masked, send only `substack_livestream_url` (no `schedule_state`, no `restream_stream_key`): see `references/stream-key-reveal.md`.

```
live_schedule({
  action: "set_schedule",
  showId: <show.id>,
  schedule_state: "substack_scheduled",
  substack_livestream_url: "<Link to stream value>",
  restream_stream_key: "<Stream key value>",
  expectUpdatedAt: CLAIM,
})
```

On `schedule_state_conflict` the live already exists, so never drop it silently. If the reply's `current` says `schedule_state: "substack_scheduling"` with `has_link` and `has_key` both false, someone only edited the show: send the same write **once** more with `expectUpdatedAt: current.updated_at`. If it says `has_link: false` with `has_key: true`, write the link alone, `{ showId, substack_livestream_url, expectUpdatedAt: current.updated_at }`, and go on to Step 8b. With a state past `substack_scheduling`, another run found **your** live and saved its key, but not the link, which only you have. Still `substack_scheduling`, someone saved a key by hand and yours isn't stored, so also report: "A stream key was already saved for {showTitle}; it wasn't replaced. Check it against Substack: this live's key ends in {last 4 characters}." Any other conflict, or a second one: another run saved a link for this show. Report the link you created, **skip Step 8b** and go on: "Someone else also scheduled {showTitle}. Look at the scheduled lives on Substack: if there are two for this show, delete the extra one; if there is one, leave it. The live I created: {link}". Never tell anyone to delete a live without that check: subscribers may already have been e-mailed about it.

On a transient/`5xx` tool error, retry the call (up to 3×, brief backoff — 500 ms → 1 s → 2 s). On an authorization error, stop. On a request-shape error (e.g. an unknown field or a missing show), fail loud for this show — retrying won't fix it.

Note on field names: the tool takes snake_case (`substack_livestream_url`, `restream_stream_key`); the read side surfaces these as `substackLivestreamUrl` and `restreamKey`. (Pre-0016 the column was `livestream_link` / `livestreamLink`; senders MUST use the new name now.)

#### 8b: Write cohost invite URLs

For each person in the show's `hosts[]` and `guests[]` arrays (NOT `primaryHost` — primary hosts aren't cohosts and don't get invite links), call `live_schedule` (action `set_cohost_invite`) with the captured `cohostInviteLink`.

**Resolve which array each cohost belongs to.** Cohosts in `hosts[]` use `junction: "hosts"`; cohosts in `guests[]` use `junction: "guests"`. The arrays come from the snapshot read in Step 0.

**Match by `substackUsername` ↔ `handle`** (same matching rule as before). Fall back to case-insensitive `name` comparison only if `substackUsername` is null.

**Map invite status to the written value:**

- API returned the cohost with `status === "pending"` → `cohostInviteUrl = "https://substack.com/?live_stream_invite_id={invite.id}"`
- API returned the cohost with `status === "accepted"` → `cohostInviteUrl = null` (they've joined, link no longer meaningful)
- API returned but cohost is NOT in response → **skip this cohost entirely** — don't call the tool, so the prior value is preserved.
- API call failed → **skip ALL invite writes for this show** — never overwrite with null on API failure.

**Per-cohost write** (the tool leaves the field alone if you don't call it; pass an explicit `null` to clear it):

```
live_schedule({
  action: "set_cohost_invite",
  showId: <show.id>,
  contributorId: <host.id or guest.id from the snapshot>,
  junction: "hosts",              // or "guests"
  cohostInviteUrl: "<computed URL>" | null,
  expectLivestreamUrl: "<the link you saved in Step 8a>",
})
```

`cohostInviteUrl: null` clears the invite (the `accepted` case); a string sets it (the `pending` case). `expectLivestreamUrl` keeps your invite links off another run's live: on `schedule_state_conflict` stop writing invites for this show and report it. (Use this, not `expectUpdatedAt`: saving a key updates the show again moments later.)

If the call reports the junction row is missing (`not_found`), the cohost isn't joined to the show at the D1 level — likely a contributor that was added to Wix's `hosts[]`/`guests[]` array but the reconcile cron hasn't picked it up yet. Skip with a warning and move on; the next reconcile cycle will create the junction row, and a re-run will then succeed.

#### 8c: No local file write

This skill does not touch `BroadBanner/Social-Distribution/wix-latest.json`. D1 is the source of truth, served by `live_schedule` (action `list`); the legacy local `wix-latest.json` file and the `banner-admin wix-poller` that wrote it are deprecated and may be absent or stale. Skill writes flow through the connector tools exclusively. Do NOT add any local-file mutation here.

### Step 9: Close the browser tab

After writing to D1, close the tab used for this show via `tabs_close_mcp`:

```
tabs_close_mcp: tabId=<current_tab_id>
```

This prevents stale tabs from accumulating — each show opens a fresh tab (Step 3) and closes it here. If `tabs_close_mcp` fails, log a warning but do not block the workflow.

### Step 10: Process remaining shows

If there are additional shows with `hasLiveScheduled === "title_customized"`:

1. A next show on a **different `substackLiveUrl`** (another publication) needs no pause: the browser matched in Step 0.5 is used for every publication it is admin of. If that publication's page shows you're not signed in, skip that show and list it in the report (unattended runs must never wait for confirmation).

2. Create a **new tab** and navigate to the next show's `substackLiveUrl`. Do not reuse tabs — the modal state may not reset cleanly.

3. Process shows one at a time. After each show, confirm the writes succeeded (Steps 8a/8b each returned `ok: true`) and the tab is closed before moving to the next.

4. After the last show, close the Step 0.5 probe tab and put the Chrome profile selection back (`../../references/account-routing.md` §6).

### Step 11: Final report

After all shows are processed, present a summary:

```
Substack live streams scheduled (D1 write confirmed via connector) — times shown in {MACHINE_TZ_ABBR}
Browser: {Chrome profile signed in as @handle | Claude app's browser}{; switched Chrome profiles during the run and tried to put it back}

1. {showTitle} — {LOCAL_DATE} at {LOCAL_TIME} {MACHINE_TZ_ABBR}
   {if localTimeZone differs from machine TZ:
     Show-stored: {scheduledStartLocal} ({localTimeZone})
   }
   Stream link: {substackLivestreamUrl}
   Stream key: ••••{last 4 of the captured key} (saved)   | or: not captured (Substack kept it masked); the next run recovers it
   schedule_state: substack_scheduled
   Co-host invites written:
     - {name}: {"invite link saved" | "already accepted (null)" | "skipped — not in API response"}
     - ...

All shows updated in D1 via the live_schedule connector tool (action set_schedule).
The read cache will pick up the changes within 5 minutes (or immediately
for the next fresh read).
```

If any shows were skipped (already scheduled per pre-check), list them separately:

```
Skipped (already scheduled on Substack):

1. {showTitle} — found existing scheduled live with matching title
   live_schedule (action set_schedule) → schedule_state: substack_scheduled → ok:true
```

If any shows were left alone because someone else was scheduling them, list them too: `{showTitle} — being scheduled by someone else; nothing created`.

If any shows failed, list them separately with the failure reason — distinguishing between
browser-automation failures (e.g. modal didn't open) and write failures (e.g. tool errored after retry).

## Error handling

Read `references/error-handling.md` when a step fails (modal not found, cohost search empty, stream key missing, write-back errors, wrong publication).

## Re-titling after a title change

Not automated yet; see `references/retitling-planned.md`.
