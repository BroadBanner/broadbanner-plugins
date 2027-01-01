# Follow-up blurb sets (published articles)

Set 1 is the article's own social copy (`socialCopy`), which goes out with it. After the
article is **published**, up to three more sets (2–4) can be written with the connector's
`article_blurb_sets` tool, so the piece keeps reaching people over the next days. Each set
quotes ONE passage of the published text and makes ONE point.

**The researcher writes the blurbs** when personalities are on: load the researcher first
(`team_session { personalities: ["bucky"] }`, or `personality: "bucky"` on `writing_session`) and
write every set as the researcher. The writer writes them only when the member asks for that. Without
personalities, write them in the skill's own voice.

## Write

1. `article get` (the published text) and `article_blurb_sets { action: "list", articleId }`
   (what sets exist, their quotes and points). Stop if the article isn't published.
2. Pick passages that are NOT already quoted and points that are not already made. Prefer a
   passage from a different section from set 1 and from every other set.
3. For each new set: `article_blurb_sets { action: "write", articleId, anchor: { paragraph,
   quote, point }, blurbs: { substack?, bluesky?, threads? } }`.
   - `quote`: copied word for word from the published text (20–400 characters), and
     `paragraph` is its paragraph number (1 = the first paragraph of the body).
   - `point`: one line saying what this set argues (≤200 characters).
   - Text per platform follows the same rules as set 1 (platform length, voice, no
     clickbait). The Substack text is the note that goes with a quote-share of the passage.
   - **Keep a rule's conditions.** When you state a rule, order or law, keep every condition (only if, unless, except, who,
     from when), also in the headline, scripts and blurbs. No room for the condition: say that there are conditions.
     **Keep a count's scope:** of whom, where, since when, and by whose count when that is disputed or the only
     source. No room: leave the number out.
   - Omit `setNo` to take the next free set; pass it only to rewrite an existing set.
4. Read the answer:
   - `ok:false` with `quote_not_found` → the quote isn't in the article word for word: copy it
     again. `same_quote` → another set quotes it: pick another passage. `sets_full` → stop,
     the article has four sets. `not_published` → stop.
   - `warnings` (same point / same paragraph as another set) are information: change the set
     if you can, else tell the member.
5. Report each set: its number, the quote's first words, the point and `suggestedAt` from the
   list. Never approve (`action: "approve"`) or post unless the member says so in this chat.

## Rewrite a set whose quote is gone

When the member edits the article and a set's quote is no longer in it, the list shows
`quoteMissing: true` and the set can't be approved or posted. Rewrite it with `write` and its
`setNo` (a new passage, or the same one as it now reads). The member approves it again.

## Posting a set

Only on the member's say-so, and only an approved set: `post` (kind `text` or `image`) with
`articleId` and `part: "blurbs:N"`, text from that set. The connector refuses a set that isn't
approved or whose quote is gone. A set the member approved in the WebApp, sent as text with its exact
words, goes out and is recorded. Anything else answers `waiting: true`: nothing was posted. Say it's
waiting for their OK in BannerBlast → Queue, give `approveUrl`, and don't send it again or record it as
posted. A yes in chat doesn't send it, and never open that page yourself. A set approved here in chat counts
as Claude's approval: it waits too, and its Substack note isn't planned until the member approves the set in
the WebApp. Send each set at or after its
`suggestedAt`; sets go out on different days, never back to back. Remove a set
(`action: "remove"`) only when the member asks; a set that went out stays in the record.
