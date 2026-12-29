# Editorial check — Script mode (news scripts and blurbs)

Loaded on demand from `SKILL.md`. The editor reads a generated script (`news_content`: a headline, a teleprompter
script, an outline, key points and one blurb per platform) the same way as an article, with the
short-form criteria in `short-form.md`. Every hard rule in `SKILL.md` applies: fresh chat, never edit,
never rule on facts, never rate sources, every note anchored with a fix.

**Fresh chat for a script:** if this chat saved or edited the script (`news_save_content`, or
`news_manage_content` `edit` for that id), stop and send the member to a new chat.

## Find the script

The member gives an id, a link to the script from the WebApp (its query names the item), or a headline. With a headline:
`news_list_content({ status: "pending" })` and match it (ask if several match). The id is `contentId`.

## Steps

1. **Personality.** `writing_session({ skill: "editorial-check" })` or `get_persona({ skill: "editorial-check" })`,
   as in Step 0.5. Scripts are edited exactly as articles are.
2. **Pack.** `check({ action: "pack", target: "script", contentId, kind: "editorial" })`. Read all of it:
   - `target.version`: send it back on save (a changed script returns `stale_revision`).
   - `paragraphs[]`: `0` is the headline, then the teleprompter paragraphs, the outline, each key point,
     then one paragraph per blurb (`substack blurb: …`, `bluesky blurb: …`, `video blurb: Title — text`).
     Blurb paragraphs carry `platform` and `platformFacts` (characters, the limit, `overBy`, hashtags,
     links, title length, `fits`, `problems[]`).
   - `voice`, `roles`, `exemplars` (approved scripts in the same run or series): the voice standard.
   - `previousFindings`, `warnings` (a posted item; a blurb over its platform's limit).
3. **Read** in the editor's order, then the short-form checks in `short-form.md`.
4. **Notes**, same shape as Step 3 of `SKILL.md`. `paragraph` is the pack number; `articleQuote` is
   verbatim from that paragraph. For a blurb, quote the blurb's own text, never the `bluesky blurb:`
   label. Severity: **must** = the script fails on air or the blurb can't post (over the limit, a hook
   that misleads, an unfair line about a person); **should** = clearly better; **could** = polish.
   A script usually needs **0 to 6 notes**.
5. **Save.** `check({ action: "save", target: "script", contentId, kind: "editorial", version, summary, findings, resolves,
   mode, runContext })`. Same error handling as Step 5 of `SKILL.md` (`bad_evidence` → recopy the quotes;
   `stale_revision` → rebuild the pack). No `sourceRatings` and no `sourceFault`.
6. **Report** as in Step 6, then the order: whoever wrote it (the researcher, or the writer when the member asked for that)
   fixes the musts with `news_manage_content` `edit`, then `/fact-check` the script in a fresh chat, then
   the member approves. Notes and their state show in the WebApp on the Scripts page, on the item's **Editorial** tab.

List or resolve notes: `check({ action: "list", target: "script", contentId, kind: "editorial" })` /
`check({ action: "resolve", target: "script", findingId, status, note })`.

A posted script can still be read (the pack warns); notes on it are for next time.
