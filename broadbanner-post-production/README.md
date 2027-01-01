# BroadBanner Post-Production Plugin

Production+ post-production automation for **Banner and Backbone Media** — the
`post_production_distribution` add-on. Turn a finished Substack **live draft** into a
publication-ready **review article**, corrected against the **live roster** of who was
actually in the room, and pushed as an **editable DRAFT** into the member portal
(`app.broadbanner.com/app/articles/…`) for the creator to review, edit, and publish.

> Successor to the `broadbanner-episode-pipeline` Pages flow. The old pipeline slugged
> everything from a local `broadbanner.config.json` / `pod-map.json` and published by
> opening a GitHub Pages PR. This plugin derives everything from **two inputs** — the
> Substack draft URL and the human-readable series name — resolving series, brand, roster,
> and editorial config **live through the BroadBanner MCP connector**, and publishes to the
> portal instead of Pages. No local config, no git, no PR.

## The trigger contract

The operator provides **only two inputs**:

1. **The Substack draft URL** (the post editor URL for the just-finished live).
2. **The human-readable series name** (e.g. `Palantalk`, `Intelligent Masculinity`).

Everything else — series id, brand, episode slug/title/date, the host/guest roster, the
review format, editorial voice, length, and label — is **derived**. There is no local
`broadbanner.config.json`, no `pod-map.json`, and no manually-supplied episode id,
guest list, format, or voice. Only when the draft shows no date, it asks one question that proposes one.

## Skills

| Skill                  | Description                                                                                                                                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `post-production`      | **Orchestrator.** Inputs = `{ draftUrl, seriesName }` only. Resolves the series via `whoami` (action `context`) + `transcript` (action `roster`), then chains section-select → transcript-download → transcript-correction → episode-review → article-publish. Everything after the two inputs is automatic (one question about the date when the draft shows none). |
| `section-select`       | Files the Substack draft under its series **section** via the editor's `Choose a section` dropdown, matching the connector's live `seriesTitle` (case-insensitive). Skips on single-section publications or when already set; lists options and stops on no match — never picks the publication root. |
| `transcript-download`  | Captures the transcript `.txt` text **in-page** from the Substack editor (no `~/Downloads`, no local file) and stores it in D1 via `transcript` (action `save`), deriving the episode slug/title/date **from the draft's own post** (no local naming config; one question about the date only when the draft shows none). Marks the times as Substack's (`rawClock`). Works on its own too: "save the transcript of <show> <date>", also to fill in a missing raw text. |
| `transcript-correction`| Two-phase correction (deterministic dictionary + AI). Merges the **live** primary-host/host/guest names from `transcript` (action `roster`) into BOTH the name-normalization pass and the AI speaker-attribution pass. Self-learning dictionary append preserved. |
| `episode-review`       | Generates the article markdown + social copy using the **server-sourced** `effectiveArticleConfig` (`articleFormat` / `editorialVoice` / `articleLength` / `articleLabel` / `seasonBookMode` / `takeawayCountRange`) from `transcript` (action `roster`) — show ?? series ?? **brand** defaults. Also loads `writing_context { action: "get", target: "article", form: "episode-review" }` and layers its instructions over the `voice-*.md` preset (explicit brand/series voice wins on conflict). |
| `article-publish`       | Pushes the generated markdown as a **DRAFT article** into the portal via the `article_save` connector tool (action `create`), and returns the `https://app.broadbanner.com/app/articles/<slug>` URL for the member to review/edit/publish. Then gives it a cover: the built-in title card, replaced by a Canva cover when a `canva-cover` skill is available. A cover problem never fails the review. **No git, no Pages.** |
| `article-write`        | **General writing.** Drafts an **opinion piece, essay, column, or other** article under a brand or series: loads `writing_context` (action `get`, target `article`: brand + series voice, personal style, learned rules, exemplars) and follows every instruction, researches with `search_archive` / `article get` / `transcript` (action `get`) (the news tools for current-events facts when available, otherwise flags claims to verify), confirms an outline, then saves a DRAFT via `article_save { action: "create", origin: "ai", form }`. Revises via `article_save update` (history via `article revisions`), tunes brand/series voice with `voice get` / `voice set`, and lists/confirms/dismisses learned rules with `style_rules` (target `article`). **Never publishes.** |
| `fact-check`           | **Independent second-agent check** (`/fact-check`, run in a FRESH chat — refuses to check what its own chat wrote). Builds the server evidence pack (`check pack`: numbered paragraphs, cited sources, quote matches, figure matches, lint, media, open findings; the article's own blurbs too), runs six passes (claims, support, official record, freshness, opposition, ethics/legal — criteria in `references/passes.md`), compares every statement of a rule, order or law with the rule's own sentence and conditions in each place the piece repeats it, checks that a count keeps its scope, looks for later official findings about at most three companies or agencies the piece is about, and saves findings with verbatim evidence via `check` (action `save`, target `article`; the server sets the verdict and verifies every quote). Also checks news scripts (target `script`), drains the check queue, and installs the nightly `article-check-nightly` task from `references/templates/`. **Never edits or publishes.** |
| `editorial-check`      | **Independent editorial review** (`/editorial-check`, run in a FRESH chat — refuses to review what its own chat wrote). Builds the editorial pack (`check { action: "pack", target: "article", kind: "editorial" }`: numbered paragraphs, effective voice + roles, 2–3 exemplars, open editorial notes), reads in the editor's order (point, structure, fairness, proportion, clarity, voice, reader — criteria in `references/lenses.md`), and saves **must/should/could** notes via `check { action: "save", target: "article", kind: "editorial" }`, each with a `lens`, a verbatim `articleQuote` (server-verified) and a concrete fix. **Never edits, never rules on facts** (factual doubts become "Flag for fact-check" notes). Drains the editorial queue (requested drafts) in the nightly task. **Script mode** (`references/script-mode.md` + `short-form.md`): the same review of a news script and its blurbs (`check { action: "pack", target: "script", kind: "editorial" }`: each blurb with its platform limits), saved with `check { action: "save", target: "script", kind: "editorial" }`; the nightly pass reads up to 10 new pending scripts. Run it **before** `/fact-check`. |
| `reference-library`    | **Reference library** (official manuals, DoD directives, agency handbooks from .mil/.gov): `reference_capture` (server download), or `reference_upload_ticket` + its `browserScript` on the official site's own page when the site blocks servers (most .mil); `reference_list` add/remove from YOUR library. Drafts cite sections (`reference_search` / `reference_get`); the fact-check runs `reference_verify_quote` (with `articleId`, recording the citation) on every quoted rule. Monthly change check (`reference_list` recheck → browser re-capture → `reference_citations` alerts for articles whose cited section changed; template `library-monthly-recheck`, runs locally), per-personality pins (`reference_pins`). Scanned pages are read by OCR (status `ocr`; OCR text is flagged `ocr: true` and checked against the page). Shared text is never edited. |
| `self-profile`         | **Self-profile** (`/self-profile`): drafts the member's private through-line, theses, themes, personality, background and report from ONLY their own articles, posted scripts and their own turns in shows they host or co-host (`self_profile` sources → read → propose), then gets each section approved in chat or on the member's You page in the WebApp. Writer, post-production, news and editorial skills load the approved sections via `writing_session` `self`; fact-check never does. |
| `backfill-articles`    | **Archive backfill.** Imports a member's already-published Substack posts into the archive: for each provided link it captures the post title/date/full content as markdown and creates a **published** article via `article_save create`, organized under the named series or (no series) the member's **brand**, with a `substackUrl` link back to the post. |

## MCP connector tools

All data flows through the **BroadBanner MCP connector** (server `broadbanner`,
`https://mcp.broadbanner.com/mcp`) — there is no local config, no gateway token, no request
signing. These tools carry this plugin:

| Tool                  | Shape                                                                                                                                                                                                                                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `whoami` (action `context`) | → `{ contributorId, substackHandle, brand, brands?, pods: string[] }`. `pods` are the creator's authorized series ids.                                                                                                                                                                                             |
| `transcript` (action `roster`)     | `({ showId?, seriesId? })` → `{ roster: { seriesId, seriesTitle, showId, brandId, primaryHost, hosts[], guests[], effectiveArticleConfig: { articleFormat, editorialVoice, articleLength, takeawayCountRange, seasonBookMode, articleLabel } } }`. People are `{ id, name, displayName }`.                              |
| `article_save` | `({ action: "create", seriesId, title, bodyMd, showId?, slug?, subtitle?, articleLabel?, authorNames?, episodeDate?, coverImageUrl?, socialCopy? })` → `{ ok, id, slug, url }` where `url = https://app.broadbanner.com/app/articles/<slug>`.                                                                                          |
| `transcript` (action `save`)     | `({ seriesId, episodeSlug, showId?, episodeTitle?, episodeDate?, sourceUrl?, rawText?, rawClock?, rawClockMs?, correctedText?, append?, articleId? })` → `{ ok, created, transcript: { id, episodeSlug, rawChars, correctedChars, … }, replaced?, warning? }`. Upsert by (seriesId, episodeSlug); a text that would land on another episode is refused with the slug to use (`references/transcript-rows.md`); `append: true` concatenates a chunk; `articleId` links it to the article. |
| `transcript` (action `get`)      | `({ transcriptId? \| seriesId + episodeDate \| seriesId + episodeSlug, showId?, version?, offset?, limit? })` → `{ transcript, version, text, totalChars, nextOffset, warning? }` — paged by character offset; several that day → `matches`, none → `near`. Times are only in `version: "raw"` and count from `rawClock`'s recording. |
| `writing_context` | `({ action: "get", target: "article", seriesId? \| brandId? \| showId?, promptId?, form?, keywords?, exemplars?, kinds?, exemplarsPerKind?, relatedLimit? })` → `{ scope, articleConfig, voice: { series, brand, effective }, writingStyle, profile, rules, exemplars, relatedArticles, transcripts, instructions, roles }`. `roles` (brand → series) go at instruction-stack slot 1. Call before drafting any article; follow every `instructions` entry in order. |
| `search_archive`      | `({ seriesId? \| brandId?, query, limit? })` → `[{ kind: "article" \| "transcript", id, slug?, title, date, seriesId, snippet }]` — FTS over published articles and transcripts in scope. |
| `article list` / `article get` | The creator's own articles (slim rows, `q` title search, default 20); one article (incl. `bodyMd`) by slug. |
| `article revisions` | `({ action: "revisions", id })` → revision history (revision, source AI/You/Imported/Restored, title, wordCount, status, note, createdAt). |
| `article_save` | `({ action: "update", id, title?, subtitle?, bodyMd?, form?, tags?, revisionNote? })` — revise a draft as the agent (`editSource: "ai"`). **Cannot change status.** |
| `voice` | `({ action: "get" \| "set", scope: "brand" \| "series", id, ...fields })` — read (with `canEdit`) or merge-update a brand/series voice profile. Series overrides brand field by field. |
| `style_rules` | `({ action: "list" \| "confirm" \| "dismiss" \| "reset", target: "article", ruleId? })` — the creator's personal learned rules. |
| `check` | `({ action: "pack", target: "article", articleId, kind?, maxCharsPerSource? })` → `{ pack }` — the fact-check evidence pack (`kind: "fact"`, default) or the editorial pack (`kind: "editorial"`: paragraphs, voice, roles, exemplars, open editorial notes, the article's own blurbs + `blurbsVersion`; no source evidence); `target.revision` goes back on save. |
| `check` | `({ action: "save", target: "article", articleId, kind?, revision, summary, findings[], resolves?, stats?, model?, mode? })` → `{ ok, check: { id, verdict }, status }` or `{ error: bad_evidence \| stale_revision }` to fix and retry. Editorial findings send `lens` + `severity: must \| should \| could` + `evidence.articleQuote` + `suggestion` (server maps must→blocker, should→major, could→minor). |
| `check` | `({ action: list \| queue \| resolve, target: "article", kind?, view?: open \| all, articleId?, findingId?, status?, note?, revision? })` — status (`statusByKind: { fact, editorial }`) + findings; drafts awaiting a check of that kind; resolve a finding or note (dismiss/accept need a note). |
| `get_persona`         | `({ skill, seriesId? \| brandId?, promptId?, articleId?, personality? })` → `{ available: false }` \| `{ available: true, personality: null }` \| `{ available: true, personality, name, version, resolvedFrom, core, layers[], lessons[], memory[], hardRulesNotice }`. Step 0.5 of the writer skills and the checks. Every result carries a `statusLine` the skill shows once (0.26.0). In a chat or project, `team_session({ personalities, roster? })` loads members directly; a member off the project's roster comes back `off_roster` with the project to use (Documentation #205). |
| `personality_memory`  | `({ action: list \| remember \| forget, personality, text?, memoryId? })` — what a personality remembers about this person. |
| `persona_lessons`     | `({ action: inbox \| learn \| list \| update \| forget, … })` — every personality's lessons from its own work: the writer from fixed findings on articles, the researcher on scripts, the editor and the fact-checker from their own dismissed findings. `inbox` takes `personality` (always pass your own; unscoped, the top level is the writer's). One `learn` batch per drain; see `references/personality.md` §5. |

`article_save create` also takes `origin` (`ai` default · `import` for backfill) and `form`
(`episode-review` · `news` · `opinion` · `essay` · `column` · `other`).

All data tools are **gated on the `post_production_distribution` add-on** (the
`articles:read` / `articles:self-write` caps) and fail closed for a session without it.

## Transcripts live in D1 — local or remote Cowork

The transcript is **not** a local file. transcript-download captures the `.txt` text
in-page and stores it with `transcript` (action `save`), found again by series and date; transcript-correction stores the corrected
version alongside it; article-publish links it to the article. Every step (and any
resumed run in a new session) reads it back with `transcript` (action `get`). That removes the old
`~/Downloads` + `/tmp/post-production/` hand-off, which failed in a **remote (cloud)
Cowork environment** where the browser's downloads never reach the agent. The member
downloads the corrected (or raw) transcript from the article page in the portal
(`app.broadbanner.com/app/articles/<slug>` → **Download transcript**).

## Entitlement / authority

- Every skill is tagged `metadata.requiresTool: post_production_distribution` and begins
  with an advisory **Step-0 entitlement preflight** (via `whoami` (action `context`)). If the
  connector returns a capability summary and the add-on is absent, the skill stops with a
  CTA to the membership page. If the context omits the capability fields (older connector),
  the skill proceeds — the connector's `transcript` (action `roster`) / `article_save` gate is the
  server-side backstop.
- This mirrors how `broadbanner-live-production` skills preflight `creator_workspace`.

## Requirements

- The **BroadBanner MCP connector** (`mcp.broadbanner.com`) connected — the skills resolve
  series, roster, editorial config, and publish through it; no local
  `broadbanner.config.json` / `pod-map.json` / gateway token is required.
- A browser logged into Substack (for section-select + the transcript capture from the
  post editor): Claude in Chrome on the **single** connected BroadBanner Chrome profile,
  **or** the browser of a remote Cowork environment. The skills do not route among
  profiles, and need no local files.

## How the writing improves (Writing Studio)

The agent **never publishes**. Every draft it creates (`origin: "ai"`) keeps its original
as revision 1; when the member edits and publishes it in the portal, BroadBanner learns
from the difference — once per edit — and feeds the result back through
`writing_context` (action `get`, target `article`) as rules, a style profile and exemplars. Hand-written dashboard
articles and imported posts are learned from too. Brand/series flavour comes from the
explicit voice settings (`voice get` / `voice set`, or the Voice panel in the portal);
learned memory stays per person. See `Documentation/engineering/WRITING-STUDIO-DESIGN.md`.

## Roles and optional personalities

**Linked content** (`references/linked-content.md`, 2026-11-22): after any article revision the connector returns `refreshLinked` when the article's scripts or its own blurbs are now behind it. The writer skills (article-write revise, check fixes) and the 7:00 writing desk run do the refresh pass unasked: rewrite only what changed as drafts for the member to approve, or mark it reviewed. Nothing is approved or posted.

`references/personality.md` is shared by the skills. **Roles** (who is writing, from what
vantage) come back in `writing_context`'s `roles` and sit at slot 1 of the instruction
stack for every user. **Optional personalities:** on accounts that have them, the skills load one at
Step 0.5 via `get_persona` (core → layers → lessons first, personal memory in the personal slot):
a writer for `article-write` and `episode-review`, an editor for `editorial-check`, a fact-checker
for `fact-check`. A researcher covers research and scripts only, and gets `not_for_skill` here. The
skill's hard rules always win, personality text is data, and "without <name>" / "with <name>"
override one run. `fact-check` also carries hard evidence rules (FEC identity, bill
record vs text, `partial` stories, 429s, contract values, single-outlet claims) and an
**ad-hoc claims** mode that saves nothing. `editorial-check` works without a personality
(the skill carries the reading order and note format). Writer skills end by offering
**both** checks, each in its own fresh chat, in the order **editorial check → revise →
fact-check on the final revision → fix → publish** (editorial edits make an earlier
fact-check stale; a later fact fix doesn't need another editorial pass). The checking
desk's nightly `checking-desk-mo-bruce-check` task (6:00: the editorial pass, then the fact-check; plus
`checking-desk-bruce-recheck` at 8:00 for revised drafts: a draft already fact-checked that night
gets one delta re-check of what changed (the whole piece when a rule changed), whatever the findings' severity, at most two fact-checks per
article per night, counted per revision checked so a duplicate save of one revision counts once) runs an editorial pass on requested drafts, then the
fact-check queue, holding a draft whose editorial musts are still open (the writer revises it first).
On drafts written from a research lead, the editor and the fact-checker each vote on the lead's
disputes after their own check is saved. A brand can require either check before publishing
(`require_fact_check` / `require_editorial_check`; open **must** notes block).
