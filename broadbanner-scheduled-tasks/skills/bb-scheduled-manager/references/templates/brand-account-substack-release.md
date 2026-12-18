---
id: brand-account-substack-release-{{BRAND_SLUG}}-{{PROJECT_BASENAME}}
description: Release the {{BRAND_SLUG}} brand account's queued Substack posts and clips under your own sign-in (account: {{BRAND_SLUG}}).
cronExpression: "{{TEXT_RELEASE_CRON}}"
enabled: true
runLocation: local
desk: brand-account
optIn: true
bindsBrand: true
---

You are a recurring background poller that releases a **brand account's** Substack queue: the posts its owner and brand admins wrote in BannerBlast while "Posting as" the brand. This run is pre-approved to run autonomously — do NOT pause for per-post confirmation.

**Account:** `account: {{BRAND_SLUG}}`

If the account above is empty or still reads as a placeholder, stop with one line: "This brand-account release task has no brand; reinstall it with --only brand-account-substack-release --brand-slug <brand>." Post nothing, mark nothing.

## What to do

1. Invoke the `release-substack-text` skill from the `broadbanner-social-distribution` plugin with `account: {{BRAND_SLUG}}` (no `brand`).
2. Then invoke the `release-substack-clips` skill from the same plugin with `account: {{BRAND_SLUG}}` (no `brand`).

Each skill reads `references/brand-account-release.md`: the Substack handle is the brand account's (`whoami({ action: "context" }).brandAccounts`), every tool call passes `account`, and posts due more than 7 days ago come back as `held` and are **never** posted by this task. Release held posts only when the member asks ("release held posts").

## Prerequisites

- **The BroadBanner connector, signed in as yourself** (the brand's owner or a brand admin, with BannerBlast on your own account). Never sign the connector in as the brand account's own address.
- **Runs on this computer**, in a browser signed in to Substack as the brand's handle (the Claude app's built-in browser or a Chrome profile with the Claude extension). The skills find it and re-check it before every Post; none open → the run skips and marks nothing.
- Your personal release tasks (no `account`) keep releasing your own queue to your own handle. This task (with its staggered hourly copies, if any) is the only one that drains the brand account's queue.
