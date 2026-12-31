# Releasing a brand account's queue (`account`)

Read by `release-substack-text` and `release-substack-clips` when the task or the user **explicitly** passes
`account: <brand>` (e.g. a task body that literally says `account: babm`). Never infer one.

A brand's **managed account** (BannerBlast → Posting as <Brand>) has its own queue: the posts its owner and
brand admins write in the web app as the brand. This run releases that queue under **your own sign-in**: the
connector checks you are the brand's owner or brand admin. Release only: nothing here can post as a brand
from Claude (that is web app only for now).

## Step 0 with `account`

1. Call `whoami` (action `context`) (no `brand`). Find `account` in `brandAccounts`
   (`[{ brandId, brandName, role, substackHandle }]`).
   - Not listed → stop with one line: "You can't release for <account>: it needs BannerBlast on your own
     account and the brand's owner or brand admin role." (If `brandAccountsError` is set instead, say it
     couldn't be checked and stop; the next run tries again.) Mark nothing.
   - `substackHandle` null → stop with one line: "Set <brandName>'s Substack handle in BannerBlast →
     Settings → Connections (Posting as <brandName>)." Mark nothing.
2. The handle for Step 2 is that `substackHandle` (not the top-level one). Route the browser to it as usual
   (`account-routing.md` §2–§4) and re-check before each Post (§5). No browser signed in as it → skip with
   one line, mark nothing.
3. Pass `account` to **every** tool call in this run: the `post_queue` `pending` call (with
   `releaseRun: true` once, as usual) and each `post_queue` `mark`. Keep the skill's own `channel`:
   `substack` for the text skill, `substack_clips` for the clips skill, the same on `pending` and `mark`.
4. `brand` with `account`: drop `brand` (the queue is already the brand's). If the task gave both and they
   differ, stop with one line and mark nothing.

## Held posts (`held`)

An `account` list also returns `held: [{ id, dueAt, preview }]`: posts that were due **more than 7 days
ago** (say a browser wasn't signed in for a week). **Never post a held item, and never mark it.** Report:
"N older posts are held for <brandName> (due more than 7 days ago). Say 'release held posts' to post them,
or cancel them in BannerBlast → Queue." With `heldTruncated: true`, say "at least N".

Pass `includeHeld: true` **only** when the user's own message or the task body literally asks to release
held posts. Then they come back in `posts` / `clips` like any other.

## Personal runs with `brand` (no `account`)

When a brand has a managed account, its queue is drained by the `account` run only: a personal
`brand: <brand>` run leaves out anything the brand account also holds (one drain, so nothing is posted
twice).

## `uncheckedOmitted` (every run)

If the list returns `uncheckedOmitted: N`, say "N item(s) skipped this run because they couldn't be checked;
they'll be tried again next run." That isn't an error.
