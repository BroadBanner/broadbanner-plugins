# Substack schedule-live — Reveal and capture the stream key

Loaded from `SKILL.md` Step 6 (capture after generating) and Step 2c / Step 0 (recover the key
of a live that already exists). Paths are relative to the skill folder.

## What Substack shows (checked 2026-11-30)

Substack masks the stream key until you ask for it. In the credentials dialog (after
"…generate stream key", and in the scheduled list's "Stream key and invites" dialog):

- **Stream key** is a disabled text input with `aria-label="Stream key"`. Its value is a row of
  bullets (`••••••••••••••••••••`, 20 of them) until it is revealed. Reading it at this point
  returns the bullets, not the key.
- Next to it is a small control (a `div`, not a `button`) with `aria-label="Show stream key"`
  and the text **Show**. Substack has also labelled it **Reveal**; treat both the same.
- After a click the control turns into **Copy** (`aria-label="Copy stream key"`) and the input's
  value becomes the key: a 36-character UUID (`xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`).

Server URL and the invite links are not masked. "Link to stream" is shown only in the dialog
right after generating, not in the scheduled list's dialog.

## The rule: never save a masked key

A value is a usable key only when, after trimming, it has **no** `•`, `*` or `●` and matches
`^[A-Za-z0-9_-]{16,128}$` (today always a UUID). Anything else (bullets, asterisks, empty,
"Show", "Reveal") is **not** a key: do not pass it to `set_show_schedule`, and do not write
`restream_stream_key` at all for that show. A masked key in D1 breaks the Restream channel
sync, which hands the key to Restream as-is.

## Reveal and read (one call, bounded wait)

Run this in the page with the credentials dialog open. It clicks Show/Reveal only when the
value is masked, waits **at most 10 seconds** for the real value, and returns. It never loops
longer and never clicks Copy.

```javascript
(async () => {
  const masked = v => !v || /[•*●]/.test(v) || !/^[A-Za-z0-9_-]{16,128}$/.test(v.trim());
  const inputs = [...document.querySelectorAll('input[aria-label="Stream key" i]')];
  const input = inputs[inputs.length - 1]; // the newest (top) dialog
  if (!input) return JSON.stringify({ ok: false, reason: 'no_stream_key_field' });
  const box = input.parentElement;
  const reveal = () => [...(box?.querySelectorAll('[aria-label], button, div, span') || [])]
    .find(e => e !== input && (/^(show|reveal) stream key$/i.test(e.getAttribute('aria-label') || '')
      || /^(show|reveal)$/i.test((e.textContent || '').trim())));
  if (masked(input.value)) {
    const c = reveal();
    if (!c) return JSON.stringify({ ok: false, reason: 'no_reveal_control' });
    c.click();
    for (let t = 0; t < 40 && masked(input.value); t++) await new Promise(r => setTimeout(r, 250));
  }
  const v = input.value.trim();
  if (masked(v)) return JSON.stringify({ ok: false, reason: 'still_masked', length: v.length });
  return JSON.stringify({ ok: true, key: v, tail: v.slice(-4) });
})()
```

- **Chrome:** `javascript_tool` with the snippet.
- **Claude built-in browser:** `await t.page.evaluate("eval(" + JSON.stringify(SNIPPET) + ")")`
  (driver table in `../../references/browser-routing.md` §3).
- **If JS is blocked:** `find` "Show stream key" (or "Reveal") → `left_click` it → wait for the
  control to read **Copy** (`find` "Copy stream key", up to 10 s) → `read_page` the dialog and
  take the Stream key textbox value. Apply the rule above before using it.

On `ok: false`, try the snippet **once** more (Substack can be slow to swap the value). If it is
still not ok, stop trying for this show: see "When the key stays masked".

`key` is a secret: pass it only to `set_show_schedule`. Never print it, log it, put it in another
tool call, a file or a screenshot (don't take screenshots while it is revealed). In reports show
`••••` + `tail` (`../../references/redaction.md`).

## When the key stays masked

Don't hang and don't guess. For this show:

1. Write what you do have: `set_show_schedule({ showId, substack_livestream_url })`. Leave
   `schedule_state` at `substack_scheduling` and send **no** `restream_stream_key`.
2. Still capture the co-host invite links (Step 7) and write them (Step 8b).
3. Report `Stream key: not captured (Substack kept it masked); the next run recovers it`, and
   move on to the next show.

The next run's recovery pass (SKILL.md Step 0) picks the show up again.

## Recovering the key of a live that already exists

Used for a show already on Substack whose key isn't saved (`hasRestreamKey` false): a show left
in `substack_scheduling`, or a Step 2 pre-check match.

1. Open `https://{publication_domain}/publish/live-videos/scheduled` (the pre-check page).
2. Find the row whose title matches the show (case-insensitive) and click its **Stream key and
   invites** button. The dialog "Set up "{title}" live" opens on the same page.
3. Run the snippet above. On `ok: true`, write
   `set_show_schedule({ showId, schedule_state: "substack_scheduled", restream_stream_key: key })`
   (add `substack_livestream_url` only if you have it from this run; this dialog doesn't show it).
4. Click **Close** and close the tab.
5. Report `Stream key: ••••{tail} (recovered)`. If D1 has no `substackLivestreamUrl` for the
   show, add `Stream link: missing, copy it from the live's page on Substack`.

If the snippet still returns `ok: false` here, leave the show as it is and report it for a manual
fix: Substack → Live video → Scheduled → Stream key and invites → Show, then paste the key into
the show in the WebApp.
