# Account routing: find the browser signed in as the Substack account

<!-- Shared text. The canonical copy is plugins/scripts/shared-refs/account-routing.md; every plugin's
     references/account-routing.md must be byte-identical (scripts/shared-refs.mjs --check). Edit the canonical copy,
     then run `node scripts/shared-refs.mjs --write`. -->

Every Substack skill that drives a browser reads this file before it opens a tab. It answers one question: **which open
browser is signed in as the Substack account this run needs**, and it proves it again before every click that changes
anything. Posting under the wrong account is a public mistake, so every failed check refuses.

Restream is not routed this way yet: Restream skills keep their own `browser-routing.md` (one browser per account).

## 1. The account the run needs

- `substackHandle` from `whoami` (action `context`) (pass `brand` when the run is brand-scoped). Lower case, no `@`.
- A skill that works inside a publication (schedule a live, open a draft) also needs that publication in the check's
  `adminOf` list. **Matching a URL to `adminOf`:** take the URL's host, lower-case it and drop a leading `www.`; it
  matches an entry when it equals `<subdomain>.substack.com` or the entry's `customDomain` (lower-cased, also without
  `www.`). Example: `adminOf`
  `[{ "subdomain": "bannerandbackbone", "customDomain": "www.bannerandbackbone.com" }]` matches
  `https://www.bannerandbackbone.com/publish/…` and `https://bannerandbackbone.substack.com/…`. The **handle** is what routes: one person can be admin of several publications, so `adminOf` is an
  extra condition, never a way to pick the browser.

## 2. The candidates

- Every Chrome profile in `list_connected_browsers`, by **`deviceId`**. Never read the `name` ("Browser 1", …): it
  follows connect order and moves when a profile reconnects.
- The Claude built-in browser, when the `browser_repl` tool is present.
- A remote Cowork environment's browser, when it is the only browser this session has (one candidate).
- A run scoped `browser: chrome` or `browser: builtin` keeps only that kind.
- **Before the first `select_browser`, record the deviceId that is selected now** (`list_connected_browsers` says, or
  "none"). Section 6 puts it back.

Some skills name two target handles (your own, then the brand's): probe every candidate for the first; only if none
matches, probe again for the second. Either must pass the same checks.

Order: first the kind the pass is written and tested for (the skill says; passes written in `t.page…` terms → the
built-in browser first), then the Chrome profile selected now, then the rest in list order. Remember nothing between
runs: a stored profile map is what went stale before.

## 3. Probe each candidate (read-only, at most 20 seconds each)

For each candidate in order, until one matches:

1. Chrome: `select_browser({ deviceId })`, `tabs_context_mcp`, open a tab of your own (`tabs_create_mcp`) on
   `https://substack.com/home`. Built-in: `let t = await browser.tabs.create("https://substack.com/home")`.
2. Run the **signed-in snippet** (below) in that tab.
3. Match → keep the tab (it is the run's working tab or the run's check tab) and stop probing. No match → close the tab.

A permission prompt, a timeout, a tool error or an unreadable result = "probe failed": close what you opened, call it
"an unchecked profile" in the report and go on to the next candidate. Never answer a site-permission prompt for the
member in an unattended run.

### Signed-in snippet

```javascript
await (async () => {
  try {
    const r = await fetch('/api/v1/user/profile/self', { credentials: 'include' });
    if (!r.ok) return JSON.stringify({ signedIn: false, status: r.status });
    const j = await r.json();
    return JSON.stringify({
      signedIn: true,
      handle: (j.handle || '').toLowerCase(),
      adminOf: (j.publicationUsers || []).filter(p => p.role === 'admin' && p.publication)
        .map(p => ({ subdomain: p.publication.subdomain || null, customDomain: p.publication.custom_domain || null }))
    });
  } catch (e) { return JSON.stringify({ signedIn: false, error: String(e) }); }
})()
```

It works on `substack.com`, any `<pub>.substack.com` and a publication's own domain (e.g. `www.bannerandbackbone.com`).

**Match** = `signedIn` is true and `handle` equals the target (and, when the skill needs it, the publication's URL matches
an `adminOf` entry, §1). Anything else is not a match. `{}` or any other shape is "probe failed", never a match.

## 4. Pick, or stop

- First match wins. Two profiles signed in to the same account are both correct.
- **No match.** Attended: stop and say `No open browser is signed in as @{handle}. Checked: {one entry per candidate:
  "@{handle}", "signed out" or "an unchecked profile"}. Sign in to @{handle} in a Chrome profile with the Claude
  extension, or in the Claude app's browser, and run again. Nothing was changed.` Unattended: one line
  `skipped: no open browser is signed in as @{handle}`, mark nothing, carry on with other accounts' items.
- Never sign out, never switch Substack accounts, never type credentials.

## 5. Re-check before every click that changes anything

Post, Schedule, Restack, Like, a quote, a stream-key Save, a section change. Right before each one:

1. Chrome: `select_browser` the matched `deviceId` again (another chat may have selected another profile).
2. Run the signed-in snippet **in the working tab** (the tab the click happens in). It must still match.
3. Make the click in its own call, on that `tabId` (built-in: in its own script, on that tab).

Mismatch, error, `{}`, or "tab not found" → refuse this item: close only your tabs, mark nothing for it, and report
`Signed in as @{handle or "nobody"}, expected @{target}. Nothing was posted.` A `tabId` from another profile errors
instead of acting, so a switch between the re-check and the click refuses rather than posts. Keep the skill's own
page checks (byline, publication, exact text) as well.

## 6. Clean up and report

- Close only the tabs this run opened.
- Chrome: `select_browser` the deviceId recorded in §2 (if it was "none", leave the selection where the run ended).
  This is best effort: a run that is killed can't do it, so a chat that uses Chrome next should check its profile.
- Report the account and the browser used (`Chrome profile signed in as @x` / `Claude app's browser`), never a
  deviceId. If the run switched profiles, add `switched Chrome profiles during the run and tried to put it back`.

## 7. Running a snippet (both browsers)

Snippets in these skills that read a result are written as `await (async () => { … })()`:

- **Claude in Chrome**: pass the snippet to `javascript_tool` exactly as written. The leading `await` matters: without
  it Claude in Chrome returns `{}` for an async snippet, even though the snippet ran.
- **Built-in browser**: drop the leading `await ` and run the rest with
  `await t.page.evaluate("eval(" + JSON.stringify(SNIPPET) + ")")` (it awaits the returned promise). Never pass a
  snippet that still starts with `await` to `eval`: it throws.

A result of `{}`, an unknown shape or an error never means "not done" and never means "failed". Before running a
snippet that changes the page again (an attach, a reveal), read the page state first (is the attachment there? is the
key unmasked?) and act on that.
