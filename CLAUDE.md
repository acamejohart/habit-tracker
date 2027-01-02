# Habit tracker: handoff

A personal, single-user habit dashboard with reminders. Asher is the only user.

## How to work with me

- Be a ruthless mentor. Stress test ideas, say when one is bad and why, and make me think.
- Plan first. Do not write app code until I approve the plan.
- Work on a branch and open a pull request. Claude may merge its own pull requests once its checks pass (permission given 2 Jan 2027). `main` deploys live, so check the live site after merging.
- The repo is public. Never commit the secret key, the Sheet ID or link, the ntfy topic or my email.

## Stack (decided)

| Layer | Choice |
|---|---|
| UI | Static page on GitHub Pages at `habit.penpoint.net.au` |
| API and scheduler | Google Apps Script, bound to the Sheet, deployed as a web app |
| Storage | One Google Sheet |
| Push | ntfy app on my phone, with email as backup |

## Hosting state (2 Jan 2027)

- Repo `habit-tracker` with a placeholder `index.html`.
- Cloudflare `CNAME` for `habit`, DNS only. Leave the main Penpoint records alone.
- The site loaded over HTTP. HTTPS certificate was still pending. Check this first.
- Do not send the secret key over plain HTTP.

## Habits at launch

| Habit | Period | Target | Skippable |
|---|---|---|---|
| Mental mathematics, 10 min | Daily | 1 | Yes |
| Quant-style question or brainteaser | Daily | 1 | Yes |
| Gym | Weekly | 3 | Yes |
| Run | Weekly | 1 | Yes |
| Save | Weekly | $50 | No |
| Cook | Fortnightly | 1 | Yes |
| Invest | Fortnightly | $50 | No |

## Rules

- Timezone is `Australia/Sydney`, including daylight saving.
- Weeks run Monday to Sunday. The first fortnight is 4 to 17 January 2027.
- A day closes at 11:59pm. No backfilling.
- Timestamps are automatic at the moment of logging. Nobody types a time.
- A habit can be logged several times a day (two gym sessions is valid).
- Money habits log the actual dollars; entries add up.
- Any entry in the current period can be removed. Older periods are locked.
- A second tap within 60 seconds asks before logging again.
- A skip needs a reason (Sick, Exams, Injury), lowers that period's target by one and is tallied monthly.
- Targets are adjustable, down to 0 (paused). A change applies from the next day, week or fortnight.
- I raise targets at my own discretion.
- New daily, weekly or fortnightly tasks can be added. Maximum 10 active.
- Past periods must be judged against the target that applied then, so store target history.

## Reminders

All at 6pm, bundled into one push:

- Daily habits not yet done.
- Wednesday: weekly habits under half done.
- Second Wednesday of a fortnight: fortnightly habits not done.
- At risk: sessions left is at least the number of days left after today.
- Sunday: a short weekly report, sent even if everything is done, so a dead script is noticed.

Never more than two alerts a day.

## UI

- One screen with no page scrolling, on phone and laptop.
- Plain near-white background with rounded liquid glass surfaces. No background shapes, nothing metallic.
- Strong colours are accents only: letter icons, progress rings and ticks. Never fill a block with colour. Every habit colour also carries a letter. Colours editable in one place.
- Buttons squash on press. Removing an entry is hold to confirm. Menus grow from the control that opened them. Search is only in the six-week view, as its filter. Logging is never delayed by motion.
- Week calendar across the top showing what was ticked and when.
- Expand icon at top right shows six weeks, filterable by habit.
- Tasks underneath as blocks with checkboxes.

`prototype.html` is the design and behaviour reference. It is not production code.

## Known gaps in the prototype

- Nothing persists; history is made up.
- Queued target changes never take effect, and no target history is kept.
- No reminders, no at-risk logic, no weekly report.
- Tasks cannot be renamed or removed.
- "Today" is set on load and does not roll over at midnight.
- Fortnights before 4 January are only for display.
- No-scroll passes at phone, tablet and laptop sizes in desktop Chrome, but has not been checked on a real phone.

## Proposed design (not yet approved, challenge it)

- Tabs: `Habits` (id, name, period, money, skippable, colour, active), `Targets` (habit id, target, effective from), `Log` (id, habit id, server timestamp, amount, skip reason, removed at).
- Removal marks a row and does not delete it.
- Secret key in Script Properties. The page asks for it once per device and keeps it in `localStorage`.
- Apps Script does not answer CORS preflight requests, so send POSTs as `text/plain`. Verify this early.
- ntfy topics on the public server are readable by anyone who knows the name: use a long random one. Shared Google servers may be rate limited.
- Apps Script time triggers are not exact to the minute.

## Build order

1. Confirm HTTPS.
2. One test push from Apps Script to my phone.
3. Sheet schema and logging API.
4. UI from the prototype.
5. Reminders and weekly report.

Apps Script code should live in the repo (for example `apps-script/Code.gs`), with no secrets. Pushing to GitHub does not update the deployed script, so tell me when to copy it across and redeploy.
