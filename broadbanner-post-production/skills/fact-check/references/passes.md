# Fact-check passes: criteria, severities and traps

Read once per session before the first check. The SKILL.md steps say *what* to do; this
file says *how to judge*.

## Pass 1 — Claim extraction

- An **atomic claim** has one subject and one checkable predicate: "The Army awarded
  Anduril a $1.2B contract" is two claims (the award; the amount).
- Tag each sentence: `fact` (checkable), `attribution` ("X said Y": check that X said Y,
  not that Y is true), `analysis` (the writer's inference), `opinion`.
- In `analysis` and `opinion`, look for **smuggled facts**: "the deal, which skipped
  competition, …" asserts a fact inside an opinion. Check those.
- Headline and dek (paragraph 0) are claims. They must be supported by the body.

## Pass 2 — Support

| Verdict | Means | Typical severity |
| --- | --- | --- |
| supported | The cited ¶ says it, with the same certainty and scope | — |
| partial | Overstated, a qualifier dropped ("up to", "alleged", "about"), wrong tense ("will" vs "proposed to"), a range made a point | major (minor if meaning barely changes). A dropped condition of a rule: "Rules, orders and laws" below decides. A count's dropped scope: "Counts keep their scope" below decides |
| unsupported | The cited ¶ doesn't say it (the fact may be true elsewhere) | blocker if central, else major |
| contradicted | A source in the pack says otherwise | blocker |
| uncited | A factual claim with no citation and no link | major (blocker if central or about a named person) |

- An **opinion source** (`articleType: "opinion"`) can support only "X argues…", never a
  bare fact.
- A **live blog** may have moved on; prefer settled coverage.
- A claim cited to **one outlet** that others in the pack contradict or omit: say so.
- `quotes[].foundInUncitedSource` → the words are real but the citation is wrong (minor
  unless it misattributes the speaker).
- "**Told CNN**" doesn't become "after CNN's report". Who said it, to whom, and which came first are three claims.
- **An adjective stays on what the source attached it to.** A "voluntary" monthly service isn't a "voluntary" program.

### Rules, orders and laws

For each statement of what a rule, order, law, policy or ruling requires, allows, bans or exempts:

1. **Find the operative sentence** in the document itself and quote it as the evidence: `{ storyId, paragraph, quote }`
   for a captured document, `{ url, quote }` with the section's page link for a library section. Not in the pack: look
   in the library (`reference_search`, `reference_get`), capture it (`news_primary_capture`), or read it on the
   official site and cite `{ url, quote }`; without the news tools, the last one. Only when all of these fail:
   - The piece says who describes the rule, and is true to that description, conditions included: `supported`, as an
     attribution. No finding. Say in the summary that the rule's own text wasn't seen.
   - The piece states it as plain fact: `partial`, **major**. The fix is to say who describes it.
   - What a **bill** does still needs its text package (hard rules in `SKILL.md`), also when it is attributed.
2. **List its conditions:** only if, unless, except, provided that, until; who it covers; from when; who decides. A
   quote with the condition cut off by "…" has dropped it. When the rule was amended, the newest text counts. When two
   documents disagree (an order and its guidance), quote both: the piece must say which one it describes.
3. **Compare every restatement** with that list: headline, dek, headings, body, key points, script, each blurb. A
   source story may itself have dropped the condition: the document wins.
4. **Judge the short form by its truth, not its length.** Fine: "some members may…", "may, with conditions", a headline
   without the start date when nobody is misled, a line that only names the rule, its vote or its date. A finding: the
   sentence is now untrue for somebody the rule covers, or somebody it doesn't cover would think it does. That is
   `partial` and **major**, never minor. **Blocker** only when a reader acting on it could break the rule or lose a
   right. For a dropped condition this decides the severity, over the general line in Step 3 of `SKILL.md`.
5. **One finding for all places in the text** (an article's headline, dek, headings and body; a script's headline,
   lines, outline and key points). Its `suggestion` lists every place that needs the fix, each with its paragraph number
   and its present words. Not only in the note: a later check sees the suggestion, not the note. **Each blurb gets a
   finding of its own**, for articles and scripts alike: it is fixed and held on its own.

### Counts keep their scope

For each number of people, cases, deaths, dollars or events, take from the source: of whom, where or in whose hands,
from when to when, and by whose count.

1. **The test:** would a reader take the number for another or a larger group, place, period or source than the one that
   was counted? Then the scope is missing. That the sentence is still true without it is no excuse: "two men have died"
   is true, and says something else than "two men have died in ICE custody this year". It is `partial` and **major**,
   never minor. Nobody would be misled → no finding, also when a detail is left out.
2. **Where the scope may stand:**
   - **Article text:** in the same paragraph or the one before. A number said again needs none when it plainly points
     back ("the two men", "of the 1,200 arrested").
   - **Script:** in a line the listener has just heard. The opening line can't lean on anything.
   - **The headline, the dek, each heading, each key point and each blurb stand alone.** An outline line leans on the
     script.
3. **A re-check may hold a paragraph without the one before it.** Read the text around it (`article` `get`; for a held
   update its `pending` text) before you file a missing scope.
4. **A source that is loose itself** ("two men have died") gives a finding only when another source or the record has
   the scope.
5. **File it like a rule:** one finding for all places in the text, its `suggestion` naming every place with its paragraph
   number and present words; each blurb a finding of its own (step 5 above).

### The member's own account

**A member's statement** is what the member themself did, saw, heard, felt or said at the time,
attributed to them, in the first or third person ("I read it aloud", "Rivera said they read it aloud").
**A fact about the world that the member only tells us isn't one**, even after "Rivera said": a figure, a law,
somebody's record, what happened elsewhere. It needs its own source, or it is flagged as uncited like any other.

Tag a member's statement `attribution`. What you do depends on whether your brief holds the account:

| In the piece | With the account | Without it (nightly queue, a new chat) |
| --- | --- | --- |
| No source, matches the account (its figures too) | No finding | No finding. Summary: "¶3, ¶5 rest on the member's own account, not compared" |
| **The account doesn't contain it** (a feeling, a detail, a figure) | **Finding: major; blocker if central or a quote** | You can't see it: that is why the summary names the paragraphs |
| Differs from the account | Finding, same severities | You can't see it |
| A quote the piece presents as the member's own account; the pack says `not_found` | Expected: the server knows only stored text. Compare word for word: same words → no finding; other words → blocker | Expected: named in the summary, no finding. **Not in an episode review, and not when the pack has a `transcript`:** there it stays a finding. When the piece itself says that the words come from the member's **written** account, open it with "Member's account:" ("Filing it"): the member is asked, and nobody rewrites their words. A quote presented as said on the show never gets those words |
| The same; the pack says `close` | As above | **Never excused:** a stored text has nearly these words. Compare with `sourceText` and file it (pass 6) |
| Said on a show, in an episode or in an earlier article | Not the account: check it against the transcript or article | The same |
| Somebody else's words, as the member remembers them | Must read as the member's memory ("as Rivera remembers it, …"). Presented as a verified quote → major | The same |
| The record contradicts something checkable | Finding | Finding |
| Accuses somebody else, nothing else supports it | Finding (pass 6) | Finding (pass 6) |
| A fact about the world the member only tells us ("Rivera said 40% of these cases are thrown out") | Not a member's statement: checked and sourced like any claim; uncited → major | The same |

**The limit:** for every other quote `not_found` stays a blocker.

**Who "the member" is**; the first that applies decides:

1. The person your brief names.
2. **The piece's own "I"**, outside a quote by somebody else: that is its writer.
3. In the third person: the person **the piece itself names as its writer**, or as the one whose own account
   **this piece is built on**.
4. `authorNames` (`article get`), when it holds exactly one name.

None of these → a statement like any other person's. **An empty `authorNames` is the normal case** for a piece from
`article-write` or `news-article`, and a script has no such field: empty never means "no member". **Somebody the
piece only reports on or quotes is never the member**, also when it says "in her account".

**Filing it.** A finding that only the account can settle (it differs, the account doesn't have it, or a quote from the
member's written account that you had to file without seeing the account) opens with
**"Member's account:"** in both its `note` and its `suggestion`: `note: "Member's account: ¶3 differs from it"`,
`suggestion: "Member's account: compare ¶3 with it"`. Later checks see only the `suggestion`, and the writer knows by
these words not to guess. Quote the piece's own words (`articleQuote`). **Never say what the account says**: that goes
only to the host or the person in the chat. Any other finding, also somebody else's quote shown as verified, doesn't get
these words: the writer can fix it.

**A line the account lacks, and the member may have added it:** when `article` (action `revisions`) shows a revision by
the member at any time since the account was saved, file nothing for that line yet. Return "¶3: not in your account, did
you add it?".

The "not compared" line isn't a finding and doesn't change the verdict.

## Pass 3 — Official record (known traps)

- **Contracts (FPDS):** ceiling / potential value ≠ obligated (committed) ≠ outlays
  (paid). "A $1.2B contract" for a ceiling is a **blocker** if the piece implies money
  spent. Check the newest modification, not the award notice.
- **Budgets:** fiscal year (Oct–Sep) vs calendar year; enacted vs requested;
  appropriation vs authorization.
- **Money over time:** nominal vs real (inflation-adjusted); say which.
- **FEC:** itemized individual contributions vs total receipts; a committee vs the
  candidate; cycle (two-year period) vs calendar year; PAC vs super PAC. Naming small
  private donors is a legal/ethics issue (pass 6).
- **BLS/Census:** seasonally adjusted vs not; preliminary vs revised; the month the
  number describes vs the month it was released.
- **Legislation:** introduced ≠ passed a chamber ≠ enacted. Committee "advanced" ≠ passed.
- **Courts:** a ruling ≠ a final judgment; a stay ≠ a reversal; "the court said" vs "a
  judge wrote in dissent".
- **Percent vs percentage points.** "Rose 5%" vs "rose 5 points".
- **Rounding:** fine if consistent and within the source's precision; not fine if it
  changes the comparison ("nearly doubled" for +60%).

## Pass 4 — Freshness

- `updatedSinceWrite: true` → re-read the cited ¶ now (`news_get_story`). If the claim
  depends on text that changed, that's a `freshness` finding (major; blocker if the
  update reverses it).
- `correctionNote` → the piece must use the corrected fact.
- Old drafts: events may have moved on (a vote happened, a person resigned). If the piece
  states a "currently" fact, check it is still current.

## Pass 5 — Opposition

Write each as a `fairness` or `context` finding with evidence:

- **Strongest counter-argument omitted**: cite a source making it. Major if the piece
  presents a contested question as settled; minor if it's a nuance.
- **No response from the criticized**: a named person/organization accused of
  wrongdoing without their response, or without "did not respond to a request for comment"
  (which itself must be sourced). Major; blocker if the accusation is serious and
  unsourced.
- **"Hasn't answered"**: when the piece says an institution hasn't answered a question, it also carries the defense that
  institution did state. Left out → same severities.
- **What was found later**: an official finding about a named company or agency that the piece leaves out ("What was
  found later" below).
- **Missing context**: base rates, prior administrations doing the same, the time window
  chosen (cherry-picked start/end dates). Minor to major.
- **Intent-attributing language**: "in a bid to", "secretly", "admitted", "slammed",
  "scheme", "cover-up" without evidence of intent. Major for named people.

Opposition findings are not "both sides" quotas. A well-sourced fact does not need a
counter-quote; an argument does need its strongest rebuttal acknowledged.

### What was found later

For the companies, contractors and agencies **whose conduct the piece is about**, at most **three** in one check: the
ones it leans on most. Not one that is only mentioned, and never a private person.

1. **The store:** `news_search_stories` with the name and the conduct as `keywords` (`["ICE", "detention", "deaths"]`,
   `match: "all"`) and `timeframe: "90d"`. The name alone when that finds nothing or the name is rare. More `totalMatches`
   than stories returned: you haven't seen them all, so narrow it or raise `limit`. Read the headlines for audits,
   inspector general reports, rulings, settlements, and the company's own answer.
2. **The web:** one search for the name, the conduct and "audit", "inspector general" or "lawsuit"; one for the answer of
   the company or agency. They carry what is older than 90 days. A search that fails means **not looked up**.
3. **An official finding on the same kind of conduct**, also in another place or year, that bears on what the piece says
   and that it leaves out is `context`: **major** when it changes what a reader concludes, else minor. Something
   unrelated is no finding. An undecided lawsuit is at most minor, and attributed.
4. **Store the page first** (`news_primary_capture` for an official document, else `news_capture_stories`) and cite
   `{ storyId, paragraph, quote }`, so the writer can use it as a source. When that fails: `{ url, quote }`.

**The summary opens with one line, in every check, also when nothing is new:** "Looked up: A (2026-12-31, nothing found), B (2026-12-31,
audit filed). Not looked up: C (search failed), D (over the limit)." No such company or agency in the piece: "Looked up:
none needed." First, because a long summary is cut.

**A re-check** takes that line from the newest check (`check list`, `view: "all"`), carries it over whole, and looks up only
a name that is new, whose search failed, or whose date is more than 30 days back. Never one that was over the limit. No
such line in any check → look up now.

## Pass 6 — Ethics and legal

- **Defamation risk:** an allegation about a named person stated as fact ("X committed
  fraud") rather than attributed ("prosecutors allege X…"). Blocker.
- **A label on a person** ("extremist", "propagandist") rests on their own words or acts, shown beside it, and reads as
  opinion. Major; blocker when it is stated as fact and nothing supports it.
- **Private individuals:** naming non-public people (small donors, bystanders, minors,
  victims) without clear newsworthiness. Federal law (52 U.S.C. §30111(a)(4)) bars using
  FEC contributor names for soliciting or commercial purposes. Major; blocker for minors
  or victims.
- **Quotes:** `not_found` → blocker unless you find the quote in another source (then
  the citation is wrong: minor). `close` → major if the change alters meaning, minor if
  it's a word swap; suggest the source's exact wording. `not_found` on a quote presented as the
  **member's own account** follows pass 2 ("The member's own account"); for every other quote it stays a blocker.
- **Images:** an AI-generated image in the body with no disclosure line (major); a
  license/credit missing for a CC image (major); an AI image depicting real people or
  events (blocker).
- **Headline/dek:** says more than the body supports (major), or makes a claim no source
  supports (blocker).

## Source or writer?

Before adding `sourceFault` to a finding, ask: **would a careful writer, reading this
story, have got it wrong too?**

- Yes, because the story itself states the wrong figure, a quote the speaker never gave,
  or a claim the record contradicts → `sourceFault` (`inaccurate`), with the story's own
  words as evidence.
- The story carries an attributed allegation and the writer dropped the attribution →
  the writer's fault. No `sourceFault`.
- The story was right when written and events moved on → freshness, not a fault.
- An opinion column cited for a fact → the writer's fault, unless the outlet labels
  opinion as news (`biased`).

## Calibration

- If you would not bet that a finding is right, phrase it as a question in the summary
  instead of filing it.
- Prefer one well-evidenced blocker over five speculative majors.
- Previously **dismissed** findings in `check list` show what this creator
  considers a false positive. Do not re-file the same kind of finding without new
  evidence.
- A finding whose **risk the member accepted**, in an article or a script: don't file the same one again without new
  evidence or changed words in that place. Name it in the summary.
