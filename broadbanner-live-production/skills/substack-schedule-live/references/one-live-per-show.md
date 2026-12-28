# Substack schedule-live — One live per show

Loaded from `SKILL.md` Steps 0, 1, 4g, 5d and 8. Any accepted host or brand admin can run this skill, so two runs can
reach the same show. BroadBanner lets one of them hold it. Two lives for one show e-mail the publication's subscribers twice.

## The claim

| Step | `set_schedule` call | Goes through only if |
| --- | --- | --- |
| Claim (Step 1) | `schedule_state: "substack_scheduling"`, `expectState: "title_customized"` | the show is still `title_customized` |
| Take over (Recovery pass) | `schedule_state: "substack_scheduling"`, `reclaimStale: true` | it is `substack_scheduling` and untouched for 30 minutes |
| Renew, right before the click that creates the live | `schedule_state: "substack_scheduling"`, `expectUpdatedAt: CLAIM` | nobody has written to the show since your last write |
| Final write (Step 8a) | `schedule_state: "substack_scheduled"`, link and key, `expectUpdatedAt: CLAIM` | same |

`CLAIM` is `updated.updated_at` from your last successful write to this show, sent back exactly as it came. Every reply
gives a new one. Never read it from the list again to get past a conflict: that would hand you someone else's claim.

## When a person must click

If the click that **creates the live** is blocked, a person has to do it, and they may be away for a while:

1. Ask: "Everything is filled in for {showTitle}. Ready to click {button text} now?" Don't ask for the click yet.
2. After their yes, renew. On a conflict, say someone else has scheduled this show, close the tab and stop.
3. Then: "Click **{button text}** now. If more than 10 minutes pass, don't click; tell me instead."
4. If the answer comes more than 10 minutes later and they haven't clicked, renew again before asking again. If they clicked
   late, go on to Step 6: Step 8a's condition decides whether the show is still yours.

In an unattended run nobody can click: close the tab, leave the show for the Recovery pass and report it.

## On `schedule_state_conflict`

The error carries `current`: `schedule_state`, `updated_at`, `has_link`, `has_key`. Only this error code means someone else
has the show; every other error is handled as usual.

| Where | Do |
| --- | --- |
| Claim or take over | Create nothing. Report "being scheduled by someone else". After a retried claim whose reply was lost: "already being scheduled; the next run will check it" |
| Renew | Close the tab, create nothing, report it. If only an unrelated edit caused it, a later run recovers the show |
| Final write, `current` still `substack_scheduling`, no link and no key | Someone edited the show. Write once more with `expectUpdatedAt: current.updated_at` |
| Final write, past `substack_scheduling`, `has_link: false` and `has_key: true` | Another run found your live and saved its key; that dialog doesn't show the link. Write the link alone with `expectUpdatedAt: current.updated_at`, then do Step 8b |
| Final write, still `substack_scheduling`, `has_link: false` and `has_key: true` | Someone saved a key by hand. Write the link alone the same way, do Step 8b, and report "A stream key was already saved for {showTitle}; it wasn't replaced. Check it against Substack: this live's key ends in {last 4 characters}." The show stays claimed; the Recovery pass finishes it |
| Final write, anything else, or a second conflict | The live exists: report its link and the "if there are two, delete the extra one; if there is one, leave it" line from Step 8a, skip Step 8b |
| Saving the key or state of a live that already existed (Step 2c, Recovery pass) | This run created nothing: leave the show and report "someone else just updated it" |
| Co-host invite | Stop writing invites for this show and report it |

A retried final write that had already landed answers `ok: true, changed: false`: that is success, also for a link saved alone
while the key stays masked. Go on to Step 8b.

If a call is refused because you're no longer a host of the show after the live was created, report the link and say
a Substack live exists that BroadBanner couldn't record.
