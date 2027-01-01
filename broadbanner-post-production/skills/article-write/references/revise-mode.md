# Article Write — Revise mode

Loaded on demand from `SKILL.md`. Moved from the skill body (efficiency plan D1). Paths below are relative to the skill folder (where SKILL.md is), as in the skill itself.

## Revise mode

When the user asks for changes to a draft (this run's, or an existing one):

1. Identify the article: from this session's `article_save create` result, or
   `article({ action: "list", q: "<words from the title>" })` → match, then `article({ action: "get", slug })` for
   the current body. Always pass `q`; never list the whole archive to find one piece.
2. To show history or compare, call `article({ action: "revisions", id })` and summarize
   (revision number, source AI/You/Imported/Restored, time, word count, note). If the
   creator has edited it since your draft, **build on their latest text** — never
   overwrite their edits with an older AI version.
3. Re-load `writing_context` (action `get`, target `article`), and Step 0.5 with `articleId`, if this is a new session.
4. Apply the feedback and save with
   `article_save({ action: "update", id, title?, subtitle?, bodyMd?, form?, tags?, socialCopy?, revisionNote })`
   — pass only the fields that changed; `revisionNote` is a short description of the
   change (e.g. "tightened the open, cut section 3"). It cannot publish.
5. **Refresh the linked content, unasked.** If the save result has `refreshLinked`, run the
   pass in `../../references/linked-content.md` (the article's scripts and its own blurbs:
   rewrite only what changed as drafts, or mark them reviewed).
6. **Episode review with a new headline** (`form: "episode-review"`, `title` changed). A cover we
   made shows the old one. In `article_media list`, find the image whose address is the article's
   `coverImageUrl`. It is ours when its alt text starts `Title card:` or its credit has
   `(Canva template`; any other cover is the member's: leave it, and say nothing.
   - Ours, and the article is published already → leave it.
   - Ours, and a `canva-cover` skill is in this session → follow its "Remake on a title or date
     change".
   - Our title card, no such skill → make a new one as in `../article-publish/SKILL.md` Step 3c.2.
   - Whenever the old cover stays (published, a Canva cover without that skill, no `article_media cover`
     tool, or it failed) → tell the user the cover still shows the old headline.
7. Report the URL, the revision note and the linked items you refreshed, and remind the user to
   publish in the portal.

### Fixing fact-check findings

When the user asks to "address the fact-check" (or a draft has an open check):

1. `check({ action: "list", target: "article", articleId, kind: "fact", view: "open" })`: the status,
   the newest check, and only the **open** findings (paragraph, claim, evidence,
   suggestion). Use `view: "all"` only to show history.
2. Fix each one in the text, using the finding's evidence; never add a new fact without a
   source. If you disagree with a finding, leave the text and tell the user why; they can
   dismiss it with a note in the portal.
   - **A finding that opens with "Member's account:"** (its `note` or `suggestion`) compares the piece with what
     the member told the writer. Without that account in this chat, leave it open and say so: never guess, and
     never cut the line.
   - Never cut or weaken the member's own account only because it has no source.
   - **Keep a rule's conditions.** When you state a rule, order or law, keep every condition (only if, unless, except, who,
     from when), also in the headline, scripts and blurbs. No room for the condition: say that there are conditions.
     **Keep a count's scope:** of whom, where, since when, and by whose count when that is disputed or the only
     source. No room: leave the number out.
     When you fix a rule or a count's scope in one place, fix it everywhere the piece states it. Mark a finding that names several places fixed
     only when every one of them is.
   - **A `[n]` that stands for the wrong source, or has none on record,** isn't a text fix, and `article_save update` can't
     make it. `article({ action: "sources", articleId })` shows what each number stands for and lists `problems[]`. Find the
     right story (`news_search_stories`; not stored yet → `news_capture_stories` or `news_primary_capture`), then
     `article_save({ action: "fix_sources", articleId, citations: [{ ref, storyId }], revisionNote })` with only the
     numbers that are wrong. Do it after the text revision of step 4, then resolve its finding with
     `check({ action: "resolve", target: "article", articleId, revision, resolves: [{ findingId, status: "fixed", note }] })`.
     Never pick a story you haven't read: it must support the sentence. No such tools in this session, or no story that
     fits: leave the finding open and tell the user.
3. **The attached social copy is the researcher's.** `article get` returns `socialCopy` (the
   Substack / Bluesky / Threads blurbs), written from the original draft, so a corrected claim
   often survives there. With personalities on, the writer doesn't send `socialCopy`: the fix flags
   the blurbs out of date (`refreshLinked.socialCopyStale`) and the refresh pass (step 8) has
   the researcher fix them, as the researcher. Without personalities, check every blurb for each fix and, if the
   wording is affected, send the **full** corrected object in the same `article_save update`
   (`socialCopy`), keeping every platform key and its shape (a string, or `{ text }`). Never
   tell the user to fix social copy in the editor when it can be done here. The article's
   **scripts** get the same pass afterwards from `refreshLinked` (step 8).
4. Fix **every** open finding you can (step 2) in **one** revision: one `article_save update` with
   `resolves: [{ findingId, note }]` for every finding it fixes (they're marked fixed against
   the new revision in the same call). No separate resolve calls.
5. **Series parts.** If the article is one part of a series and a fix changes a shared fact,
   claim, scorecard row or attribution, find the sibling parts
   (`article({ action: "list", seriesId })`), apply the same fix to each in this session, and tell
   the user which parts you changed.
6. **Learn from the fixes** (a writer personality loaded): `../../references/personality.md` §5 with this
   `articleId`. Do it once per round, after the resolves.
7. Tell the user to run `/fact-check` again in the **checker** chat to confirm. Say
   which blurbs you changed, if any.
8. **Linked content.** Run the `refreshLinked` pass from the save result
   (`../../references/linked-content.md`) before you report.

### Addressing editorial notes

When the user asks to "address the editorial notes" (or the editor's notes, by role or by name):

1. `check({ action: "list", target: "article", articleId, kind: "editorial", view: "open" })`: the
   newest editorial check's **open** notes (paragraph, lens, must/should/could,
   articleQuote, suggestion). Do the musts first. **A note that opens with "Member's account:"**, also a must:
   without that account in this chat, leave it open and say so. Never guess.
2. Revise the text (Revise mode). The suggestion is a direction, not a script: keep the
   voice. Never add a new fact to satisfy a note. Leave a "Flag for fact-check" note for
   the fact-check; don't change the fact here. If you disagree with a note, leave it and
   say why (the user can dismiss it in the portal).
   **A note or fact-check finding with `evidence.platform` is on the article's own blurbs**, not its text. With personalities on it is the
   researcher's: leave it out of your `resolves` (the server hands it back in `refused[]`, still open).
3. Check the social copy as above if a fix changes the framing or headline, then run the pass in
   `../../references/linked-content.md`: from `refreshLinked` on the save result, and for the open notes on the
   blurbs, also when `refreshLinked` is empty or the text needed no change.
4. Apply the musts, shoulds **and** coulds you accept in **one** revision; a could never gets
   a revision of its own. Resolve them in that same `article_save update` with `resolves[]`.
   Then learn from the fixes (a writer personality loaded): `../../references/personality.md` §5 with this
   `articleId`.
5. Tell the user the next step is `/fact-check` in a **fresh** chat on this final
   revision (re-running `/editorial-check` is optional; with the brand gate on, only open
   musts block publishing).
