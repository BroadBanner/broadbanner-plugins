---
name: article-write
description: "Write or revise an opinion piece, essay, column, or other article in a brand or series voice, saved as an editable DRAFT in the member portal. Use when the user says 'write an opinion piece', 'draft an essay', 'write my column', 'help me write an article for' a series or brand, or 'revise my draft'. Loads the series/brand voice, learned style rules, and exemplars via writing_context, researches the archive, confirms an outline, then saves via article_save. Also tunes voice settings and learned rules. Never publishes. Production+ add-on (post_production_distribution)."
metadata:
  requiresTool: post_production_distribution
---

# Article Write

Write a general article — **opinion**, **essay**, **column**, or **other** — under one of
the creator's brands or series, in that scope's voice, and save it as an editable
**DRAFT** in the member portal. Also revise existing drafts, tune brand/series voice
settings, and manage what the system has learned about the creator's writing.

The system learns from what the creator **accepts**: drafts they edit and publish in
the member portal (`app.broadbanner.com/app/articles`), articles they write by hand, and imported posts. This
skill's job is to produce a strong first draft and get it in front of the creator — the
creator's edit-and-publish is the signal that improves the next draft.

## Hard rules

- **Never publish.** Every article this skill creates is a DRAFT. `article_save update` cannot
  change status, and you must not ask another tool to. Always end by telling the user to
  edit and publish in the portal.
- **A published article is never changed live.** Revising one saves an unpublished update
  (`pending.version` in the reply; `article get` returns its text as `pending`: revise that,
  not the live `article`). Tell the member readers still see the published version until they
  press **Publish update** on the article's page, and that their Substack post needs the new text too.
- **Never copy exemplar facts.** Exemplars teach voice, structure and rhythm. Their
  claims, quotes, numbers and events belong to other pieces — do not reuse them.
- **Never invent facts, quotes, or sources.** Unverified claims about current events are
  flagged for the user (see Step 4).
- **Keep a rule's conditions.** When you state a rule, order or law, keep every condition (only if, unless, except, who,
  from when), also in the headline, scripts and blurbs. No room for the condition: say that there are conditions.
  **Keep a count's scope:** of whom, where, since when, and by whose count when that is disputed or the only source.
  No room: leave the number out.
- **The member's own account is a source.** What the member typed or attached as their own account of events may be
  used without a citation, attributed to them.
  **A member's statement** is what the member themself did, saw, heard, felt or said at the time,
  attributed to them, in the first or third person ("I read it aloud", "Rivera said they read it aloud").
  **A fact about the world that the member only tells us isn't one**, even after "Rivera said": a figure, a law,
  somebody's record, what happened elsewhere. It needs its own source, or it is flagged as uncited like any other.
  Never add a feeling, detail or quote they didn't give, and never cut or weaken their account only because it has no
  source. Text they pasted from somebody else is that person's claim, not theirs.
- **Say once in the piece who the member is to it:** name them as its writer or as the one whose own account
  this piece is built on ("This piece is built on Dana Rivera's own account"), or write an "I" that is clearly the
  writer's. A reader needs it, and a checker without the account has nothing else to go by.

## Step 0 — Entitlement preflight (no call)

Follow `../../references/preflight.md`: if this connector has the tools this skill uses,
carry on; if not, stop with "⚠️ Article writing is part of the **Production+** add-on
(`post_production_distribution`). Add it from
https://app.broadbanner.com/pricing/membership. Nothing was written." Don't call
`whoami` (action `context`) just to check.

## Step 0.5 — Load personality

Start every run with ONE call: `writing_session({ skill: "article-write" })` (add
`seriesId | brandId`, `form`, `keywords` once known; in Revise mode `articleId` plus its
`seriesId | brandId`). It returns `persona` (as `get_persona`), `scopes` (your series with
titles and brands), `writing` (as Step 3's writing context), `checks` and `lessons`, each
fail-soft. Without the tool, fall back to the separate calls. Read
`../../references/personality.md` (§2) and honour one-run overrides ("without <name>",
"with <name>"). Show the `statusLine` once; when no personality comes back, carry on. When one is returned (usually the **writer**), its
core → layers → lessons go first in the instruction stack and its memory goes in the
personal slot. With the writer loaded, drain the lesson inbox next (`personality.md` §5): one call to
read it, one to learn. The hard rules above always win.

## Route the request first

Decide which mode the user wants before doing anything else:

| The user wants…                                           | Go to |
| --------------------------------------------------------- | ----- |
| A review of a specific episode / live show                | Hand off to the `post-production` chain (or `episode-review` if a corrected transcript is ready). Not this skill. |
| A sourced news story / roundup with citations             | If a `news-article` skill is installed and this connector has `news_search_stories`, hand off to it. Otherwise write it here as `form: "other"` and flag every factual claim for verification. |
| A new opinion / essay / column / other piece              | Steps 1–8 below. |
| Changes to a draft that already exists                    | **Revise mode**: `references/revise-mode.md`. |
| Follow-up blurbs for a PUBLISHED article ("more blurbs", "sets 2–4", "keep it going this week") | **Follow-up sets**: `references/follow-up-sets.md`. The researcher writes them, not the writer. |
| "Make this series sound more X" / "our brand never says Y" | **Voice tuning**: `references/voice-and-rules.md`. |
| "What have you learned about my writing?"                 | **Learned rules**: `references/voice-and-rules.md`. |

## Step 1 — Resolve the scope (brand or series)

From `writing_session` `scopes` (`series[]` with titles, `brands[]`, `defaultBrandId`):

- The user named a series → match it case-insensitively against `scopes.series[].title`.
  Capture its `id` as `seriesId`. Never call `transcript` (action `roster`) per series to find titles.
- The user named a brand, or the piece isn't tied to one series → use the brand. Capture
  the **short** `brandId` (e.g. `sotsp`, `babm`).
- Ambiguous (several brands, or the name matches several series, or nothing named and
  the creator has more than one option) → **ask**. List the candidates. Do not guess.

Use exactly one of `seriesId` or `brandId` for the rest of the run.

## Step 2 — Pick the form

`form` is one of `opinion` | `essay` | `column` | `other`. Infer it from the request
("op-ed", "hot take" → opinion; "long-form reflection", "explainer" → essay; "my weekly
column", a recurring series feature → column). If it's unclear, ask with a one-line
description of each. The form selects the reference file in Step 6:

```
article-write/references/format-opinion.md
article-write/references/format-essay.md
article-write/references/format-column.md
```

For `other`, there is no format file: follow the user's stated shape and the writing
context alone.

## Step 3 — Load the writing context (required, before any drafting)

Call `writing_session({ skill: "article-write", seriesId | brandId, form, keywords,
include: ["writing"] })` (or `writing_context get` with the same arguments). `keywords` = 3–10
topic words from the request. It returns the effective `articleConfig`, the brand + series `voice` (and the merged
`effective` voice), the creator's personal `writingStyle`, learned `profile` + `rules`,
`exemplars`, `relatedArticles`, recent `transcripts`, and an ordered `instructions` list.

- **Roles first (slot 1, every user).** Apply `roles` (brand → series, most specific
  last) as described in `../../references/personality.md` §1, above the voice. If the writer was
  loaded in Step 0.5, its layers already carry them; don't repeat them.
- **Follow ALL `instructions`, in order.** They are already layered: series voice →
  brand voice → personal explicit style → learned rules → style profile. Where a brand or
  series voice setting conflicts with a learned personal rule, the voice setting wins.
- **Read the exemplars for voice** — sentence length, openings, how arguments turn,
  diction, sign-offs. Pinned exemplars are the scope's "write like these" pieces; weight
  them most. Never lift their facts, quotes or claims.
- Note the `voice.effective` `signoff`, `preferredTerms`, and `dontRules` — check the
  draft against them in Step 7.

- **`seriesLedger`** (series scope): facts this series has already settled. Use each
  `correction`'s correct version, never the claim it replaced. Don't repeat an
  `unsupported` claim without a new source. A `verified` claim can be reused with its source.

If the call returns 403, the creator can't author under that scope: say so and return to
Step 1. If it fails for another reason, report it and stop — do not draft blind.

## Step 4 — Research

Background from the creator's own archive:

1. `search_archive({ seriesId | brandId, query, limit: 10 })` with the topic. It returns
   article and transcript hits with snippets.
2. Open the most relevant few: `article({ action: "get", slug })` for articles,
   `transcript({ action: "get", transcriptId, version: "corrected" })` for transcripts (page with
   `nextOffset`). Use them to keep the piece consistent with what the series has already
   said, to reference past episodes/pieces, and to quote hosts accurately.
   `relatedArticles` / `transcripts` from Step 3 are good starting points too.

**Rules from official documents** (a field manual, DoD directive, agency handbook): search
the member's reference library first with `reference_search`, read the section with
`reference_get`, and cite it by section with the returned `citation` (it names the version),
never a news story's paraphrase. Not in the library → offer to add it (`reference-library`).
Check `get_persona`'s `referencePins` first: those are the documents the member wants used.
After `article_save create`, run `reference_verify_quote` with the `articleId` on each quoted rule
(it records the citation; a section cited without a quote → `reference_citations` `record`).

Factual claims about **current events** (dates, figures, who did what this week):

- If this connector has `news_search_stories`, ground those claims with the news
  tools (`news_search_stories`, then `news_get_story` for full text) and keep the
  supporting links for the user.
- Otherwise do **not** assert them from memory as settled fact. Write them carefully and
  collect them in a **"Claims to verify"** list (claim + why it needs checking) that you
  show the user with the draft. Do not put this list in `bodyMd`.

## Step 5 — Propose an outline and angle; confirm

Before writing the full draft, show the user:

- **Working title** and **subtitle**
- **Angle** — the one-sentence argument or through-line
- **Outline** — the section/beat list, following the form's structure
- **Key sources** — archive pieces and transcripts you'll draw on
- Any scope or form assumption you made

Wait for confirmation or changes. If the user said "just write it", proceed but still
state the angle in one line.

## Step 6 — Draft

Load the one matching `references/format-<form>.md` (skip for `other`) and write the
piece in markdown:

- Structure, length and opening/closing per the format file, adjusted by
  `articleConfig.articleLength` when set.
- **Article template:** if `voice.effective.template` is set (the series' template, else
  the brand's), it **replaces the format file's structure**. Use its section headings in
  its order, fill every `[bracketed note]` with content for this piece, and never leave a
  bracket or a guidance note in the output. Length and voice rules still apply.
- Voice per the Step 3 instructions and exemplars (the format file governs shape; the
  writing context governs voice — on conflict, the writing context wins).
- `title` and `subtitle` are separate fields — do not repeat them as an H1 in `bodyMd`.
- **`subtitle` is at most 200 characters** (Substack's hard limit; the tool rejects longer). Write
  one sentence that fits. Never cut it off mid-thought.
- End with the scope's `signoff` if one is set.

## Step 7 — Self-check, then save as a draft

Check before saving:

- [ ] Every `instructions` item honoured; no `dontRules` term or phrase present
- [ ] `preferredTerms` used in place of the terms they replace
- [ ] No fact, quote or number taken from an exemplar
- [ ] Every quote traceable to a transcript, an article or the member's account you actually read
- [ ] Current-events claims either grounded in stored news stories or on the "Claims to verify" list
- [ ] Length and structure match the format file
- [ ] Every active lesson from Step 0.5 applied (they are this writer's past fixes)
- [ ] None of an editor's usual cuts: stock or AI-pattern lines, a recap ending, bold run-in labels,
      first person where the voice doesn't use it
- [ ] No claim the `seriesLedger` corrected or found unsupported, in its old form
- [ ] No corrections or update log in the draft; at most 30 distinct `[n]` citations

Then:

```
article_save({
  action: "create",
  origin:   "ai",
  form:     "<opinion|essay|column|other>",
  seriesId: "...",            // OR brandId — never both
  title:    "...",
  subtitle: "...",            // optional
  bodyMd:   "...",
  tags:     ["...", "..."],   // 2–6 topic tags
})
```

It returns `{ ok, id, slug, url }`. Retry transient/5xx errors up to 3× with backoff; on
an authorization error stop and report; on a request-shape error fix the argument and
re-call once.

## Step 8 — Report

```
Draft saved — nothing is public until you publish it.

Title:  ...
Form:   opinion · Series: ...  (or Brand: ...)
Draft:  https://app.broadbanner.com/app/articles/...

Claims to verify: (list, or "none")

Edit it in the portal and publish when it's right — your edits are how BroadBanner
learns your voice for the next draft. Or tell me what to change and I'll revise it.
```

If a personality was loaded, add the line it calls for (e.g. "Written with <name> (v3,
brand:babm)") and, with the writer, its after-draft report (source table, weakest claims, what
can and can't be defended).

Then offer the two independent checks (`../../references/personality.md` §3), each in
its own **new chat**:

- **Editorial check:** "Open a new chat and run `/editorial-check` with the draft
  link. It reads whether the piece works and files must/should/could notes in the portal."
- **Fact-check:** "Then, on the final revision, open another new chat and run
  `/fact-check` with the draft link. It checks every claim, quote and figure against the
  sources."

Say the order: **editorial check → revise here → fact-check on the final revision → fix →
publish**. Do not run either check
in this chat: a checker must not share the writer's context.

## Revise mode

Read `references/revise-mode.md` and follow it whenever the user asks for changes to an existing draft, or to address fact-check findings or editorial notes (one revision per round, `resolves[]` in the same `article_save update`, sibling parts, learning from the fixes).

## Voice tuning and learned rules

Read `references/voice-and-rules.md` when the user asks to tune a brand or series voice ("make this series sound more X"), or asks what the system has learned about their writing, or to confirm, dismiss or reset a learned rule.

## Error handling

- **No scope resolvable / 403 on writing context:** list the creator's series and brands
  and ask; do not draft.
- **`article_save create` / `article_save update` authorization error:** stop — the session isn't
  entitled or doesn't own the article.
- **`validation_failed`:** fix what `errors[]` names and save again. A corrections log in
  a draft: fix the text and put what changed in `revisionNote` (pass
  `allowCorrectionNote: true` only if the user asked for one). Over 30 `[n]`: merge
  citations to the same source. A `warnings: [ai_growth]` reply means the fix added text;
  trim back toward the target length in the same round.
- **Archive search empty:** proceed from the user's brief and the writing context; say
  that no archive background was found.
- **Draft lost mid-session:** the article is in D1 — recover it with `article list` /
  `article get`, never by re-creating a duplicate.
