---
name: release-substack-clips
description: "Release queued videos to Substack as Notes — restream clips AND creator-uploaded videos (web composer or the post tool). Uses the BroadBanner MCP connector to list the creator's pending videos, fetches each in-page from R2, posts it as a Substack video Note via browser automation, and marks it released — no local credentials, config, or tracker files. Runs unattended on a schedule. Triggers on 'release my Substack clips' / 'post my pending clips', or the scheduled clip-release task. Replaces the refill-clip-queue + drain-clip-queue pair."
metadata:
  requiresTool: banner_blast
---

# Release Substack Clips

A background, **unattended** skill: pull the creator's video clips waiting to go out on
Substack, post each as a video Note via browser automation, and mark it released.

This is the video sibling of `release-substack-text`, and it **replaces the old
`refill-clip-queue` + `drain-clip-queue` pair** (the local-queue producer/consumer
split existed only because Cowork bash had no network — the MCP connector does, so the
two collapse into this one self-contained skill).

**No local credentials, no config file, no local queue.** Identity, context, and the
clip list all come from the **BroadBanner MCP connector** (the creator signed in once
via WorkOS). The browser is used *only* for the actual Substack post. This is the
post-CLI path — do **not** look for `.creds/`, `broadbanner.config.json`,
`~/.broadbanner/`, the local clip-queue, or `banner-blast init`.

## Prerequisite: the BroadBanner connector

This skill calls MCP tools from the **BroadBanner connector** (`mcp.broadbanner.com`):
`whoami` (action `context`) and `post_queue` (actions `pending` and `mark`, channel `substack_clips`).

If a tool isn't available, or its `action` or `channel` list lacks one of those, the connector isn't
added/connected (or the account has no BannerBlast). **Stop and report:**

> The BroadBanner connector isn't connected. In Cowork: Settings → Connectors → Add
> custom connector → `https://mcp.broadbanner.com/mcp` → sign in (WorkOS) with your
> creator email.

Do not fall back to `.creds/` or the CLI — that path is retired.

---

## Step 0: Account or brand — use one ONLY if it was explicitly passed

**`account: <brand>`** (a brand's managed account, e.g. the task body literally says `account: babm`):
read `../../references/brand-account-release.md` now and follow it. It replaces the `brand` handling below:
the handle comes from `whoami({ action: "context" }).brandAccounts`, and every tool call passes `account`.

Use a `brand` argument **only if the task or user explicitly handed you one** (e.g. the
scheduled-task body literally says `brand: babm`). Then pass it to the tools in Steps 1–2
so this run handles only that brand's clips under that brand's handle.

**If no brand was explicitly passed, run fully brandless — this is the default and the
normal case. Do this; do not deviate:**

- **NEVER infer or guess a brand from the clips' `podId`s.** Seeing that every pending
  clip happens to be `babm-afbc` is **not** a reason to set `brand: babm`. Adding a brand
  the task didn't give you is the single most common mistake here — do not do it.
- Pass **no** `brand` to `post_queue` **or** `whoami`. You post under
  the running identity's **default** `substackHandle` (what `whoami` (action `context`) returns
  with no brand) — e.g. a host identity posts to its own handle like `@nickparo`.

**Why:** posting is per-identity. Each identity owns its own clip queue and its own
Substack handle. A **host** identity posts **all** the clips it owns — across every show
it hosts, regardless of which brand each show belongs to — to **its own** handle. A
**brand** queue posts that brand's clips to the brand handle. The same clip going out to the
host handle **and** the brand handle is intended, not a double-post. A brand with a managed
account is drained by its `account` run only: a personal `brand` run leaves those clips out
(`uncheckedOmitted` in the reference). **Never reassign a clip to a different handle than the
running identity's just because of its series.**

## Step 1: List pending clips

Call **`post_queue({ action: "pending", channel: "substack_clips", releaseRun: true })`** (plus `brand`
from Step 0 if set; `releaseRun` once, here at the start of the run; the member's BannerBlast Queue then shows when Substack
posts were last picked up). It returns
`{ clips: [ { id, mediaUrl, caption, hashtags, podId, created_at } ] }` — the signed-in
creator's video trackers whose Substack slot is pending, **filtered to the brand** when one
is supplied. This covers both **restream clips** (`restream-clip`) and **creator-uploaded
videos** (`social-push` — from the `post` tool or the web composer). They release
identically: fetch `mediaUrl` in-page, attach, post. Uploaded videos have `podId: null` and
no hashtags — that's expected; just post the `caption`. A brand-scoped run only sees clips
(uploads carry no series), so uploaded videos release on the default brandless run.

Each video is listed **once**. When a video was queued more than once (a clip ingested twice,
an upload sent twice), the oldest copy is in `clips` and the others come back under
`duplicates: [{ id, duplicateOf }]`. **Never post a `duplicates` entry.** It stays pending
until the listed copy is marked posted, then turns skipped (duplicate) by itself; just count it
for the report. `collapseTruncated: true` means the member has more queued posts than one run
reads, so the oldest weren't checked: post what is listed and add the report line below.

- **If `clips` is empty → exit immediately** with a one-line "nothing pending" report, plus
  the line "Some older queued videos weren't checked this run; they stay in your Queue." when
  `collapseTruncated: true`. Do **not** open a browser. This is the common, cheap path.

Otherwise, sort `clips` oldest-first by `created_at`. **Cap this run at 2** — video posts
are slow and heavy; process the oldest 2 and note any remainder goes out next run.

For each clip, build the note text: `caption` (already includes the title fallback from
the Gateway), then append any `hashtags` not already present, space-separated, each
prefixed with `#` if not already. `mediaUrl` is the **public** `media.broadbanner.com`
URL the composer fetches in-page — use it verbatim; do not rewrite or sign it.

---

## Step 2: Resolve the Substack account + select the browser

Call **`whoami` (action `context`)** (pass the same `brand` from Step 0 if set) →
`{ substackHandle, brand, brands, pods, ... }`. You need `substackHandle` — the Substack
account these clips post to. **With a brand, `substackHandle` is that brand's account**
(e.g. `bannerandbackbone` for `babm`); without one it's the creator's default handle.

**Entitlement (no extra check).** The list / mark tools are registered only for Core
(`banner_blast`) accounts. If they're missing, or return 403, exit quietly with a one-line
"skipped: account not entitled for `banner_blast`" report (unattended; never prompt).

Substack posting is browser automation, so this skill runs **locally** (cloud sessions
have no browser). It needs no local files, config or downloads: the connector supplies the
data and media is fetched in-page. **Which browser** is the one signed in as the account:
read `../../references/browser-routing.md` and `../../references/account-routing.md` now and
follow them. The driver table in `browser-routing.md` maps every Chrome step below to the
built-in browser when that is the browser that matched.

1. Route `{substackHandle}` (`account-routing.md` §2–§4): probe the open browsers with the
   signed-in snippet and use the one signed in as that handle. None → `account-routing.md` §4
   (unattended: skip with one line, mark nothing).
2. Use the matched probe tab as the **dedicated working tab** (or open one in that browser) and **record its id in a running
   `OPENED_TABS` list** — do not hijack the user's current tab, and track every tab you
   open (including the per-clip
   verification tabs in Step 3c) so Step 4 closes exactly the skill's own tabs. Go to
   `https://substack.com/home`. Leave the window at its size (routing §5): resize only after
   a failure a narrower window fixes, record the size first and restore it in Step 4.
3. The probe was the **signed-in check**: the tab is signed in as `{substackHandle}`. The
   profile page is NOT proof (anyone can view it). Before **every** Post click below, re-check
   (`account-routing.md` §5): re-select the matched profile, re-run the snippet in the working
   tab, click in its own call. Mismatch or "tab not found" → that item stays pending (mark
   nothing), report the refusal line, **clean up (Step 4) and stop**. Never switch Substack
   accounts or sign out.
   - Then go to `https://substack.com/@{substackHandle}` for the posting steps below.

---

## Step 3: For each pending clip — post to Substack, then mark released

Process clips **one at a time**. For each `{ id, mediaUrl, caption, hashtags }`:

Reuse `substack-video-note`'s posting flow exactly — see `../substack-video-note/SKILL.md`
Steps 2–7 and `../substack-note/references/js-verification.md`. The **only** substitutions:
identity/context/data come from the MCP tools above (not a tracker file or config), and
`MEDIA_URL` is the clip's `mediaUrl` (not built from `clip.r2_key`). Load-bearing steps:

### 3a. Open the composer and enter the note text

1. On `https://substack.com/@{substackHandle}` capture the baseline (and the caption's copy count, `substack-composer.md` §4)
   top-note text.
2. Click "What's on your mind?" in the notes body. Verify the `[role="dialog"]` modal +
   `.ProseMirror` editor opened.
3. Enter the note text with **JavaScript** (never the `type` action):
   `document.execCommand("insertText", false, \`<text>\`)`. Then the end-of-editor space
   and the exact-text check from `../../references/substack-composer.md` §1–§2 (built-in
   browser: `insertText`, `End`, a real space). The editor text must equal the caption;
   never Backspace-and-retype. Do **not** click Post yet — the video must attach first.

### 3b. Inject the video from R2 (the load-bearing trick)

Run this in the composer tab via `javascript_tool` (substitute `MEDIA_URL` and a
filename). It fetches the clip cross-origin, wraps it in a `File`, and hands it to the
hidden video input:

```js
await (async () => {
  try {
    const MEDIA_URL = "<mediaUrl>";
    const resp = await fetch(MEDIA_URL);
    if (!resp.ok) return JSON.stringify({ ok:false, stage:"fetch", status:resp.status });
    const blob = await resp.blob();
    const file = new File([blob], "<clipId>.mp4", { type: "video/mp4" });
    const input = [...document.querySelectorAll('input[type=file]')]
      .find(i => (i.accept || '').includes('video'));
    if (!input) return JSON.stringify({ ok:false, stage:"no-input" });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('input',  { bubbles:true }));
    input.dispatchEvent(new Event('change', { bubbles:true }));
    return JSON.stringify({ ok:true, bytes:blob.size });
  } catch (e) {
    return JSON.stringify({ ok:false, stage:"exception", err:String(e) });
  }
})()
```

- `ok:true` → handed off. Re-reading `input.files` as length 0 afterward is Substack
  consuming/resetting the input — **expected**, not a failure.
- `stage:"exception"` with `Failed to fetch` → **CORS not configured** on the media
  endpoint. Mark this clip `failed` (`error: "media CORS not configured"`) and skip it.
- `stage:"fetch"` with a 403/404 → object missing or WAF-blocked. Mark `failed` with the
  status and skip.
- `{}`, any other shape or a tool error → **not** a failure and not "not done": the attach may have run. Wait
  for the upload to render as below; if a video tile appears, carry on. Never run the snippet a second time while
  an attachment is in the dialog, and never mark the clip `failed` on this result alone (Claude in Chrome returns
  `{}` when the leading `await` is missing; `../../references/account-routing.md` §7).

After a successful hand-off, **wait for the upload to render** (poll up to 90s): ready
when a `<video>` element / attachment tile exists in the dialog AND Post is enabled. If
the poll expires, cancel the modal and mark `failed` (`error: "upload did not render"`).
Never click Post against an unrendered upload.

### 3c. Post and verify

1. Re-check (`account-routing.md` §5), then **click Post exactly once**, then immediately `postBtn.disabled = true` and
   `postBtn.style.pointerEvents = "none"`. Never click Post twice. Wait up to 20s for the
   modal to dismiss (video posts are slow).
2. Open a second tab to `https://substack.com/@{substackHandle}` (record its tabId in
   `OPENED_TABS`), wait 5s, confirm the new note is present AND differs from the Step 3a
   baseline, and that the caption's copy count (`substack-composer.md` §4) rose by exactly
   one over the count taken on the profile before posting (clip captions can repeat, so
   count before and after). **ANTI-DUPLICATE GUARD:** before any retry, re-check the profile — the post may
   have succeeded even if the modal misbehaved. Video uploads are slow, so the
   false-"failure" window is wide — be conservative. Never re-click Post on an ambiguous
   result.
3. **Close this verification tab now** (`tabs_close_mcp` on its tabId) before moving to the
   next clip — with up to 2 clips per run, leaving each verification tab open accumulates
   tabs. Keep the composer working tab from Step 2; it's reused for the next clip and closed
   in Step 4. If the close fails, log a warning and continue (Step 4 sweeps it up).

### 3d. Mark released (MCP tool)

- **On success:** call `post_queue({ action: "mark", channel: "substack_clips", trackerId: "<id>", status: "posted" })`.
- **On failure** (after the anti-duplicate profile re-check): call
  `post_queue({ action: "mark", channel: "substack_clips", trackerId: "<id>", status: "failed", error: "<short reason>" })` so it isn't
  retried forever.
- **The mark itself fails** (error or "busy"): wait a few seconds and send the same mark once more. If it still
  fails, say so in the report with the clip's id and "check your Substack profile before the next run".
  Never post the clip again because of it.

Then proceed to the next clip. The browser stays selected across iterations.

---

## Step 4: Clean up the browser, then report

**Browser cleanup is mandatory and runs on EVERY exit path** — success, a per-clip failure
(CORS, missing object, upload-did-not-render), a wrong-account/login abort, or any unexpected
stop **once a tab has been opened**. This is an unattended skill that runs on a schedule;
video posting is heavy and a leaked tab is leaked forever — Chrome accumulates one per failed
run. Treat this as a `finally`: never `stop and report` without first running the sweep below.

Close the browser tabs the skill opened:

0. If this run resized the window (routing §5), resize it back to `ORIGINAL_SIZE` first.
1. `tabs_context_mcp` to enumerate the MCP tab group.
2. `tabs_close_mcp` for **each** tab in that group (this catches the Step 2 composer working
   tab plus any Step 3c verification tab not yet closed). Closing the whole MCP group is safe
   — these are the skill's own tabs, never the user's.
3. If a `tabs_close_mcp` call fails, **log a warning and keep going** — close the remaining
   tabs and finish the report. A cleanup error must not block the run or leave siblings open.

(If you exit before any tab was opened — empty queue in Step 1, connector missing, no
connected browser — there is nothing to close; skip straight to the report.)

Report:

```
Released N Substack clip(s):
  • {CLIP_ID_1} — posted
  • {CLIP_ID_2} — failed (upload did not render)
{M remaining — will release on the next scheduled run}   (only if capped)
{N older clips are held for <Brand> …}                    (account runs with `held`; see the reference)
{N clip(s) skipped this run …}                            (only with `uncheckedOmitted`)
{N duplicate copies held back: each posts once; the extra copy is skipped once the first posts}   (only with `duplicates`)
Some older queued videos weren't checked this run; they stay in your Queue.   (only with `collapseTruncated: true`)
{CLIP_ID} went out, but it couldn't be recorded: check your Substack profile before the next run.   (only when the mark failed twice)
```

Worker KV is the system of record; no local files are written. Bluesky and Threads for
these clips are handled separately — this skill only touches Substack.

---

## Critical rules

- **Unattended — never block on a prompt.** If something's missing (connector, handle,
  browser/login), clean up the browser (Step 4) and report; don't ask and wait.
- **Always clean up the browser before exiting.** Once a tab is open, every exit path —
  success or a per-clip failure (CORS, 403/404, upload-did-not-render) — runs the Step 4
  sweep first. Close each verification tab in Step 3c as you go; a scheduled skill that leaks
  tabs bloats Chrome indefinitely.
- **One composer tab, reused; verification tabs closed per clip.** Open one MCP working tab
  in Step 2, reuse it across clips, and close every tab (`OPENED_TABS` + the MCP group) in
  Step 4. Never hijack the user's current tab.
- **Never click Post more than once.** Verify against the profile before any retry.
- **Never resize the window by default.** Only after the composer modal dismisses on a window wider than 1200px, once, then restore it (routing §5).
- **Empty queue is normal** — fast-exit without touching Substack.
- **Fetch + inject, never download-to-disk.** No 10 MB cap, no native file picker, no
  `media:write` token. CORS (`Failed to fetch`) is the only external dependency and is
  not retryable from the skill.
- **`input.files` reading 0 after injection is success**, not failure.
- **Wait for the `<video>`/attachment tile**, not just an enabled Post button.
- **Cap 2 clips per run** — video is heavy; let the schedule pace the rest.
- **Missing tools = connector not connected.** Do NOT fall back to `.creds/`, the local
  clip-queue, or the CLI.
- **One clip at a time.** Post → mark → next. Never batch the browser posts.

## See also

- `../substack-video-note/SKILL.md` — the video-injection + posting steps (Steps 2–7).
- `../substack-note/references/js-verification.md` — ProseMirror text-entry + Post-button verification.
- `release-substack-text/SKILL.md` — the text-only sibling (same MCP-connector pattern).
