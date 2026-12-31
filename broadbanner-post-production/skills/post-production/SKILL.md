---
name: post-production
description: "Turn a finished Substack live draft into an editable article DRAFT in the member portal — from two inputs. Use when the user says 'run post-production', 'process this show', 'write the review for this live', or provides a Substack draft URL plus a series name. Resolves the series, brand, roster, and editorial config LIVE via the BroadBanner MCP connector, then chains transcript download → correction → review generation → portal publish. Everything else is derived; it asks for the date only when the draft shows none. Production+ add-on (post_production_distribution)."
metadata:
  requiresTool: post_production_distribution
---

# Post-Production (orchestrator)

Run the complete post-production chain from a finished Substack **live draft** to an
**editable article DRAFT** in the member portal (`app.broadbanner.com/app/articles/<slug>`).
This skill orchestrates five standalone skills in sequence, carrying context forward.

This is the successor to the retired `episode-pipeline` orchestrator. The critical
difference is the **trigger contract**: the old pipeline read a local
`broadbanner.config.json` / `pod-map.json` and took episode id / date / guests / format /
voice as inputs. This skill derives **all of that** from two inputs, resolving everything
live through the **BroadBanner MCP connector** (server `broadbanner`).

## The trigger contract (read this first)

The operator provides **exactly two inputs**:

| Input        | Required | Example                                                  | Notes                                                        |
| ------------ | -------- | -------------------------------------------------------- | ----------------------------------------------------------- |
| `draftUrl`   | Yes      | `https://sickofthis.substack.com/publish/post/192891809` | The Substack **draft** editor URL for the just-finished live |
| `seriesName` | Yes      | `Palantalk`                                              | The human-readable series name, as the operator types it     |

Do **not** ask for an episode number, guest list, review format, editorial voice,
series id, or brand. Every one of those is resolved for you below. The **date** comes from the draft; when
the draft shows none, transcript-download asks one question that proposes it ("Was this live today,
2026-12-30?"). If the user offers
extra hints (e.g. a guest name), you may carry them as confirmation, but never *require*
them — the roster and editorial config are authoritative.

## What this skill does

It contains no processing logic itself. It coordinates five skills in order, passing
outputs forward as inputs. Each skill has its own `SKILL.md` — read that skill's
instructions when you reach its step.

```
Step 0  Resolve the series (writing_session scopes → one transcript action roster)
Step 1  section-select        → file the draft under the section named seriesTitle
Step 2  transcript-download   → derive slug/title/date from the draft, download the .txt
Step 3  transcript-correction → correct against the LIVE roster (transcript action roster)
Step 4  episode-review        → generate review + social copy using effectiveArticleConfig
Step 5  article-publish        → article_save  → editable DRAFT in the portal
```

## Step 0 — Entitlement preflight + series resolution

### Step 0a — Entitlement preflight (no call)

Follow `../../references/preflight.md` before any browser work: if this connector has
`writing_session` / `transcript` (action `roster`) / `article_save create`, carry on; if not, stop with
"⚠️ Post-production publishing is the **Production+** add-on
(`post_production_distribution`). Add it from
https://app.broadbanner.com/pricing/membership. Nothing was generated or published."

### Step 0b — Resolve the series from `seriesName` (two calls, not one per series)

1. `writing_session({ skill: "post-production", include: ["scopes"] })` → `scopes.series[]`
   (`id`, `title`, `brand_id`), every series this creator can file under, with titles.
   (Older connector without it: fall back to `whoami` (action `context`) + `transcript` (action `roster`) per
   `pods` id.)
2. Match `seriesName` against `scopes.series[].title` **case-insensitively** (trim
   whitespace; ignore surrounding punctuation). Prefer an exact case-insensitive equality;
   fall back to a unique containment match only if no exact match exists.
3. **Resolution outcomes:**
   - **Exactly one match** → call `transcript({ action: "roster", seriesId })` **once**, for that series.
     Capture `{ seriesId, seriesTitle, showId, brandId, primaryHost, hosts, guests,
     effectiveArticleConfig }` from its `roster` and carry all of it forward. This is the
     single source of truth for the rest of the run. It answers only for a series the member
     hosts: on any "not found" answer from it **stop** with one line,
     "You don't host this series, so I can't read its roster. Nothing was generated." Never
     retry with another id.
   - **No match** → **stop.** List the candidate series titles and ask the operator to
     re-type the series name (or fix the spelling):
     ```
     No series matches "SERIES NAME". You host:
       - Series title A
       - Series title B
     Re-run with one of these series names.
     ```
   - **Ambiguous (2+ matches)** → **stop.** List the matching series titles and ask the
     operator to disambiguate. Never guess.

> The resolved roster's `showId` is the specific show instance for this review — pass it
> through to `transcript` (action `roster`) re-calls (via `showId`) and to `article_save create`
> (`showId`, so the portal ties the review to the correct show). If the roster carries no
> `showId` (series-level only), fall back to `seriesId` everywhere and omit `showId` on
> publish.

Announce the resolved series before proceeding, e.g. `Resolved "Palantalk" →
seriesId=babm-palan, brand=babm, format=summary, voice=data-fact.`

### Step 0c — Find the browser signed in to the draft's publication

Follow `../../references/account-routing.md` §2–§4 once, with the targets in section-select's "Which browser" section
(probe for your own handle; only if none matches, probe once more for the brand's handle from the resolved `brandId`;
the `draftUrl`'s host must match an `adminOf` entry). Steps 1–2
both use the match. No match → stop with §4's line before touching the draft. At the end of Step 2, close the probe
tabs and put the Chrome profile selection back (§6).

## Step 1 — Section Select

**Skill:** `../section-select/SKILL.md`

**Purpose:** A live-recording draft lands in the publication root with the toolbar reading
**`Choose a section`**. Before touching the transcript, open the section dropdown and pick
the section whose name matches the resolved **`seriesTitle`** (case-insensitive) — the
Substack section is named after the series. Skip cleanly when the publication has no
section selector (single-section publications) or the correct section is already set.
Never pick the publication-root entry; on no match, list the sections and stop.

**Carry in:** `draftUrl`, resolved `{ seriesId, seriesTitle, brandId }`.

**Carries forward:** nothing new (the browser is now on the draft, which Step 2 reuses).

## Step 2 — Transcript Download

**Skill:** `../transcript-download/SKILL.md`

**Purpose:** Capture the raw transcript `.txt` text **in-page** from the Substack draft and
store it in D1 (`transcript` (action `save`)), **deriving the episode slug/title/date from the
draft's own post title** — not from any local config. No `~/Downloads`, no local file.

**Carry in:** `draftUrl`, resolved `{ seriesId, seriesTitle, brandId, showId }`.

**Carries forward:** `transcriptId` (the D1 transcript), `episodeSlug` (**the one the save
returned**; every later step uses it, never one made from the title again), `episodeTitle`,
`episodeDate`, raw line count.

## Step 3 — Transcript Correction

**Skill:** `../transcript-correction/SKILL.md`

**Purpose:** Two-phase correction. Phase 0 calls `transcript` (action `roster`) for the resolved
series/show and merges the **live** primary-host / host / guest names into BOTH the
deterministic name-normalization pass AND the AI speaker-attribution pass — instead of
relying only on the static `corrections-dictionary.json`. The self-learning dictionary
append is preserved for genuinely new spellings.

**Carry in:** `transcriptId`, resolved `{ seriesId, showId, seriesTitle }`,
`episodeSlug`, `episodeTitle`, `episodeDate`, and (from the roster you already have)
`primaryHost`, `hosts[]`, `guests[]` so the skill needn't re-call unless it wants to
refresh.

**Carries forward:** `transcriptId` (corrected text now stored alongside the raw), confirmed speaker
names, any flagged sections.

## Step 4 — Episode Review

**Skill:** `../episode-review/SKILL.md`

**Purpose:** Generate the publication-ready review markdown + social copy using the
**server-sourced** `effectiveArticleConfig` from the resolved roster — `articleFormat`
(structural template), `editorialVoice` (tone), `articleLength`, `takeawayCountRange`,
`seasonBookMode`, and `articleLabel` — instead of any local `broadbanner.config.json`.

**Carry in:** `transcriptId` (corrected text), resolved `{ seriesId, seriesTitle, primaryHost,
hosts, guests, effectiveArticleConfig }`, `episodeSlug`, `episodeTitle`, `episodeDate`.

**Carries forward:** the review markdown, `transcriptId`, `seoTitle`, `subtitle`, `bodyMd`,
`socialCopy`, `articleLabel`, `authorNames` (from `primaryHost` / `hosts`).

**Personality + Roles.** episode-review runs its Step 0.5 (`get_persona({ skill: "episode-review", seriesId })`; skipped silently without the add-on) and applies the series/brand **Roles** from the writing context at slot 1. Pass through any one-run override from the user's request ("without <name>", "with <name>").

**Writing memory + voice.** episode-review loads `writing_context({ action: "get", target: "article", showId, form: "episode-review", keywords })` before writing (its Step 3b). That carries the brand/series voice settings, the creator's learned word choices, cuts, length and sign-off, and examples of their published reviews and social copy (same series first). Every review the creator edits and publishes improves the next one.

## Step 5 — Review Publish

**Skill:** `../article-publish/SKILL.md`

**Purpose:** Push the generated markdown as an **editable DRAFT** into the member portal
via the `article_save create` connector tool, give it a cover (optional: a failure never stops the
chain), and return the portal URL. **No git, no Pages.**

**Carry in:** everything from Step 4 plus `seriesId`, `showId`, `episodeDate`,
`episodeSlug`, `transcriptId` (linked to the new article so it's downloadable there).

**Carries forward:** `{ ok, id, slug, url }` from `article_save create` — the
`https://app.broadbanner.com/app/articles/<slug>` URL for the member to review/edit/publish.

## After the chain completes

Report the full summary:

```
Post-production complete for <seriesTitle> — <episodeTitle>

Resolved:    seriesId=<seriesId>, brand=<brandId>, show=<showId or series-level>
Section:     <seriesTitle> (set | already set | n/a — single-section publication)
Config:      format=<articleFormat>, voice=<editorialVoice>, label=<articleLabel>
Transcript:  stored in BroadBanner (<transcriptId>; raw <rawChars> / corrected
             <correctedChars> chars) — corrected against live roster
             (primary host <name>; hosts <…>; guests <…>)
             (raw 0 → "Raw text: missing, so this episode has no times")
Published:   DRAFT → <url>  (transcript downloadable from the draft page)
Cover:       <article-publish's cover line; leave out if none>

Next: open the review in the portal to edit and publish. It is a DRAFT — nothing is
public until you publish it there. Before publishing: in a new chat run
/editorial-check with the draft link, revise, then in another new chat run
/fact-check on the final revision. Order: editorial → revise → fact-check →
fix → publish.
```

## Resuming from a step

If the user says "start from correction" or "just regenerate the review," skip the earlier
steps and pick up the chain. You still need Step 0's resolution (the roster + config), so
run Step 0 regardless — it's a cheap connector call and it's the source of truth every
later step depends on. Then:

| Resume from            | What you need                                                     |
| ---------------------- | ---------------------------------------------------------------- |
| Step 1 (section)       | `draftUrl` + browser logged into Substack                        |
| Step 2 (download)      | `draftUrl` + browser logged into Substack                        |
| Step 3 (correction)    | the stored raw transcript — `transcript({ action: "get", seriesId, episodeDate, version: "raw" })` |
| Step 4 (review)        | the stored corrected transcript — `transcript({ action: "get", …, version: "corrected" })` |
| Step 5 (publish)       | the review markdown (in context) + `seriesId` / `showId` / `episodeSlug` |

Because the transcript lives in D1, a resume works from **any** session or environment —
local or remote — with nothing carried over on disk. Find it by series and date
(`../../references/transcript-rows.md`, "Find a stored one"), **never by a slug made from the title**,
and compare its `sourceUrl` with `draftUrl` before using it: another show that day is a different
episode. Skip the capture only when it is this post's row and its raw text is stored
(`rawChars` above 0). Then use that row's `episodeSlug` and `episodeDate`.

## Error handling

- **Series not resolved (no/ambiguous match):** handled in Step 0b — list candidates and
  stop. Never guess a series.
- **Entitlement absent:** Step 0a stops with the membership CTA before any work (no tool call needed: the tools are missing).
- **A connector tool returns an authorization error:** the session isn't entitled to
  `post_production_distribution` (or lacks a scheduling/creator role for this series).
  Stop and report — there is no direct-API fallback.
- **Step failure:** report which step failed and why. The user can fix and resume with
  "start from step N" — Step 0's resolution re-runs cheaply each time.
- **Section not matched:** Step 1 lists the publication's sections and stops — never
  guess a section and never file the post under the publication root. Fix the series
  title / section name so they agree, then resume from Step 1.
- **Browser not available:** Steps 1–2 need browser access to the Substack editor — a
  Chrome profile with the Claude extension, the Claude app's browser, or the browser of a
  remote Cowork environment (each probed the same way, Step 0c). If none is signed in to
  the draft's publication, report `account-routing.md` §4's line: "No open browser is
  signed in as … Nothing was changed."
- **Transcript too short:** if the downloaded transcript is under ~100 lines, warn — the
  download may have failed or the recording is very short.
