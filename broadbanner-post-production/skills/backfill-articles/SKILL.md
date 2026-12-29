---
name: backfill-articles
description: "Backfill a member's article archive from already-published Substack posts. Use when the user says 'backfill my articles', 'import my Substack posts', 'add these published articles to my archive', or provides one or more published post links (with an optional series name). For each link it opens the post, captures its title, publish date, and full content as markdown, and creates a PUBLISHED article via the BroadBanner MCP connector's article_save tool — organized under the named series, or the member's BRAND when no series is given. Production+ add-on (post_production_distribution)."
metadata:
  requiresTool: post_production_distribution
---

# Backfill Articles

Import a member's **already-published** Substack posts into their BroadBanner article
archive. Unlike the rest of the post-production chain (which generates an article from a
transcript), this skill takes **existing published articles** the member already has on
Substack and shelves them into the archive as **published** entries that link back to the
source post.

The member provides **one or more published post links** and, optionally, a **series
name**. When no series is given, the article is organized under the member's **brand**.

## Step 0 — Entitlement preflight (no call)

Follow `../../references/preflight.md`: if this connector has the tools this skill uses,
carry on; if not, stop with "⚠️ Backfilling articles is part of the **Production+** add-on
(`post_production_distribution`). Add it from
https://app.broadbanner.com/pricing/membership. Nothing was imported." Don't call
`whoami` (action `context`) just to check.

## Inputs

| Input        | Required | Example                                              | Notes |
| ------------ | -------- | ---------------------------------------------------- | ----- |
| `links`      | Yes      | `https://sickofthis.substack.com/p/the-blockade`     | One or more **published** Substack post URLs (not draft/editor URLs). |
| `seriesName` | No       | `Palantalk`                                          | Human-readable series name. Omit → organize under the brand. |

## Which browser

This skill uses browser automation to read each published post. It only reads, so any open
browser works for free posts. For paywalled posts use the one signed in to Substack as you
(`../../references/account-routing.md` §2–§4, target your own handle; no re-check is needed
because nothing is changed). Never switch Substack accounts or sign out.

## Step 1 — Resolve the destination (series or brand)

Call `writing_session({ skill: "backfill-articles", include: ["scopes"] })` once → `scopes`
(`series[]` with titles, `brands[]`, `defaultBrandId`). (Older connector: fall back to
`whoami` (action `context`) + `transcript` (action `roster`) per `pods` id; a "not found" from it means the
member doesn't host that series: skip it, never retry.)

- **A `seriesName` was given:** match it case-insensitively against `scopes.series[].title`.
  On a match, capture its `id` as `seriesId`. Ambiguous / no match → list the candidate
  series titles and stop (don't guess).
- **No `seriesName`:** organize under the **brand**: `scopes.defaultBrandId`, or the only
  entry in `scopes.brands`. If the member has several brands and it's unclear which, ask
  them to pick one. Capture `brandId` (the short brand id, e.g. `sotsp` / `babm`).

Every article created in this run uses the SAME destination (one `seriesId` **or** one
`brandId`, never both).

## Step 2 — For each link: capture the post

For each URL in `links`:

1. **Navigate** the connected browser to the published post URL.
2. **Capture:**
   - **Title** — the post's headline.
   - **Publish date** — the displayed date → normalize to `YYYY-MM-DD` (this becomes
     `episodeDate`).
   - **Post address** — the post's own address as loaded, not the pasted link: the page's
     `link[rel=canonical]` href, else `location.href` after any redirect (an app share link
     like `open.substack.com/pub/…` lands on the publication's address). This becomes
     `substackUrl`.
   - **Full content** — the article body. Convert the rendered post HTML to clean
     **markdown**: keep headings, paragraphs, bold/italic, lists, block quotes, and links;
     drop Substack chrome (subscribe widgets, share bars, comment counts, "read in app",
     recommendation footers). Preserve the reading order. This markdown is the `bodyMd`.
3. If a post can't be read (private/removed/404), skip it and note it in the final report —
   don't fail the whole run.

## Step 3 — Create the article (published)

For each captured post, call `article_save create`:

```
article_save({
  action: "create",
  // destination — pass ONE:
  seriesId:    "<seriesId>",   // when a series was resolved
  // brandId:  "<brandId>",    // OR when organizing under the brand (no series)

  origin:      "import",                 // always — imported, not AI-written or hand-typed
  form:        "<form>",                 // ONLY if obvious (see below); otherwise omit

  title:       "<post title>",
  bodyMd:      "<markdown content>",
  status:      "published",              // it's already published on Substack
  substackUrl: "<the post address>",     // from Step 2; powers the "Watch/Read on Substack" banner
  episodeDate: "<YYYY-MM-DD>",           // the post's publish date
})
```

`article_save create` returns `{ ok, id, slug }` → the portal URL is
`https://app.broadbanner.com/app/articles/<slug>`.

Notes:
- Always pass **`origin: "import"`** — imported posts become voice exemplars once
  published, but are never treated as an AI draft to learn edits against.
- Pass **`form`** only when it's obvious from the post: `episode-review` (a show recap /
  "In Review" post), `opinion`, `essay`, `column` (a recurring named column), or `news`.
  When in doubt, **omit it** — a wrong form is worse than none.
- Pass **`brandId`** only when there is no series; pass **`seriesId`** otherwise. Never both.
- `substackUrl` is the source link (the archive shows a "Read on Substack" banner above the
  body; reviews/articles don't embed video, so this routes readers to the post).
- Authorization is server-side: the member must host the series (series path) or be
  associated with the brand (brand path). A `403`/authorization error → stop and report.

## Step 4 — Report

Backfilled articles are published, so the writing memory picks them up within about 15 minutes. They become voice examples for this creator's future reviews and related reading across BroadBanner. Mention it in the report. Backfilling a creator's back catalogue is the fastest way to teach the writing agents their voice.

Summarize what was imported:

```
Backfilled <N> article(s) into <seriesName or brand>:
  ✅ <title>  → app.broadbanner.com/app/articles/<slug>   (2026-08-01)
  ✅ <title>  → app.broadbanner.com/app/articles/<slug>   (2026-07-18)
  ⚠️  <url>   — skipped (couldn't read the post)
```

## Failure handling

- **Not entitled** (`article_save create` authorization error): stop and report — the session
  isn't on the Post-Production Distribution add-on.
- **Bad link** (draft/editor URL instead of a published post, or a 404): skip that link,
  keep going, and list it as skipped.
- **Duplicate:** re-running with the same link creates another archive entry (slugs
  de-dupe with a suffix). If the member wants to avoid duplicates, have them check the
  archive first; this skill does not dedupe against existing articles.
