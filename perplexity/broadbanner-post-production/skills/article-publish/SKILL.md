---
name: article-publish
description: "Push a generated article markdown into the member portal as an editable DRAFT via the BroadBanner MCP connector's article_save tool. Use when the user says 'publish the review', 'push it to the portal', 'create the article draft', or after episode-review completes in the post-production chain. Returns the portal URL of the draft for the member to review, edit, and publish. NO git, NO GitHub Pages — this replaces the old pages-publish flow. Production+ add-on (post_production_distribution)."
metadata:
  requiresTool: post_production_distribution
---

# Review Publish

Push a completed review markdown into the member portal as an **editable DRAFT** by calling
the BroadBanner MCP connector's `article_save` tool (action `create`), then return the portal URL so the
creator can review, edit, and publish it themselves. This is the final step of the
post-production chain.

**This replaces the legacy `pages-publish` skill.** There is **no git, no branch, no
commit, no GitHub PR, no Jekyll formatting, no `Pages/` write.** The review lands as a
draft in `app.broadbanner.com/app/articles/…`, and the member owns the publish action.

## Step 0 — Entitlement preflight (no call)

Follow `../../references/preflight.md`: if this connector has the tools this skill uses,
carry on; if not, stop with "⚠️ Post-production is part of the **Production+** add-on
(`post_production_distribution`). Add it from
https://app.broadbanner.com/pricing/membership. Nothing was published." Don't call
`whoami` (action `context`) just to check.

## Inputs

| Input          | Required | Example                                             | Notes                                                          |
| -------------- | -------- | --------------------------------------------------- | ------------------------------------------------------------- |
| Review markdown| Yes      | (in context) or `reviewPath`                        | The markdown produced by episode-review                       |
| `transcriptId` | Rec.     | `3f2c…`                                             | The D1 transcript — linked to the article in Step 3b so it's downloadable from the portal |
| `episodeSlug`  | Rec.     | `e12-surveillance-capitalism-and-you`               | The slug the transcript's save returned. With `seriesId`, identifies the transcript |
| `seriesId`     | Yes      | `babm-palan`                                        | From the orchestrator's Step 0 resolution                     |
| `showId`       | Rec.     | `show-abc-123`                                      | Ties the review to the specific show instance. Omit if series-level only |
| `episodeTitle` | Rec.     | `Palantalk | E12 - Surveillance Capitalism and You` | Source of the review `title`                                  |
| `episodeDate`  | Rec.     | `2026-03-31`                                        | → `episodeDate`                                                |
| `articleLabel`  | Rec.     | `Palantalk In Review`                               | From `effectiveArticleConfig` → `articleLabel`                  |
| `authorNames`  | Rec.     | `"Nick Paro, Jane Doe"`                              | From the roster (primary host + hosts), ONE comma-separated string (not an array) |

If the user just ran episode-review, carry these forward.

## Step-by-step workflow

### Step 1: Read and validate the review

Take the article markdown from context (or read it from `reviewPath` if episode-review
wrote one). Parse out:

- **`title`** — the SEO title / H1 (strip a trailing ` - YYYY/MM/DD` date suffix if the
  format appended one; the portal shows the date separately via `episodeDate`).
- **`subtitle`** — the Subtitle / Pages-H2 line, if present. At most **200 characters**
  (Substack's limit; the tool rejects longer). If the review's line is longer, rewrite it as one
  shorter sentence and tell the user, rather than truncating.
- **`bodyMd`** — the review body markdown (block quote + review section + any Books
  Mentioned / Key Takeaways / Sources sections). This is the article body the portal
  stores and renders.
- **`socialCopy`** — the Social Distribution Copy block (Substack blurb / Bluesky post /
  YouTube description), if present.

**Validate** before publishing:

- `title` is present and non-empty
- `bodyMd` is present and non-empty (at least the review section)

**If validation fails:** STOP and report exactly what's missing. Do not push a partial
review. Suggest re-running `episode-review`.

### Step 2: Build the `article_save create` call

Assemble the arguments for the connector tool:

```
article_save({
  action: "create",
  origin:        "ai",                      // always — this is an AI-generated draft
  form:          "episode-review",          // always — the article kind
  seriesId:      "<seriesId>",              // required
  title:         "<title>",                 // required
  bodyMd:        "<bodyMd>",                // required — the review body markdown
  showId:        "<showId>",                // optional — ties to the show instance; omit if none
  slug:          "<episodeSlug>",           // optional — let the server slug from title if omitted
  subtitle:      "<subtitle>",              // optional
  articleLabel:   "<articleLabel>",           // optional — the review-kind label
  authorNames:   "<host 1>, <host 2>",       // optional — from the roster; a single string, not an array
  episodeDate:   "<episodeDate>",           // optional — YYYY-MM-DD
  coverImageUrl: "<url>",                   // optional — omit unless you have one
  socialCopy:    "<socialCopy>",            // optional — the social distribution block
})
```

Only pass the fields you actually have — omit optionals rather than sending empty strings.
Always pass `origin: "ai"` and `form: "episode-review"`: they mark the draft as the
agent's, so when the member edits and publishes it BroadBanner learns from their edits
(the revision history keeps this AI original). The review is created as a **DRAFT**;
`article_save create` does not publish it.

### Step 3: Call the tool and capture the result

Call `article_save`. On success it returns:

```json
{ "ok": true, "id": "review-…", "slug": "<slug>", "url": "https://app.broadbanner.com/app/articles/<slug>" }
```

- On a transient/`5xx` error, retry up to 3× with brief backoff (500 ms → 1 s → 2 s).
- On an **authorization error**, stop — the session isn't entitled to
  `post_production_distribution`. There is no direct-API / Pages fallback.
- On a **request-shape error** (missing required field, bad `seriesId`/`showId`), fail
  loud with the message; do NOT retry blindly. Fix the argument and re-call.

### Step 3b: Link the transcript to the article

So the member can download the transcript from the article page, link it:

```
transcript({ action: "save", seriesId: "<seriesId>", episodeSlug: "<episodeSlug>", articleId: "<id from article_save>" })
```

`episodeSlug` is the one the transcript was **saved** under (`transcript.episodeSlug`), never one made
from the title here: another show that day may hold that slug. If you don't have it, read it with
`transcript({ action: "get", transcriptId })`.

Only `articleId` is sent — the stored raw/corrected text is untouched. Skip this step if
the chain stored no transcript (e.g. publishing a hand-written review). A failure here is
**not** fatal: the article is already created, so report "transcript not linked" and
move on.

### Step 3c: Give the review a cover

The draft is already saved. **Nothing here can fail the review**: any problem is one line in
the report, and you carry on.

1. **Created with a `coverImageUrl`** → skip this step: "Cover: kept the one you gave."
2. **Title card.** `article_media` isn't in the connector, or has no `cover` action → skip to 3, and say nothing about
   it. Else:

   ```
   article_media({ action: "cover", title: "<headline without the series and episode prefix>", highlights: ["<1–3 phrases copied exactly from it>"],
                   kicker: "<articleLabel or series title>", seriesName, brandName, dateLabel: "<e.g. Dec. 28, 2026>",
                   seriesId, articleId: "<id from article_save>" })
   article_save({ action: "update", id: "<id>", coverMediaId: "<media.id>" })
   ```

   Leave `altText` out: a later headline change finds our title card by its default
   (`Title card: …`). Refused (title too long, highlight not in the title) → fix and retry once.
3. **Canva cover.** If a `canva-cover` skill is available in this session, run it on the
   article. It replaces the title card only when its own cover is ready. No such skill → say
   nothing.

An audio cover is made only when the member asked for one, as the very last thing.

### Step 4: Report to the user

The draft is the starting point the writing memory learns from. Any edits the creator makes in the portal before publishing (body or social copy) shape the next episode's draft. Tell them so in the report: "Edit freely; your changes teach the next draft."

Present:

- **The portal URL** — `url` from the response (`https://app.broadbanner.com/app/articles/<slug>`)
- The review `title` and the fact that it is a **DRAFT** (nothing is public yet)
- The `seriesId` / `showId` it's tied to
- A note that the social copy (if any) was attached for reuse when distributing

```
Review published as a DRAFT — nothing is public until you publish it in the portal.

Title:  <title>
Series: <seriesId>  (show: <showId or series-level>)
Draft:  <url>
Transcript: linked — downloadable from the draft page (or: not linked — <reason>)
Cover:  <Canva cover | title card, with the reason if Canva was tried | kept the one you gave>   (leave out if none)

Open the draft to edit and publish. Social copy is attached for distribution.
```

Add the hand-off to both independent checks (`../../references/personality.md` §3):
"Before publishing, open a **new chat** and run `/editorial-check` with the draft link for
editor notes, revise, then open **another new chat** and run `/fact-check` on the
final revision: it verifies quotes against the transcript and every claim against its
source. Order: editorial check → revise → fact-check → fix → publish." Never run either check in this chat.

## Error handling

- **Review file not found:** ask for the correct path; suggest running `episode-review` first.
- **Validation fails (missing title/body):** report exactly what's missing; do not publish
  a partial review.
- **`article_save create` authorization error:** the session isn't entitled — stop and report.
  No Pages/git fallback exists in this plugin.
- **`article_save create` request-shape error:** fail loud; fix the offending argument (usually a
  bad `seriesId`/`showId` or an empty required field) and re-call. Don't retry blindly.
- **`article_save create` transient error:** retry up to 3× with backoff, then report the failure
  — the article markdown is still in context (and the transcript is safe in D1), so the
  user can re-run this skill.

## Why no git / Pages

The old `pages-publish` skill wrote a Jekyll file into the `Pages/` repo, updated an
`index.md`, and opened a GitHub PR. This plugin publishes to the D1-backed member portal
instead: `article_save create` stores the review as a draft the creator edits and publishes from
`app.broadbanner.com`. No local repo, no branch, no PR, no Pages deploy wait — the creator
sees the draft immediately and owns the publish decision.
