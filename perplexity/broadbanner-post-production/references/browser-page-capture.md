# Saving a blocked official page from the browser

Some official sites (CENTCOM and most other .mil sites) refuse our server, so
`news_capture_stories` answers `status: "blocked"` for them. The member's browser can
read those pages, so the connector can save the page from there instead. Use this only
when a person is in the chat (never in a scheduled or unattended run), and only for
official `https` `.mil` or `.gov` pages.

## Steps

1. Tell the member in one line that the site blocks our server and you'll save the page
   from their browser. Ask before you open it if they haven't asked you to use the browser.
2. `news_capture_stories { urls: [{ url }], browser: true }` → `pages[]`, `steps`. A page
   with `error` (`not_official`, `daily_limit`, `bad_url`) can't be saved this way: say why.
3. For each page with a `browserScript`: open its `open` URL in the browser (any browser
   you have; no sign-in is needed) and wait until the page has loaded as a normal visitor
   sees it, not a block or "checking your browser" page.
4. Run `browserScript` in that tab with your browser tool's javascript, unchanged (it
   starts with `await`, so the tool returns its result). It re-reads the page without
   cookies, hashes it and uploads it.
5. Read the JSON:
   - `status: 201` → `result.capture` has `storyId`, `outcome` and `visibility`. Use
     `storyId` like any other story (`news_source_pack`, `news_save_content`, leads).
   - `wrong_origin` → open the `open` URL it names and run the script once more.
   - `result.error` `hash_mismatch` → run the same script once more (one retry per ticket).
   - `blocked_page` → the tab showed a block or challenge page: reload it normally, then
     run the same script once more (the ticket keeps one retry; don't spend a new one).
   - `used` / `expired` → ask for a new ticket (each works once, for 20 minutes).
   - `csp_blocked`, `fetch_failed`, `not_html` or anything else → don't loop. Quote the
     page in notes with its URL and say it couldn't be saved.

## What to tell the member

- `visibility: "private"`: only this member can see and cite the saved copy until the
  official site or another member saves the same text. When you cite it, say it was saved
  from their browser.
- `outcome: "differs"`: our server has a different copy of this page. Say so; the member
  should check the live page before citing.
- `outcome: "promoted"` or `visibility: "shared"`: the text is confirmed and shared.
- They can download or delete what they saved in the WebApp, under My data → Saved pages.
