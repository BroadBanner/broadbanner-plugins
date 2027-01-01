# Fact-check — Scripts, ad-hoc claims, queue mode, nightly task

Loaded on demand from `SKILL.md`. Moved verbatim from the skill body (efficiency plan D1): the rules are unchanged. Paths below are relative to the skill folder (where SKILL.md is), as in the skill itself.

## Script check (`news_content`)

Same passes, shorter: 1–4 and 6 in full; pass 5 becomes **one-sidedness** (does the
script present a contested claim as settled?) and **what was found later** (below). Use `check({ action: "pack", target: "script", contentId })`
(paragraph 0 = headline, then the teleprompter paragraphs, outline, key points and each
blurb) and save with `check({ action: "save", target: "script", contentId, version: pack.target.version,
… })`. Scripts carry no `[n]`, so every stored story is a source for every paragraph.
A blurb's `hashtags[]` and `links[]` go out with it: check that each tag fits what is said and each link opens the
page the blurb means. **Any** changed word puts a script's check out of date, a fix for your own finding too, so a
re-check gets the whole pack again. `sinceLastCheck.note` says what changed, also when only a source did. Compare every
paragraph with `changed: true` with each other place that says the same: a wrong number corrected in the
teleprompter often still stands in a blurb.
`listedSources[]` is the Sources list the reader sees on the card. `ref` names the entry of
`sources[]` with that page's text; `ref: null` means its text isn't on this card (never stored, or the story isn't
attached), so open the page yourself. If an entry of `sources[]` has the same address, it is an older copy of the same
page without text, not another source. Whoever fixes the card stores the page and sends its address again. A library
document has `ref: null` too: its text is in `references[]`. An
entry of `sources[]` that no line points to isn't on the visible list: when the script relies on it, that is a
finding (`context`, minor: "add <address> to the sources list"). A listed page about something else is one too.
The pack's `references[]` holds the library documents the script cites (sections' text,
citation, page link): check every rule the script states against that text, and run
`reference_verify_quote` with `articleId: contentId, articleKind: "news_content"` on every
quoted rule (same severities as an article). "Rules, orders and laws" in `references/passes.md` holds for the script
and for each of its blurbs; a blurb gets a finding of its own. So does "Counts keep their scope": the
opening line, each key point and each blurb stand alone. "What was found later" holds too, with its line first in the
summary. A script made from an article (its `articleId` is in `news_get_content`) takes the line of that article's
newest fact-check and looks up only what a re-check would; any other script takes the line of its own last check, or
looks up now. Report before the creator approves the script.

## Ad-hoc claims (no save target)

For claims the user pastes (a paragraph, a quote, a list of figures, a social post or a
URL) that are not a portal article or a news script:

1. Number the text as paragraphs (0 = a headline if there is one) and break it into
   atomic claims (pass 1).
2. Run passes 2–6 on each claim. There is no evidence pack: find sources with
   `news_search_stories` / `news_get_story`, `news_primary_search` /
   `news_primary_capture`, `article_media data_series`, `search_archive`, and web search. Every hard
   rule of evidence applies; quote what you rely on verbatim, with its URL or story id. A claim about a rule, order or
   law follows "Rules, orders and laws" in `references/passes.md`, a count "Counts keep their scope". The "Looked up" line
   goes into the report.
3. **Save nothing.** There is no `check` (action `save`, target `article`) and no portal panel. Do not create
   an article to hold the check.
4. Report as in Step 6 with the verdict line "unsaved, ad-hoc" and a per-claim result:
   supported · partial · unsupported · contradicted · could not verify (say why, e.g. a
   429). "Could not verify" is a legitimate result.

The fresh-chat rule still applies if this chat wrote the text being checked.

## Queue mode (nightly or "check everything waiting")

1. `check({ action: "queue", target: "article", limit: 5 })`: requested drafts first, then recent
   drafts whose latest revision is unchecked, then articles marked `blurbsOnly: true`: their text is checked, their
   own blurbs aren't. One ordinary check does it: the pack brings the blurbs, with the text as `context`. Published
   articles can be among them.
2. For each (at most 5 per run; the rest stay queued), run Step 0.5 with its
   `articleId` (each article may resolve a different brand's fact-checker), then Steps 1–5 with
   `mode: "requested"` if it has `checkRequestedAt`, else `"scheduled"`. Never skip the
   evidence rules to go faster. You don't have the member's own account here: follow the "Without it" column in
   `references/passes.md`, name those paragraphs in the summary, and leave every "Member's account:" finding open.
3. Unattended (scheduled task): **ask no questions**. If an article can't be checked
   (missing, forbidden, repeated `bad_evidence`), note it and continue.
4. Finish with one line per article: title, verdict, blocker/major counts.

The fresh-chat rule is satisfied by construction: the scheduled task is its own session.

## Nightly task

The **checking desk's** runs install from the project that declares the checking desk. A project whose
instructions declare **both desks, or none**, holds both; there, "the nightly runs" or "the team" means
all four runs, these two and the writing desk's:

- `checking-desk-mo-bruce-check` (6:00): the editor's pass on drafts with a requested
  editorial check (`editorial-check` Queue mode), then this skill's Queue mode.
- `checking-desk-bruce-recheck` (8:00): the fact-checker's one re-check of drafts the writer revised that
  morning (news research leads; exits quietly otherwise).

No browser, so both can run in the cloud. Install only what the user named: "the checking
desk", the fact-checker, or both checkers → both; the editor → the 6:00 check; "nightly fact-checks" → both.
A named person is matched by the engine against each run's `personas:` line.
The monthly library check is separate (`reference-library`). The writing desk's runs install with
`news-prompt-run`, from the project that declares the writing desk (or both, or none). These
two runs are what checks the 4:00 drafts: without them nothing is edited, fact-checked or
revised overnight. Installing needs Claude's scheduler, so set them up **in Claude only**. In
another client, make a scheduled task there that asks for the same work ("work the editorial and
fact-check queues"), and run each queue from one client only.

1. Resolve this plugin's templates directory: `references/templates/` at the plugin root
   (`../../references/templates` relative to this skill). Capture its absolute path as
   `PP_TEMPLATES`.
2. Invoke **`bb-scheduled-manager`** (plugin `broadbanner-scheduled-tasks`) with the
   **`install`** action, scaffolding from `PP_TEMPLATES`:
   `node` + the engine's `scripts/collect-tasks.mjs --project PROJECT --templates-dir "$PP_TEMPLATES" --scaffold --only "<what they named, default checking>"`.
   To change the time, edit the scaffolded spec's `cronExpression` before it registers.
   Old-named tasks (`article-check-nightly-*`, `fact-check-followup-*`) come back in
   `migrations[]`; the engine deletes them and creates the new ones in one confirmed step.
3. If `broadbanner-scheduled-tasks` isn't installed, tell the user to add it first.

To remove them, invoke `bb-scheduled-manager` **uninstall** for those task ids only.
