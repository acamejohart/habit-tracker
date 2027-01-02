# Habit tracker: handoff

A personal, single-user habit dashboard with reminders. Asher is the only user.

## How to work with me

- Be a ruthless mentor. Stress test ideas, say when one is bad and why, and make me think.
- Plan first. Do not write app code until I approve the plan.
- Work on a branch and open a pull request. Claude may merge its own pull requests once its checks pass (permission given 2 Jan 2027). `main` deploys live, so check the live site after merging.
- The repo is public. Never commit the PIN, a device token or key, the Sheet ID or link, the Telegram bot token or chat ID, or my email.
- The web app URL is the one exception: I chose on 2 Jan 2027 to build it into the page (`HOME` in `index.html`) so a device only needs the PIN. The PIN is therefore the only barrier.

## Stack (decided)

| Layer | Choice |
|---|---|
| UI | Static page on GitHub Pages at `habit.penpoint.net.au` |
| API and scheduler | Google Apps Script, bound to the Sheet, deployed as a web app |
| Storage | One Google Sheet |
| Alerts | Email. Google's own mail from Apps Script for now; Resend later if wanted |

## Hosting state (2 Jan 2027)

- `index.html` is the real page. It asks for the PIN, once per device. `index.html#demo` shows sample data.
- Cloudflare `CNAME` for `habit`, DNS only. Leave the main Penpoint records alone.
- HTTPS works and HTTP redirects to it (checked 2 Jan).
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
- Timestamps are automatic at the moment of logging. The time of day can be corrected afterwards, on any day, but never the date.
- A habit can be logged several times a day (two gym sessions is valid).
- Money habits log the actual dollars; entries add up.
- Any entry can be deleted, on any day, with Undo. Changing the past changes that period's result. Nothing can be added to a past day.
- A second tap within 60 seconds asks before logging again.
- A skip needs a reason (Sick, Exams, Injury), lowers that period's target by one and is tallied monthly. Skips are unlimited, but "met with skips" is reported separately from "met".
- Targets are adjustable, down to 0 (paused). A change applies from the next day, week or fortnight.
- I raise targets at my own discretion.
- New daily, weekly or fortnightly tasks can be added. Maximum 10 active.
- Logging starts as soon as the app works, but each habit is judged from its first full period.
- Past periods must be judged against the target that applied then, so store target history.

## Reminders

All at 6pm, bundled into one email. Check the Sydney clock every 10 minutes and send once after 6pm, because Google's daily triggers can drift when the clocks change:

- Daily habits not yet done.
- Wednesday: weekly habits under half done.
- Second Wednesday of a fortnight: fortnightly habits not done.
- At risk: not finished, and sessions left is at least the number of days left after today. An unfinished money habit counts as one session.
- Sunday: a short weekly report, sent even if everything is done. It shows this week so far and last week's final result.
- The page shows when the last reminder ran, so a dead script is noticed.

Never more than two alerts a day.

## UI

- One screen with no page scrolling, on phone and laptop.
- Plain near-white background with rounded liquid glass surfaces. No background shapes, nothing metallic.
- Every shade that is not a habit colour is one hue (blue-grey). No red: urgency, errors and deleting are said in words ("Due Sunday", "$50 by Sun", "Due tonight" from 6pm), by the same at-risk rule as the email.
- The background fills the whole phone. Phones ignore gradients behind the clock and toolbar, so `html` and `body` have a real background colour and the gradient starts and ends on it.
- Strong colours are accents only: letter icons, progress rings and ticks. Never fill a block with colour. Every habit colour also carries a letter, except the month's dots. Colours editable in one place.
- Buttons squash on press. Removing an entry is hold to confirm. Menus grow from the control that opened them. Search is only in the month view, as its filter. Logging is never delayed by motion.
- Menus and in-button options open from, and close back to, the same spot. One pill glides between choices.
- Times read "8:25 am", or 24-hour ("21:05") where space is tight. Never "8:25a".
- Week calendar across the top showing what was ticked and when.
- Expand icon at top right shows one month, turned a month at a time and filterable by habit. It replaces the task blocks while open.
- Never squeeze detail into a day. In the month a day is its date and at most four dots, one per habit done (hollow means skipped; on a phone three marks, counting "+2"). A small key sits in the footer. A Today button shows whenever today is not on screen or not chosen. Each week has one short result. Everything else shows in the panel for the chosen day or week.
- Each entry is a block. Tapping it opens it in place to change the time or hold to delete, on any day.
- Liquid Glass: bright edges, clear middle, a glass lens that slides to the chosen day. Only what floats over other content blurs it, because each live blur costs a layer.
- In the real app, judge each past week with the target that applied then. The prototype uses today's targets.
- Tasks underneath as blocks with checkboxes.

`prototype.html` is the earlier design reference, with made-up data. Change `index.html` from now on.

## Saving from the page

- A tap shows at once, and the page says "logged" only when the script has saved it.
- Unsaved changes wait in `localStorage`, one key each so two tabs cannot overwrite each other, and go out one at a time in order.
- A tap that misses its day is never saved as the next day. The page says so and waits for OK.
- The script's clock wins if the device's is more than 30 seconds out.
- A reply must never clear a field, move the caret or cancel a hold.
- The policy in the page's `<meta>` tag allows requests only to Google's script hosts.

## Known gaps in the prototype

- Nothing persists; history is made up.
- Queued target changes never take effect, and no target history is kept.
- No reminders, no at-risk logic, no weekly report.
- Tasks cannot be renamed or removed.
- "Today" is set on load and does not roll over at midnight.
- Fortnights before 4 January are only for display.
- No-scroll passes at phone, tablet and laptop sizes in desktop Chrome, but has not been checked on a real phone.

## Design (approved 2 Jan 2027)

- Tabs: `Habits` (id, name, period, money, skippable, colour, letter, created at, archived from), `Targets` (habit id, target, effective from, set at), `Log` (id, habit id, server timestamp, Sydney date, amount, skip reason, removed at).
- Setup never recreates a tab after the first run. A renamed tab is an error, so history cannot be hidden.
- Rows edited by hand into something unreadable are skipped and counted, and the page should show that count.
- A week or fortnight counts as full if the habit was added on its first day. A day counts from the day after.
- Script files: `Code.gs` (setup, key check, email), `Sheet.gs` (storage), `Periods.gs` (judging), `Api.gs` (page actions), `Alerts.gs` (what the 6pm email says), `Email.gs` (how it looks), `Auth.gs` (PIN and devices). The header of `Api.gs` and `tests/api.test.mjs` show the request format.
- Target 0 means paused. An archive date means removed.
- The page creates each entry's id, so a retry cannot log twice.
- Removal marks a row and does not delete it.
- Access: the script checks a PIN (`APP_PIN` in Script Properties) once per device, then the device uses its own random token. Only the token's hash is stored. Wrong PINs are limited across all callers. Never check the PIN in the page: anyone can change the page with Inspect Element. Changing the PIN signs out every device. Send the token in the POST body, never in a URL.
- Before the PIN, the page is blurred over made-up entries, which fade into the real ones. Never load real habits behind the blur: Inspect Element would show them.
- A signed-out device must wipe its habits from the page and from storage, not just hide them.
- Apps Script does not answer CORS preflight requests, so send POSTs as `text/plain`. Verify this early.
- ntfy was dropped: its free limit is per IP address, and Apps Script shares Google's.
- Apps Script time triggers are not exact to the minute.

## Browser checks

`tests/ui` runs the page in headless Chrome. `app.mjs` and `offline.mjs` run it against the real script code with Google simulated, and swap `HOME` for a made-up address. Usage is at the top of `tests/ui/drive.mjs`. `node --test` covers the script.

## Build order

1. Connection test: one push, one email, and a reply the live site can read.
2. Sheet schema and logging API.
3. UI from the prototype.
4. Reminders and weekly report.

Apps Script code should live in the repo (for example `apps-script/Code.gs`), with no secrets. Pushing to GitHub does not update the deployed script, so tell me when to copy it across and redeploy.
