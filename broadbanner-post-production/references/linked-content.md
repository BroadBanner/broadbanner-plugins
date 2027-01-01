# Linked content: the refresh pass after every article save

An article can have **linked content**: the news scripts made for it, each with its own blurbs and
teleprompter text, and the article's **own blurbs** (`socialCopy`). Since 2026-11-22 the server flags
that content whenever the article gets a new revision. The flag is set whether the change came from you,
another skill, a check fix or the member's own edit in the WebApp. A flagged script can't be approved
or posted until someone looks at it. Your job is to look at it **without being asked**, so the member
never reads or posts something the article no longer says.

## When

Right after any save that changed the article's text: `article_save update`, an `article_save create_sourced` revise
(`articleId`), or a check-fix revision. The save result carries `refreshLinked` when something is
behind. No `refreshLinked` means nothing is linked or everything is in step, so skip this, unless there are open
editorial notes or fact-check findings on the article's own blurbs (`blurbsMove` in `check list`): then do step 2 for those.
`article get` returns the same block, so a nightly run can find work the member left after editing in
the WebApp.

**Told to skip it?** A nightly run can do this pass once, at the end of the night. When the brief you run
under says to skip the refresh step, skip it and return the ids of the articles that came back with
`refreshLinked`.

## The pass

`refreshLinked` lists `scripts[]` (each with `state` and `label`), `socialCopyStale` and a `summary`.

1. **Scripts with `state: needs_review`.** For each one, `news_get_content { itemId }`, then compare
   its headline, teleprompter script, outline, key points and every blurb with the article's
   **new** text.
   - Something it says changed (a figure, a name, a claim, the framing a fix softened): rewrite
     **only** what changed with `news_manage_content { itemId, action: "edit", edits: { … } }`. Keep
     the script's length, voice and story order. Never add a fact the article doesn't support.
   - **Keep a rule's conditions.** When you state a rule, order or law, keep every condition (only if, unless, except, who,
     from when), also in the headline, scripts and blurbs. No room for the condition: say that there are conditions.
     **Keep a count's scope:** of whom, where, since when, and by whose count when that is disputed or the only
     source. No room: leave the number out.
     When you fix a rule or a count's scope in one place, fix it everywhere the piece states it. Mark a finding that names several places fixed
     only when every one of them is.
   - Nothing it says is affected: `news_manage_content { itemId, action: "edit", edits: {
     acknowledgeArticleChange: true } }`.
   - Either way it stays **pending**: the member approves it. Never pass `approve: true`.
   - The edit is refused with `not_author`: another personality wrote that script. If nothing in it is affected, mark
     it reviewed as above (that is always allowed). Else leave it and report "script <title> is
     another personality's, not updated".
2. **The article's own blurbs** (`socialCopyStale` set). `article get`, then fix the affected wording
   with `article_save { action: "update", id, socialCopy, revisionNote }`. Send the **full** object and keep each
   platform's shape. If nothing is affected, send `article_save { action: "update", id, acknowledgeSocialCopy: true }`.
   This is allowed for a sourced article: only its body must go through `article_save create_sourced`.
   **Open notes and findings on these blurbs**: `check({ action: "list", target: "article", articleId, view: "open" })`
   (both kinds: editorial notes and fact-check findings), the ones with `evidence.platform`. Fix each in the same save and close it there: `resolves: [{ findingId, note }]` beside
   `socialCopy`. The server takes a note as fixed only after **that platform's** blurb changed; what comes back in
   `refused[]` stays open: change that blurb, or leave the note for the member. Never dismiss a note to get past it. A
   note on a platform that already went out stays open too, and so does one that opens with "Member's account:" when you
   don't have that account. A fact-check finding on a blurb holds back an agent's post of it until the blurb changed
   or the member decides, also when an agent dismissed it. Changed blurbs are checked again by themselves: request nothing.
3. **Scripts with `state: posted_before_change`** already went out. Don't edit them. Name each one in
   your report ("went out before revision 4") and offer a correction post. Draft one only if the
   member asks, and never post it yourself.

Who writes: when personalities are on, the researcher writes the blurbs and the scripts, including the
article's own blurbs. In a chat where only the writer is loaded, load the researcher for the whole refresh pass
with `team_session { personalities: ["bucky"] }` and pass `actingPersona: "bucky"` on the blurb and
script writes, also when you only mark them reviewed. The researcher may rewrite any article's
blurbs. The writer doesn't change an article's blurbs: when the member asks the writer, the writer hands the change
to the researcher. The writer still revises the scripts the writer drafted. Without personalities, do the pass in
the skill's own voice.

## Report

One line per item: "Script 'Lead story': updated the turnout figure (pending your approval)", "Script
'Also today': no change needed", "Blurbs: updated Bluesky and Threads". Then the `summary` items still
open, if any.

## Never

- Approve, post, publish or change a status. The member approves the refreshed drafts in the WebApp:
  on the Scripts page (scripts) or the article page (blurbs).
- Leave a script you know is wrong and tell the member to fix it in the editor.
- Rewrite a script that isn't flagged because you happen to be there. Only flagged items, only what
  changed.

_The news skills carry their own copy of this file: change both together._
