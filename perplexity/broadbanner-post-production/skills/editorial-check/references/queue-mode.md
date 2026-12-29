# Editorial check — Queue mode

Loaded on demand from `SKILL.md`. Moved verbatim from the skill body (efficiency plan D1): the rules are unchanged. Paths below are relative to the skill folder (where SKILL.md is), as in the skill itself.

## Queue mode (nightly or "review everything waiting")

1. `check({ action: "queue", target: "article", kind: "editorial", limit: 5 })`: drafts with an
   editorial review requested in the portal.
2. For each (at most 5 per run; the rest stay queued), run Step 0.5 with its `articleId`,
   then Steps 1–5 with `mode: "requested"` if it has a request time, else `"scheduled"`.
3. Unattended (scheduled task): **ask no questions**. If an article can't be reviewed
   (missing, forbidden, repeated `bad_evidence`), note it and continue.
4. **Scripts** (when `check pack` takes the target `script` with `kind` and the news tools are on):
   `news_list_content({ status: "pending", checks: true, limit: 25 })` and take the items whose
   `checkSummary.editorial.state` is `none`, oldest first, **at most 10 per run**. For each, follow
   `references/script-mode.md` with `mode: "scheduled"`. Skip quietly when the tool or the summary is missing.
5. Finish with one line per article and per script: title or headline, open musts, total notes.

The fresh-chat rule is satisfied by construction: the scheduled task is its own session.
The checking desk's nightly `checking-desk-mo-bruce-check` task (set up with `/fact-check`'s **Nightly task**)
runs this editorial pass first, then the fact-check queue.
