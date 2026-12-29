---
name: reference-library
description: "Add official long-form documents (field manuals, DoD directives, agency handbooks from .mil or .gov) to your reference library so your drafts and checks can cite and verify them by section. Use when the user says 'add the Law of War Manual to my library', 'capture FM 2-22.3', 'what's in my reference library', 'remove that document', 'check my documents for changes', 'pin this document for my fact-checker' (or for a named checker or writer), or 'set up the monthly document check'. Captures through the server or the browser (most .mil sites block servers). Never edits the shared text."
metadata:
  requiresTool: post_production_distribution
---
# Reference library

Official documents stored once as numbered sections (`5.4.3.2`, `5-75`, `1.2.a`) that drafts
cite and the fact-check verifies word for word. The text is shared; **your library** is yours:
search, get and verify only see documents you've added.

## Hard rules

- **Official sources only:** https on a .mil or .gov site. Never news, commentary,
  anything behind a login, classified or CUI, or anything marked "distribution
  restricted" / "for official use only", even if it's posted somewhere.
- **The official URL is the record.** A mirror (e.g. irp.fas.org) can be mentioned to the
  user as a fallback, never captured or cited in its place.
- **Never edit the shared text.** Corrections come only from re-capturing the official source.

## Step 0 — Entitlement (no call)

If this connector has `reference_capture`, carry on. If not, stop: "⚠️ The reference
library comes with the **Production+** add-on (`post_production_distribution`). Nothing was
added." (`../../references/preflight.md`.)

## Add a document

1. Get the **official PDF URL** and, if you can, the short name, issuer, type and the
   version as the document names it ("June 2015, updated July 2023").
2. `reference_capture({ url, shortName, issuer, docType, versionLabel })`.
   - `capture.status` `pending` → it's queued; `ready` + `duplicate: true` → it was already
     stored and is now in your library. Go to step 4.
   - `{ error: "fetch_blocked" }` → the site refuses servers (most .mil). Go to step 3.
   - `not_official` / `not_pdf` → tell the user why and stop.
3. **Browser capture** (needs the browser):
   1. `reference_upload_ticket({ officialUrl: url, …same metadata })` → `browserScript`, `steps`.
   2. Open the official site's **own page** (the origin in `steps`, e.g. `https://ogc.osd.mil/`),
      not the PDF link: a PDF link downloads instead of opening. Some home pages redirect to
      another host (`media.defense.gov` → `www.war.gov`); then open the PDF's **folder** URL
      that `steps` names (any page on the PDF's host works, even a 404 page).
   3. Run `browserScript` in that tab with the javascript tool, unchanged (it starts with
      `await`, so the tool returns its result).
   4. It returns `{ status, bytes, sha256, result }`. `status: 201` with `result.capture` →
      stored. `wrong_origin` → open the `open` URL it names and run it again.
      `hash_mismatch`, `ticket_used`, `ticket_expired` → get a new ticket and run it
      once more. Any other error → report it and stop. The ticket works once and expires in
      20 minutes.
4. `reference_list()` shows progress: big manuals are read about 30 pages a minute. Tell
   the user it's searchable once its status is ready, and give the section style the
   server detected. Status `ocr` means scanned pages (no text layer) are being read by OCR,
   a few pages a minute; `current.pagesOcr` counts them once ready. Tell the user that
   OCR text can misread a word, so quotes from those pages are checked against the page.

## Spot-check a new document

After it's ready, `reference_search` two or three phrases you can see in the PDF and
`reference_get` the sections they land in. If the numbering looks wrong (`p. N` sections for a
numbered manual, or merged sections), tell the user. Don't work around it.

## Check for changes (monthly)

Agencies revise documents. Every capture of the official URL is also a check: the same bytes
just mark it checked; new bytes become a **new version**, which is compared section by section
with the one it replaced.

1. `reference_list({ action: "recheck" })` → `due[]` (not checked in 30 days). `via: "server"`
   documents are re-checked by BroadBanner every night; nothing to do. For each
   `via: "browser"` document, run **Add a document** step 3 again with the same `officialUrl`
   and the same metadata. Leave `versionLabel` out unless you can see the new version's own
   label in the PDF; citations then name it by capture date.
2. `reference_citations({ action: "alerts" })` → citations in the member's articles whose
   section **changed** or was **removed** in the newer version. For each, `reference_get` the
   section in the current version, and tell the member which article quotes the old text and
   what changed. Never edit a published article; a correction is the member's call. When
   they've dealt with one, `reference_citations({ action: "ack", citationIds })`.

**Set up the monthly task** ("set up the monthly document check"): it needs the browser, so
it runs on this computer. Find `../../references/templates` from this skill's directory and
invoke **`bb-scheduled-manager`** with the **`install`** action and `--templates-dir` set to it
and `--only library` (it scaffolds only `library-monthly-recheck`, replacing an old
`reference-recheck-monthly-*` task). Remove it with `uninstall` on that task id.

## Pins

`reference_pins({ action: "get" })`; `reference_pins({ action: "set", personality, documentIds })`
replaces that personality's whole list (≤10, documents already in the library). `personality` is the
key in the `get` reply's `pins` that matches the name or job the member used; if none matches, ask, never
guess. `get_persona` returns the pins as `referencePins`, so the writer and the fact-checker look there first.
Pin only when the member asks ("my fact-checker should always check the Law of War Manual").

## List or remove

`reference_list()`; `reference_list({ action: "remove", documentId })` takes it off **your**
list only. `add` puts a document someone else captured onto your list (no re-fetch).

## Report

One line per document: short name, version, how it was captured (server or your
browser), status, sections and pages, and the official link.
