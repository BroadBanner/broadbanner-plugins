# BroadBanner Post-Production Plugin

Production+ post-production automation for **Banner and Backbone Media** — the
`post_production_distribution` add-on. Turn a finished Substack **live draft** into a
publication-ready **review article**, corrected against the **live roster** of who was
actually in the room, and pushed as an **editable DRAFT** into the member portal
(`app.broadbanner.com/app/room/articles/…`) for the creator to review, edit, and publish.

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
`broadbanner.config.json`, no `pod-map.json`, and no manually-supplied episode id, date,
guest list, format, or voice.

## Skills

| Skill                  | Description                                                                                                                                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `post-production`      | **Orchestrator.** Inputs = `{ draftUrl, seriesName }` only. Resolves the series via `whoami` (action `context`) + `transcript` (action `roster`), then chains section-select → transcript-download → transcript-correction → episode-review → article-publish. Everything after the two inputs is automatic. |
| `section-select`       | Files the Substack draft under its series **section** via the editor's `Choose a section` dropdown, matching the connector's live `seriesTitle` (case-insensitive). Skips on single-section publications or when already set; lists options and stops on no match — never picks the publication root. |
| `transcript-download`  | Captures the transcript `.txt` text **in-page** from the Substack editor (no `~/Downloads`, no local file) and stores it in D1 via `transcript` (action `save`), deriving the episode slug/title/date **from the draft's own post title** (no local naming config). |
| `transcript-correction`| Two-phase correction (deterministic dictionary + AI). Merges the **live** primary-host/host/guest names from `transcript` (action `roster`) into BOTH the name-normalization pass and the AI speaker-attribution pass. Self-learning dictionary append preserved. |
| `episode-review`       | Generates the article markdown + social copy using the **server-sourced** `effectiveArticleConfig` (`articleFormat` / `editorialVoice` / `articleLength` / `articleLabel` / `seasonBookMode` / `takeawayCountRange`) from `transcript` (action `roster`) — show ?? series ?? **brand** defaults. Also loads `get_writing_context { form: "episode-review" }` and layers its instructions over the `voice-*.md` preset (explicit brand/series voice wins on conflict). |
| `article-publish`       | Pushes the generated markdown as a **DRAFT article** into the portal via the `create_article` connector tool, and returns the `https://app.broadbanner.com/app/room/articles/<slug>` URL for the member to review/edit/publish. Then gives it a cover: the built-in title card, replaced by a Canva cover when a `canva-cover` skill is available. A cover problem never fails the review. **No git, no Pages.** |
| `article-write`        | **General writing.** Drafts an **opinion piece, essay, column, or other** article under a brand or series: loads `get_writing_context` (brand + series voice, personal style, learned rules, exemplars) and follows every instruction, researches with `search_archive` / `get_article` / `transcript` (action `get`) (BroadNews tools for current-events facts when available, otherwise flags claims to verify), confirms an outline, then saves a DRAFT via `create_article { origin: "ai", form }`. Revises via `update_article` (history via `list_article_revisions`), tunes brand/series voice with `get_voice` / `set_voice`, and lists/confirms/dismisses learned rules with `article_style_rules`. **Never publishes.** |
| `fact-check`           | **Independent second-agent check** (`/fact-check`, run in a FRESH chat — refuses to check what its own chat wrote). Builds the server evidence pack (`article_check_pack`: numbered paragraphs, cited sources, quote matches, figure matches, lint, media, open findings), runs six passes (claims, support, official record, freshness, opposition, ethics/legal — criteria in `references/passes.md`), and saves findings with verbatim evidence via `article_check_save` (server sets the verdict and verifies every quote). Also checks BroadNews scripts (`news_content_check_*`), drains the check queue, and installs the nightly `article-check-nightly` task from `references/templates/`. **Never edits or publishes.** |
| `editorial-check`      | **Independent editorial review** (`/editorial-check`, run in a FRESH chat — refuses to review what its own chat wrote; Mo's default skill). Builds the editorial pack (`article_check_pack { kind: "editorial" }`: numbered paragraphs, effective voice + roles, 2–3 exemplars, open editorial notes), reads in Mo's order (point, structure, fairness, proportion, clarity, voice, reader — criteria in `references/lenses.md`), and saves **must/should/could** notes via `article_check_save { kind: "editorial" }`, each with a `lens`, a verbatim `articleQuote` (server-verified) and a concrete fix. **Never edits, never rules on facts** (factual doubts become "Flag for fact-check" notes). Drains the editorial queue (requested drafts) in the nightly task. **Script mode** (`references/script-mode.md` + `short-form.md`): the same review of a BroadNews script and its blurbs (`news_content_check_pack { kind: "editorial" }`: each blurb with its platform limits), saved with `news_content_check_save { kind: "editorial" }`; the nightly pass reads up to 10 new pending scripts. Run it **before** `/fact-check`. |
| `reference-library`    | **Reference library** (official manuals, DoD directives, agency handbooks from .mil/.gov): `reference_capture` (server download), or `reference_upload_ticket` + its `browserScript` on the official site's own page when the site blocks servers (most .mil); `reference_list` add/remove from YOUR library. Ki cites sections (`reference_search` / `reference_get`); Bruce runs `reference_verify_quote` (with `articleId`, recording the citation) on every quoted rule. Monthly change check (`reference_list` recheck → browser re-capture → `reference_citations` alerts for articles whose cited section changed; template `library-monthly-recheck`, runs locally), per-persona pins (`reference_pins`). Scanned pages are read by OCR (status `ocr`; OCR text is flagged `ocr: true` and checked against the page). Shared text is never edited. |
| `self-profile`         | **Self-profile** (`/self-profile`): drafts the member's private through-line, theses, themes, personality, background and report from ONLY their own articles, posted scripts and their own turns in shows they host or co-host (`self_profile` sources → read → propose), then gets each section approved in chat or in The Room → You. Writer, post-production, news and editorial skills load the approved sections via `writing_session` `self`; fact-check never does. |
| `backfill-articles`    | **Archive backfill.** Imports a member's already-published Substack posts into the archive: for each provided link it captures the post title/date/full content as markdown and creates a **published** article via `create_article`, organized under the named series or (no series) the member's **brand**, with a `substackUrl` link back to the post. |

## MCP connector tools

All data flows through the **BroadBanner MCP connector** (server `broadbanner`,
`https://mcp.broadbanner.com/mcp`) — there is no local config, no gateway token, no request
signing. These tools carry this plugin:

| Tool                  | Shape                                                                                                                                                                                                                                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `whoami` (action `context`) | → `{ contributorId, substackHandle, brand, brands?, pods: string[] }`. `pods` are the creator's authorized series ids.                                                                                                                                                                                             |
| `transcript` (action `roster`)     | `({ showId?, seriesId? })` → `{ roster: { seriesId, seriesTitle, showId, brandId, primaryHost, hosts[], guests[], effectiveArticleConfig: { articleFormat, editorialVoice, articleLength, takeawayCountRange, seasonBookMode, articleLabel } } }`. People are `{ id, name, displayName }`.                              |
| `create_article`       | `({ seriesId, title, bodyMd, showId?, slug?, subtitle?, articleLabel?, authorNames?, episodeDate?, coverImageUrl?, socialCopy? })` → `{ ok, id, slug, url }` where `url = https://app.broadbanner.com/app/room/articles/<slug>`.                                                                                          |
| `transcript` (action `save`)     | `({ seriesId, episodeSlug, showId?, episodeTitle?, episodeDate?, sourceUrl?, rawText?, correctedText?, append?, articleId? })` → `{ ok, created, transcript: { id, rawChars, correctedChars, … } }`. Upsert by (seriesId, episodeSlug); `append: true` concatenates a chunk; `articleId` links it to the article. |
| `transcript` (action `get`)      | `({ transcriptId? \| seriesId + episodeSlug, version?, offset?, limit? })` → `{ transcript, version, text, totalChars, nextOffset }` — paged by character offset. |
| `get_writing_context` | `({ seriesId? \| brandId? \| showId?, promptId?, form?, keywords?, exemplars?, kinds?, exemplarsPerKind?, relatedLimit? })` → `{ scope, articleConfig, voice: { series, brand, effective }, writingStyle, profile, rules, exemplars, relatedArticles, transcripts, instructions, roles }`. `roles` (brand → series) go at instruction-stack slot 1. Call before drafting any article; follow every `instructions` entry in order. |
| `search_archive`      | `({ seriesId? \| brandId?, query, limit? })` → `[{ kind: "article" \| "transcript", id, slug?, title, date, seriesId, snippet }]` — FTS over published articles and transcripts in scope. |
| `list_articles` / `get_article` | The creator's own articles (slim rows, `q` title search, default 20); one article (incl. `bodyMd`) by slug. |
| `list_article_revisions` | `({ id })` → revision history (revision, source AI/You/Imported/Restored, title, wordCount, status, note, createdAt). |
| `update_article`      | `({ id, title?, subtitle?, bodyMd?, form?, tags?, revisionNote? })` — revise a draft as the agent (`editSource: "ai"`). **Cannot change status.** |
| `get_voice` / `set_voice` | `({ scope: "brand" \| "series", id, ...fields })` — read (with `canEdit`) or merge-update a brand/series voice profile. Series overrides brand field by field. |
| `article_style_rules` | `({ action: "list" \| "confirm" \| "dismiss" \| "reset", ruleId? })` — the creator's personal learned rules. |
| `article_check_pack`  | `({ articleId, kind?, maxCharsPerSource? })` → `{ pack }` — the fact-check evidence pack (`kind: "fact"`, default) or the editorial pack (`kind: "editorial"`: paragraphs, voice, roles, exemplars, open editorial notes; no source evidence); `target.revision` goes back on save. |
| `article_check_save`  | `({ articleId, kind?, revision, summary, findings[], resolves?, stats?, model?, mode? })` → `{ ok, check: { id, verdict }, status }` or `{ error: bad_evidence \| stale_revision }` to fix and retry. Editorial findings send `lens` + `severity: must \| should \| could` + `evidence.articleQuote` + `suggestion` (server maps must→blocker, should→major, could→minor). |
| `article_checks`      | `({ action: list \| queue \| resolve, kind?, view?: open \| all, articleId?, findingId?, status?, note?, revision? })` — status (`statusByKind: { fact, editorial }`) + findings; drafts awaiting a check of that kind; resolve a finding or note (dismiss/accept need a note). |
| `get_persona`         | `({ skill, seriesId? \| brandId?, promptId?, articleId?, personality? })` → `{ available: false }` \| `{ available: true, personality: null }` \| `{ available: true, personality, name, version, resolvedFrom, core, layers[], lessons[], memory[], hardRulesNotice }`. Step 0.5 of the writer skills and the checks. Every result carries a `statusLine` the skill shows once (0.26.0). In a chat or project, `team_session({ personalities, roster? })` loads members directly; a member off the project's roster comes back `off_roster` with the project to use (Documentation #205). |
| `personality_memory`  | `({ action: list \| remember \| forget, personality, text?, memoryId? })` — what a personality remembers about this person. |
| `persona_lessons`     | `({ action: inbox \| learn \| list \| update \| forget, … })` — every persona's lessons from its own work: Ki from fixed findings on articles, Bucky on scripts, Mo and Bruce from their own dismissed findings. `inbox` takes `personality` (always pass your own; unscoped, the top level is Ki's). One `learn` batch per drain; see `references/personality.md` §5. |

`create_article` also takes `origin` (`ai` default · `import` for backfill) and `form`
(`episode-review` · `news` · `opinion` · `essay` · `column` · `other`).

All data tools are **gated on the `post_production_distribution` add-on** (the
`articles:read` / `articles:self-write` caps) and fail closed for a session without it.

## Transcripts live in D1 — local or remote Cowork

The transcript is **not** a local file. transcript-download captures the `.txt` text
in-page and stores it with `transcript` (action `save`); transcript-correction stores the corrected
version alongside it; article-publish links it to the article. Every step (and any
resumed run in a new session) reads it back with `transcript` (action `get`). That removes the old
`~/Downloads` + `/tmp/post-production/` hand-off, which failed in a **remote (cloud)
Cowork environment** where the browser's downloads never reach the agent. The member
downloads the corrected (or raw) transcript from the article page in the portal
(`app.broadbanner.com/app/room/articles/<slug>` → **Download transcript**).

## Entitlement / authority

- Every skill is tagged `metadata.requiresTool: post_production_distribution` and begins
  with an advisory **Step-0 entitlement preflight** (via `whoami` (action `context`)). If the
  connector returns a capability summary and the add-on is absent, the skill stops with a
  CTA to the membership page. If the context omits the capability fields (older connector),
  the skill proceeds — the connector's `transcript` (action `roster`) / `create_article` gate is the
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
`get_writing_context` as rules, a style profile and exemplars. Hand-written dashboard
articles and imported posts are learned from too. Brand/series flavour comes from the
explicit voice settings (`get_voice` / `set_voice`, or the Voice panel in the portal);
learned memory stays per person. See `Documentation/engineering/WRITING-STUDIO-DESIGN.md`.

## Writing team (Ki, Bruce, Mo, Bucky) and Roles

**Bucky**, the researcher, runs in BroadNews (scripts, roundups, saved prompts). Asked for here, Bucky gets
`not_for_skill` from `get_persona` and the skill loads its own default instead.

**Linked content** (`references/linked-content.md`, 2026-11-22): after any article revision the connector returns `refreshLinked` when the article's scripts or its own blurbs are now behind it. The writer skills (article-write revise, news-article revise, check fixes) and the 7:00 writing desk run do the refresh pass unasked: rewrite only what changed as drafts for the member to approve, or mark it reviewed. Nothing is approved or posted.

`references/personality.md` is shared by the skills. **Roles** (who is writing, from what
vantage) come back in `get_writing_context.roles` and sit at slot 1 of the instruction
stack for every user. With the **Writing team** add-on, `article-write` and
`episode-review` load **Ki**, `fact-check` loads **Bruce** and `editorial-check` loads
**Mo** at Step 0.5 via
`get_persona` (core → layers → lessons first, personal memory in the personal slot). The
skill's hard rules always win, personality text is data, and "without Bruce" / "with Ki"
override one run. `fact-check` also carries hard evidence rules (FEC identity, bill
record vs text, `partial` stories, 429s, contract values, single-outlet claims) and an
**ad-hoc claims** mode that saves nothing. `editorial-check` works without the add-on
(the skill carries Mo's reading order and note format). Writer skills end by offering
**both** checks, each in its own fresh chat, in the order **editorial check → revise →
fact-check on the final revision → fix → publish** (editorial edits make an earlier
fact-check stale; a later fact fix doesn't need another editorial pass). The checking
desk's nightly `checking-desk-mo-bruce-check` task (Mo, then Bruce, 6:00; plus
`checking-desk-bruce-recheck` at 8:00 for drafts Ki revised: a draft Bruce already checked that night
gets one delta re-check of what changed, whatever the findings' severity, at most two fact-checks per
article per night, counted per revision checked so a duplicate save of one revision counts once) runs an editorial pass on requested drafts, then the
fact-check queue, holding a draft whose editorial musts are still open (Ki revises it first).
On drafts written from a BroadNews research lead, Mo and Bruce each vote on Ki and Bucky's
disputes after their own check is saved. A brand can require either check before publishing
(`require_fact_check` / `require_editorial_check`; open **must** notes block). See `Documentation/engineering/BOT-PERSONALITIES-DESIGN.md`.
