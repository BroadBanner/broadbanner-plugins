---
name: substack-note
description: "Post a text Note to Substack, OR queue a text+image note (Substack + Bluesky + Threads) via the BroadBanner MCP connector — no local credentials, config, or tracker files. Use when the user wants to post a note, says 'post this to Substack' / 'share this as a note', or sends an image+caption. Text path: browser-posts to Substack, then hands Bluesky/Threads to post (kind text). Image path: no browser, post (kind image). What goes through post waits for the member's OK in BannerBlast → Queue; Substack then releases via release-substack-text. Worker KV is SoT."
metadata:
  requiresTool: banner_blast
---

# Substack Note

Post a text Note to Substack, or queue a text+image note for all three platforms — entirely through the **BroadBanner MCP connector** (`mcp.broadbanner.com`).

Two branches:

- **Text note** — browser automation posts to Substack, then the skill calls **`post`** (kind `text`) with `substackPosted: true` (Substack recorded posted; Bluesky/Threads wait for the member's OK).
- **Text+image note** — no browser here. The skill calls **`post`** (kind `image`) with the image (a public URL or base64 bytes); the connector uploads it to R2 and the post waits for the member's OK. Once approved, Bluesky/Threads go out (they post images via API) and Substack is released by the scheduled `release-substack-text` skill, which fetches the image from R2 and posts it as a Note. (Substack has no posting API, so the image goes out on the browser-release schedule, not the instant this skill runs.)

**What goes through `post` waits for the member's OK.** The answer is `{ waiting: true, approveUrl }`: nothing
is out yet. Say so and give the link. A "yes" in this chat doesn't send it, and no tool can approve it: only the
member can, in BannerBlast → Queue. Never open that page in a browser, and don't send the post a second time.

**No local credentials, no config file, no tracker JSON.** Identity, the Substack handle, and the authorized series all come from the connector (the creator signed in once via WorkOS). The browser is used *only* for the actual Substack text post. This is the post-CLI path — do **not** look for `broadbanner.config.json`, `.creds/`, `~/.broadbanner/`, `banner-blast init`, a cap-token, or HMAC signing.

---

## Step 0: Prerequisite — the BroadBanner connector

This skill calls MCP tools from the **BroadBanner connector**: `whoami` (action `context`)
and `post` (kind `text`, or `image` on the image branch).

If either tool isn't available, the connector isn't added/connected. **Stop and report:**

> The BroadBanner connector isn't connected. In Cowork: Settings → Connectors → Add custom
> connector → `https://mcp.broadbanner.com/mcp` → sign in (WorkOS) with your creator email.

Do not fall back to `broadbanner.config.json`, `.creds/`, or the CLI — that path is retired.

## Step 0.5: Resolve identity from the connector

Call **`whoami` (action `context`)** → `{ substackHandle, brand, brands, pods, ... }`. Capture:

| Variable          | Source                          | Example      |
| ----------------- | ------------------------------- | ------------ |
| `SUBSTACK_HANDLE` | `substackHandle`                | `"nickparo"` |
| `PODS`            | `pods` (authorized series ids)  | `["sotsp-im", "babm-afbc"]` |

If a **brand** was explicitly passed to this run (e.g. the task says `brand: babm`), pass it
to `whoami` (action `context`) so `substackHandle` resolves to that brand's account. Otherwise run
brandless — `substackHandle` is the creator's default handle.

If `substackHandle` is null, ask once: "What's your Substack username?" — but never guess a
handle; posting under the wrong account is a public mistake.

There is no `USER_ID`, no cap-token, and no Chrome-profile config to load — the connector
asserts identity, and the browser follows the Substack account (Step 1.5).

**Entitlement (no extra check).** `post` is registered only for Core (`banner_blast`)
accounts, and its `kind` list must include the kind this branch needs. If either is missing, or the
call returns 403, stop before any browser work
with: "⚠️ Posting to Substack needs the **Core** plan (`banner_blast`). Add it from
https://app.broadbanner.com/pricing/membership. Nothing was posted."

---

## Branch: detect note type

| Signal                                                              | Branch                   |
| ------------------------------------------------------------------- | ------------------------ |
| "image note", "post this image", file path or URL alongside caption | Text+Image Note (Steps A1–A3) |
| "post this note", text only, no image reference                     | Text Note (Steps 1–7)    |
| a Substack article to share with the note ("restack this with a note", or an article URL given apart from the text) | Text Note as an **article note** (Step 3 opens the composer from the article) |

When ambiguous: ask once — "Is this text-only, or do you want to include an image?"

**Two options on the text path** (`../../references/substack-composer.md`):

- **Article note.** A note about a Substack article posts as **Restack with a note** from the
  article page (§6): the article card attaches itself, so the note text carries no URL. Use it
  when the user names an article to share with the note. Never choose `Undo restack`.
- **Scheduled note.** Only when the user gives a release time. Substack schedules it from the
  composer (§7), up to about 5 days ahead; a later time → say so and offer to post now. Never
  schedule a note the user didn't ask to schedule.

---

## TEXT+IMAGE NOTE PATH (Steps A1–A3)

This path uses **no browser**. The skill hands the image to the connector's **`post`** (kind `image`)
tool, which uploads it to R2 and holds it **until the member approves it** in BannerBlast → Queue.
Then Bluesky/Threads go out (they post images via API), and the scheduled `release-substack-text`
skill posts it to Substack via browser (it attaches the image from R2).

### Step A1: Confirm caption, image, and series

Resolve the series from `PODS` (the `pods` from `whoami` action `context`, captured in Step 0.5):

1. If the user tagged a series explicitly → use that series ID (it must be in `PODS`).
2. Else if `PODS` has exactly one entry → use it.
3. Else show the `PODS` list and ask the user to pick. Store as `POD_ID`.

Show confirmation:

```
I'll put this text+image note for Bluesky, Threads, and Substack in your queue.
It goes out once you approve it there (Substack on the next scheduled release after that):

Caption:  {caption text}
Image:    {filename or URL}
Alt text: {alt text or "(none — recommended to add one)"}
Series:   {series id}

Put it in your queue?
```

### Step A2: Resolve the image into a `post` argument

`post` (kind `image`) accepts the image as **either** a public URL **or** base64 bytes. Prefer the URL.

- **Public HTTPS URL** → pass `imageUrl` verbatim. The connector fetches it server-side; no
  download, no base64. This is the preferred path.
- **Local file in the workspace** → read the bytes and base64-encode them, then pass
  `imageBase64` + `mime`. Detect MIME first (e.g. `file --mime-type -b <path>`).

Validate before calling: MIME must be `image/jpeg`, `image/png`, `image/gif`, or
`image/webp`, and the image must be ≤ 5 MB. Fail loud on violations — the connector enforces
the same limits and will reject otherwise.

### Step A3: Queue via `post` (kind `image`), then report

Call **`post`** with `{ kind: "image", caption, podId, altText?, (imageUrl | imageBase64 + mime) }`.
Append the brand from Step 0.5 only if one was explicitly passed to this run. The caption is
the exact note text. Response: `{ trackerId, r2Key, publicUrl, waiting, approveUrl, expiresAt }`.

If `post` (kind `image`) errors, surface the message and stop — common causes are an unauthorized series
(not in `PODS`), an oversized/unsupported image, or an unreachable backend. Do **not** fall
back to a cap-token, `POST /v1/posts/media`, or a local tracker.

Report:

```
Not posted yet: your text+image note is waiting for your OK
Approve it here: {approveUrl}
Tracker ID: {trackerId}

  Substack, Bluesky, Threads: waiting for your OK (it lapses on {expiresAt})
```

No browser opened, no local files written. Worker KV is the system of record. The image is
now in R2; after the member's OK the scheduled `release-substack-text` skill fetches it and
posts the Substack Note on its next run. (If the user only wants Bluesky/Threads and no Substack, pass
`targets: { bluesky: true, threads: true }` in that call: only platforms set true post, and Substack
is recorded skipped.)

---

## TEXT NOTE PATH (Steps 1–7)

### Step 1: Confirm the note text

Show the user what will be posted and wait for confirmation:

```
I'll post this as a Substack Note:

> {note text}

Ready to proceed?
```

Once confirmed, post without asking again.

**Pre-approved notes:** if the dispatch prompt says the note is pre-approved, skip this step. Go straight to Step 1.5.

### Step 1.5: Pick the browser and check who is signed in

Read `../../references/browser-routing.md` and `../../references/account-routing.md` and
follow them: probe the open browsers (every connected Chrome profile, then the Claude
built-in browser) with the signed-in snippet and use the one signed in as
`@{SUBSTACK_HANDLE}`. The matched probe tab on `https://substack.com/home` becomes the working
tab. The driver table maps every Chrome step below to the built-in browser when that is the
one that matched. No browser signed in as the handle → stop with `account-routing.md` §4's
line; posting under the wrong account is a public mistake. Never switch Substack accounts or
sign out. The profile page is not proof of who is signed in.

### Step 2: Open the browser, navigate, and capture baseline

Do all of this in **one `browser_batch` call** (built-in browser: one `browser_repl` script, see the driver table; reuse the Step 1.5 tab):

1. `tabs_create_mcp` → record `tabId`
2. `navigate` to `https://substack.com/@{SUBSTACK_HANDLE}`

Do **not** resize the window: leave the member's window at its size. Resize only after a failure that a narrower window fixes, then put it back at the end (routing §5).

Wait 3 seconds. Verify the profile is visible. If a login prompt appears, stop and ask the user to log in manually (built-in browser: `browser.show()`, then they sign in in the Claude desktop app).

**Capture baseline** via a single `javascript_tool` call:

```javascript
const notes = document.querySelectorAll(
  '[data-testid="note"], .note-card, article',
);
const topNoteText =
  notes.length > 0 ? notes[0]?.textContent?.trim().slice(0, 200) : "";
JSON.stringify({ topNoteText, noteCount: notes.length });
```

If the selector returns empty, fall back to `get_page_text` for the baseline. Store the result for Step 5b comparison.

### Step 3: Open the note composer

Click the "What's on your mind?" prompt in the notes section body — NOT the nav bar (that opens a search overlay).

**Article note:** instead, open the article's URL in the working tab and follow
`substack-composer.md` §6 (the restack button, then the menu item named exactly
`Restack with a note`; no such item → Escape and stop). The composer opens with the article
card; verify the modal the same way.

Verify the modal opened via **one JS call**:

```javascript
const modal = document.querySelector('[role="dialog"]');
const editor = modal?.querySelector(".ProseMirror");
JSON.stringify({
  modalFound: !!modal,
  editorFound: !!editor,
  editorRect: editor?.getBoundingClientRect(),
});
```

If the modal isn't found, use `find` to locate a "New post" button as a fallback. Wait 2 seconds after clicking.

### Step 4: Enter the note text (JS-first)

**Go straight to JavaScript insertion. Do not attempt the `type` action — it fails ~50% of the time on ProseMirror and wastes turns.**

Single `javascript_tool` call:

```javascript
const modal = document.querySelector('[role="dialog"]');
const editor = modal?.querySelector(".ProseMirror");
const p = editor.querySelector("p");
const range = document.createRange();
range.selectNodeContents(p);
range.collapse(true);
const sel = window.getSelection();
sel.removeAllRanges();
sel.addRange(range);
document.execCommand("insertText", false, `<NOTE TEXT HERE>`);
const postBtn = Array.from(modal?.querySelectorAll("button") || []).find(
  (b) => b.textContent?.trim() === "Post",
);
JSON.stringify({
  editorText: editor?.textContent,
  postEnabled: !postBtn?.disabled,
});
```

Replace `<NOTE TEXT HERE>` with the actual note text. Use a backtick-escaped template literal to preserve line breaks and special characters (em dashes, ellipses, curly quotes).

In the built-in browser, type with the composer reference's §1 recipe instead (`insertText`, wait 1 s, `End`, then a real space).

Then run the **exact-text check** from `../../references/substack-composer.md` §2. Entry succeeds only when `exact` AND `postEnabled` are both `true` (article note: `card` too). If `postEnabled` is `false`, wait 1 second and re-check (up to 3 times) — ProseMirror's button-state update is asynchronous. If `exact` is `false`, follow §2 (abandon, check the profile, retype once, else stop). Never post text that differs from the confirmed text.

If `editorText` is empty after the JS call, cancel the modal (Escape), reopen the composer (Step 3), and retry once. If still empty, stop and report.

### Step 4b: URL hyperlink and preview (URL notes only)

Skip if no trailing URL in the note text.

After text entry, move the cursor to the end of the editor and append a single space to trigger link detection (`substack-composer.md` §1, Chrome snippet: collapse the selection to the end, then `execCommand("insertText", false, " ")`). Never Backspace-and-retype: Substack's link autodetect moves the cursor and that corrupts the URL. Re-run the §2 exact-text check after the space.

Poll every 3 seconds (up to 15 seconds) for a preview card: `[class*="link-preview"], [class*="linkPreview"], [class*="embed"]`. Proceed after the card appears or after 15 seconds. A missing preview is not a failure.

**Do not include the trailing space in the tracker's `text` field.**

### Step 5: Post the note

First re-check (`account-routing.md` §5): re-select the matched profile and re-run the
signed-in snippet in this tab; mismatch or "tab not found" → stop, nothing was posted. Then a
single `javascript_tool` call — click Post and immediately disable it:

```javascript
const modal = document.querySelector('[role="dialog"]');
const postBtn = Array.from(modal?.querySelectorAll("button") || []).find(
  (b) => b.textContent?.trim() === "Post",
);
postBtn.click();
postBtn.disabled = true;
postBtn.style.pointerEvents = "none";
("clicked-and-disabled");
```

**Never click Post more than once.** Both `.disabled` and `.style.pointerEvents = 'none'` are required — the CSS `:disabled` pseudo-class alone is insufficient to block a fast second click. If the dialog stays open after the click, do not click again: the note may have posted. Go to Step 5b.

**Scheduled note:** instead of clicking Post, follow `substack-composer.md` §7 (schedule icon → day + time → Save → click the button reading exactly `Schedule` once). Verify it in Drafts ("Scheduled for …"), close the composer, and skip Step 5b.

### Step 5b: Verify the post (same tab)

Wait 6 seconds after posting, **reload the current tab**, then check:

```javascript
const notes = document.querySelectorAll(
  '[data-testid="note"], .note-card, article',
);
const topNoteText =
  notes.length > 0 ? notes[0]?.textContent?.trim().slice(0, 200) : "";
const hasNote = document.body.textContent.includes(
  "<FIRST 60 CHARS OF NOTE TEXT>",
);
JSON.stringify({ topNoteText, hasNote });
```

Compare against the Step 2 baseline. If the top note changed or `hasNote` is true, the post succeeded. Then confirm **exactly one copy** with the count in `substack-composer.md` §4 (on `https://substack.com/@{SUBSTACK_HANDLE}/notes`); two or more → report the duplicate, never delete anything.

If ambiguous: wait 5 seconds, reload once more, re-check. If still absent after 2 checks, **do NOT click Post again**. Report failure.

**ANTI-DUPLICATE GUARD:** Before any retry at any point in this workflow, verify against the profile first. A post may have succeeded even if the modal behaved unexpectedly.

### Step 6: Hand Bluesky/Threads to `post` (kind `text`)

The Substack post is already live (browser). Now hand the same text to the connector so the
Worker posts Bluesky and Threads once the member approves them — call **`post`**:

```
post({ kind: "text", text: "<NOTE_TEXT>", substackPosted: true })
```

- `text` is the **exact posted text** — no trailing space, no URL-detection space from Step 4b.
- `substackPosted: true` is **load-bearing**: it records the Substack slot `posted` (you just
  posted it) instead of queuing it, so the scheduled `release-substack-text` drain does not
  post it a second time. Omitting it would double-post Substack.
- If a brand was explicitly passed to this run, `whoami` (action `context`) in Step 0.5 already
  resolved the matching handle; no brand argument is needed on `post` (kind `text`).
- **Article note:** Bluesky and Threads have no article card, so send the note text plus a
  blank line and the article URL as `text`.
- **Scheduled note:** skip this step. The connector can't hold Bluesky/Threads until the
  Substack time yet, so tell the user they weren't queued.

Response: `{ trackerId, waiting: true, approveUrl }`. Bluesky and Threads aren't out: they wait for the
member's OK in BannerBlast → Queue.

**On failure:** if `post` (kind `text`) errors, the **Substack post already succeeded** — do NOT
re-post on Substack. Report the queue failure separately:

> The Substack note posted, but queuing Bluesky/Threads via the connector failed ({error}).
> The note is live on Substack; the cross-post can be retried once the connector is reachable.

Do **not** fall back to a cap-token, an in-browser `fetch` to the gateway, or HMAC — those
paths are retired.

### Step 7: Clean up and report

If this run resized the window (routing §5), resize it back to `ORIGINAL_SIZE` first.

Close every tab the skill opened: `tabs_context_mcp` → `tabs_close_mcp` for each tab in the
MCP group. **Run this even if Step 6 failed** — once a tab is open, clean it up before
reporting; never leave the browser tab behind.

Report:

```
Note posted to Substack
Tracker ID: {trackerId}

  Substack: posted
  Bluesky, Threads: not posted yet, waiting for your OK: {approveUrl}
```

A scheduled note reports `Substack: scheduled for {day, time} ({time zone})` and `Bluesky/Threads: not queued`.

Worker KV is the system of record. No local tracker files are written.

Note on latency: once approved, it's typically 1–15 minutes on Bluesky, with Threads following 5–15 seconds later. If the user wants real-time confirmation, point them at Bluesky / Threads directly.

---

## Error handling

### Critical rules

- **Never retry the Post button.** If verification is ambiguous, check the profile before any retry.
- **Anti-duplicate guard applies to ALL retries.** Before reopening the composer, re-entering text, or re-attempting Post, check the profile first.
- **Modal disappearing unexpectedly** on a window wider than 1200px: resize once under routing §5, start the note again, and restore the window size at the end.
- **`post` (kind `text`) fails after a successful Substack post:** do NOT re-post on Substack. Report the queue failure separately — the note is already live on Substack.
- **`post` (kind `text`) must carry `substackPosted: true`** on the text path — without it, Substack is queued and the scheduled drain double-posts the note.
- **Connector tools missing** (`whoami`, `post`): the connector isn't connected. Stop and report (Step 0) — never fall back to `.creds/`, a cap-token, or the CLI.

### Not logged in

Login prompt visible instead of profile → stop, tell the user to log in manually.

### Modal doesn't open

1. Use `find` to locate a "New post" button.
2. If found, click and wait 2 seconds.
3. If not found, suggest page refresh.

### Text entry fails

1. Cancel modal (Escape → `Discard` on the "Save to drafts?" prompt; never leave a draft).
2. **Check profile for the note** (anti-duplicate guard).
3. Reopen composer from Step 3.
4. Retry JS insertion once.
5. If still failing, stop and report.

### Post button stays disabled

1. Wait 1 second, re-check (up to 3 times).
2. ProseMirror's button state is async — the content model may not have synced.
3. If still disabled after 3 checks, cancel modal, check profile, retry fresh.

---

## See also

- `references/js-verification.md` — deep dive on ProseMirror text-entry and Post-button verification.
- `references/error-handling.md` — extended failure modes and recovery paths.
- `../release-substack-text/SKILL.md` — the scheduled drain that posts the Substack notes `post` queued (it must NOT receive ones this skill already posted, hence `substackPosted: true`).

(The legacy gateway-cap-token and HMAC paths — and `references/bb-distro-auth.md` — were removed in the connector cutover. This skill holds no local credentials.)
