# Whose transcript is it? (shared by this plugin's skills)

One stored transcript per episode: the raw text (the only one with times) and the corrected one.
It is found by its **series and day**, and named by the slug **the save returned**.

## The slug

After the first save, use `transcript.episodeSlug` from its answer everywhere: later chunks, the
corrected text, the article link. Never make a slug from the title again; the title may have changed,
or another show that day may hold that slug.

## Find a stored one

`transcript({ action: "get", seriesId, episodeDate, version: "raw" })`

- **One comes back:** it is this episode only when its post is the same one as the draft you were given.
  Compare `transcript.sourceUrl` with `draftUrl`: two `…/publish/post/<number>` addresses are the same
  post when the **number** is the same (the host and anything after the number don't matter); two
  `…/p/<slug>` addresses when host and slug are. The same slug on two hosts can't
  be compared: a publication answers on its own domain and on substack.com, so ask as below. Different, or one of each form, or no address stored:
  show the person its title and day and ask "Is this the same episode?". Don't use it before the answer.
- **`matches`:** several shows that day. Compare each address the same way, then `get` that one by
  `transcriptId`. None is clearly it: show titles and days, and ask.
- **`near`:** nothing found for it that day, but some that day or within three days. A post's day and the live's day can differ.
  Show them and ask; never pick one yourself.
- **`transcript: null` alone:** nothing is stored.

`warning: "No raw text is stored…"` or `rawChars: 0` means that the episode has no times.

## A save that is refused (409)

Nothing was saved, not even part of it. Stop sending the other parts. The message names the slug to use.

| The message says | Do |
| --- | --- |
| "already stored under episodeSlug …" | This post has a row. Save again with that slug, from the **first** part |
| "belongs to …" (another episode) | **The title in the message is this post's title:** ask "Is this the same episode?" first (a post can come out a week after the live); yes → "Fill in a missing raw text". Else a new episode: save again from the first part with the slug it offers. **Filling a stored row** (below): stop and ask, never take the offered slug |
| "times belong to the … recording" | Stop and say so. Don't save this text |
| "other saves were changing this transcript" | Try once more |

An answer with `replaced` means that a stored text was replaced and we can't tell that it was the same
post's: name it in the report (title, day).

## Fill in a missing raw text

For "save the transcript of <show> <date>", or a stored row with `rawChars: 0`. Find the row as above and
let the person confirm it when the addresses can't be compared. Capture the text from its post, then save
with **that row's** `episodeSlug`, `episodeTitle` and `episodeDate`, never the page's: the stored day is
what the episode is found by. The corrected text stays as it is.
