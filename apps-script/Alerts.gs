/**
 * The 6pm email: what is left, what is at risk, and a report on Sundays.
 *
 * A trigger runs checkAlerts every 10 minutes and the Sydney clock decides, because
 * Google's daily triggers keep 24-hour spacing and can drift when the clocks change.
 * Email.gs draws what alertModel_ decides here.
 * A failed email is not recorded as sent, so the next run tries again until midnight.
 */

const ALERT_HOUR = 18;

/** Run by the trigger. */
function checkAlerts() {
  const result = withLock_(() => {
    const props = PropertiesService.getScriptProperties(), now = new Date();
    const today = sydneyDate_(now), hour = Number(Utilities.formatDate(now, TIMEZONE, 'H'));
    if (hour >= ALERT_HOUR && props.getProperty('LAST_ALERT_DAY') !== today) {
      const message = alertMessage_(readBook_(), today);
      if (message) sendEmail_(message.subject, message.body, message.html);
      props.setProperty('LAST_ALERT_DAY', today);
    }
    props.setProperty('LAST_CHECK', now.toISOString());
    return { ok: true };
  });
  if (!result.ok) console.log('Busy. The next run will check again.');
}

function installTrigger_() {
  if (ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'checkAlerts')) return;
  ScriptApp.newTrigger('checkAlerts').timeBased().everyMinutes(10).create();
}

/* ---- What to say. Pure from here down. ---- */

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** { subject, body, html }, or null when there is nothing to say. */
function alertMessage_(book, today) {
  const model = alertModel_(book, today);
  return model && { subject: model.subject, body: emailText_(model), html: emailHtml_(model) };
}

/**
 * What the email says, before any layout:
 *   { subject, preview, date, title, lead: [text], sections: [{ title, compact, rows, lines }] }
 * A row is { name, letter, colour, value, note, open, days }. `open` marks what can still be
 * done today in a report. `days` is a daily habit's week, as [{ name, state }]; it replaces
 * the note unless the section is compact.
 */
function alertModel_(book, today) {
  const judge = (h, start) => judgePeriod_(h, book.targets, book.log, start, today);
  const due = dueNow_(book, judge, today);
  return weekday_(today) === 6 ? reportModel_(book, judge, due, today) : reminderModel_(due, today);
}

/** Unfinished habits worth raising today: { daily, risk, behind }, each a list of rows. */
function dueNow_(book, judge, today) {
  const due = { daily: [], risk: [], behind: [] };
  book.habits.filter(h => !h.archivedFrom).forEach(h => {
    const now = judge(h, periodStart_(h.period, today));
    if (now.status !== 'unfinished') return;
    if (h.period === 'd') return due.daily.push(row_(h, { value: now.target > 1 ? progress_(h, now) : '' }));
    const needed = now.target - now.skips, daysAfter = dayNumber_(now.end) - dayNumber_(today);
    // Dollars can be paid in one go, so an unfinished money habit counts as one session.
    const left = h.money ? 1 : needed - now.done;
    const row = row_(h, { value: progress_(h, now), note: toGo_(h, now, today) + (daysAfter && left > daysAfter ? ', starting today' : '') });
    if (left >= daysAfter) due.risk.push(row);
    else if (weekday_(today) === 2 && (h.period === 'w' ? now.done < needed / 2 : daysAfter < 7)) due.behind.push(row);
  });
  return due;
}

function reminderModel_(due, today) {
  const day = WEEKDAYS[weekday_(today)], many = (rows, one, more) => (rows.length === 1 ? rows[0].name + one : rows.length + more);
  const groups = [
    { title: 'Today', rows: due.daily, says: rows => rows.length + ' left today' },
    { title: 'At risk', rows: due.risk, says: rows => many(rows, ' is at risk', ' at risk') },
    { title: 'Falling behind', rows: due.behind, says: rows => many(rows, ' is falling behind', ' falling behind') },
  ].filter(g => g.rows.length);
  if (!groups.length) return null;
  const first = groups[0], rest = groups.slice(1), title = first.says(first.rows);
  // The day keeps each subject different, so a mail app does not stack the reminders as one conversation.
  const subject = due.daily.length ? due.daily.length + ' left ' + day + ': ' + names_(due.daily, 2) : day + ': ' + title;
  return {
    subject: subject,
    preview: rest.length ? rest.map(g => g.title + ': ' + names_(g.rows, 3) + '.').join(' ')
      : due.daily.length ? 'Nothing else needs you today.' : first.rows.map(r => r.name + ', ' + r.note).join('. ') + '.',
    date: longDate_(today),
    title: title,
    lead: rest.length ? ['Also ' + rest.map(g => g.says(g.rows)).join(', and ') + '.'] : [],
    // One group needs no heading: the title has already said it.
    sections: groups.map(g => ({ title: groups.length > 1 ? g.title : '', rows: g.rows })),
  };
}

/* ---- Sunday ---- */

function reportModel_(book, judge, due, today) {
  const monday = periodStart_('w', today), fortnight = periodStart_('f', today);
  const live = book.habits.filter(h => !h.archivedFrom), rows = list => list.map(r => r.row);
  const week = weekResults_(live, judge, monday), twoWeeks = fortnightResults_(live, judge, fortnight, today);
  // Archived habits stay in the periods they finished.
  const lastWeek = weekResults_(book.habits.filter(h => !h.archivedFrom || h.archivedFrom >= monday), judge, addDays_(monday, -7));
  const lastTwo = fortnight === monday ? fortnightResults_(book.habits, judge, addDays_(monday, -14), today) : [];
  const paused = live.filter(h => judge(h, periodStart_(h.period, today)).status === 'paused');
  if (!live.length && !lastWeek.length && !lastTwo.length) return null;

  const open = due.daily.concat(due.risk), tally = tally_(week);
  const fullWeek = isFull_(week, monday);
  let title = tally.met + ' of ' + tally.all + ' met this week';
  if (tally.all && tally.met === tally.all) title = tally.all === 1 ? 'Your habit was met this week' : 'All ' + tally.all + ' met this week';
  if (!fullWeek) {
    title = twoWeeks.length ? 'Your fortnight so far' : live.length && paused.length === live.length ? 'Everything is paused'
      : live.length ? 'Your first full week starts tomorrow' : 'Last week, final';
  }
  const lead = [];
  if (fullWeek && tally.skips) lead.push(tally.skips + (tally.met > 1 ? ' of them' : '') + ' with skips.');
  if (open.length) lead.push(open.length > 3 ? open.length + ' still to do today.' : 'Still to do today: ' + names_(open, 3) + '.');

  const sections = [
    { title: fullWeek ? 'This week so far' : 'So far', rows: rows(week) },
    { title: 'Fortnight to ' + shortDate_(periodEnd_('f', fortnight)), rows: rows(twoWeeks) },
    { title: 'Worth a look', lines: observations_(live, judge, today) },
    { title: 'Last week, final', lines: lastWeek.length > 1 && isFull_(lastWeek, addDays_(monday, -7)) ? [tallyText_(tally_(lastWeek))] : [], rows: rows(lastWeek), compact: true },
    { title: 'Last fortnight, final', rows: rows(lastTwo), compact: true },
    { title: 'Paused', lines: paused.length ? [names_(paused.map(h => row_(h)), paused.length)] : [] },
  ].filter(s => (s.rows || []).length || (s.lines || []).length);

  return {
    subject: fullWeek ? 'Your week to ' + shortDate_(today) + ': ' + (tally.met === tally.all ? 'all' : tally.met + ' of') + ' ' + tally.all + ' met' : title,
    preview: lead.join(' ') || 'Nothing left to do today.',
    date: longDate_(today), title: title, lead: lead, sections: sections,
  };
}

/** Daily and weekly habits over one week, as [{ habit, status, row }]. Nothing judged or paused is listed. */
function weekResults_(habits, judge, monday) {
  const results = [];
  habits.filter(h => h.period === 'd').forEach(h => {
    const days = WEEKDAYS.map((name, i) => Object.assign({ name: name }, judge(h, addDays_(monday, i))));
    const count = status => days.filter(d => d.status === status).length;
    const met = count('met'), skips = count('met_with_skips'), missed = count('missed'), open = count('unfinished');
    const judged = met + skips + missed + open;
    if (!judged) return;
    // The same rule as the page: a daily habit meets its week when no day was missed.
    const status = missed ? 'missed' : open ? 'unfinished' : skips ? 'met_with_skips' : 'met';
    results.push({ habit: h, status: status, row: row_(h, {
      value: met + ' of ' + judged + (judged === 1 ? ' day' : ' days'), note: judged === 1 ? { met: 'Done', met_with_skips: 'Skipped', missed: 'Missed', unfinished: 'Still to do today' }[status] : skips ? skips + ' skipped' : '', open: open > 0,
      // One day on its own does not make a week to draw.
      days: judged === 1 ? null : days.map(d => ({ name: d.name, state: d.status === 'paused' ? 'not_judged' : d.status })) }) });
  });
  habits.filter(h => h.period === 'w').forEach(h => pushResult_(results, h, judge(h, monday), periodEnd_('w', monday)));
  return results;
}

function fortnightResults_(habits, judge, start, today) {
  const results = [];
  habits.filter(h => h.period === 'f').forEach(h => pushResult_(results, h, judge(h, start), today));
  return results;
}

function pushResult_(results, h, p, today) {
  if (p.status === 'not_judged' || p.status === 'paused') return;
  const open = p.status === 'unfinished';
  const words = { met: 'Met', met_with_skips: 'Met with ' + p.skips + (p.skips === 1 ? ' skip' : ' skips'), missed: 'Missed' + (p.skips ? ', ' + p.skips + ' skipped' : '') };
  results.push({ habit: h, status: p.status, row: row_(h, { value: progress_(h, p), note: open ? toGo_(h, p, today) : words[p.status], open: open && p.end === today }) });
}

/** False for a week that only caught the last days before tracking really began. */
function isFull_(results, monday) {
  return results.some(r => r.habit.period === 'w' || r.habit.createdOn < monday);
}

function tally_(results) {
  const count = status => results.filter(r => r.status === status).length;
  // As on the page: a skip can save a target, and the number saved that way is always named.
  return { all: results.length, met: count('met') + count('met_with_skips'), skips: count('met_with_skips') };
}

function tallyText_(t) {
  return t.met + ' of ' + t.all + ' met' + (t.skips ? ', ' + t.skips + ' with skips' : '') + '.';
}

/* ---- Patterns worth acting on ---- */

/** At most two sentences, and none unless the history is long and clear enough. */
function observations_(habits, judge, today) {
  const weekdays = weekdayPatterns_(habits, judge, today), runs = missedRuns_(habits, judge, today);
  return [weekdays[0], runs[0], weekdays[1], runs[1]].filter(Boolean).slice(0, 2);
}

/**
 * A weekday a daily habit keeps missing: at least 4 seen in the last 8 weeks, 3 or more and
 * 60% of them missed, and at least twice the rate of the other days.
 */
function weekdayPatterns_(habits, judge, today) {
  const found = [];
  habits.filter(h => h.period === 'd').forEach(h => {
    const seen = WEEKDAYS.map(() => 0), missed = WEEKDAYS.map(() => 0), sum = list => list.reduce((a, b) => a + b, 0);
    for (let back = 1; back <= 56; back++) {
      const day = addDays_(today, -back), status = judge(h, day).status;
      // Stop at a gap, so "the last 6 Fridays" is always true.
      if (status === 'not_judged' || status === 'paused') break;
      seen[weekday_(day)]++;
      if (status === 'missed') missed[weekday_(day)]++;
    }
    const clear = WEEKDAYS.map((name, i) => {
      const rate = missed[i] / seen[i], others = (sum(missed) - missed[i]) / (sum(seen) - seen[i]);
      return { habit: h, day: i, missed: missed[i], seen: seen[i], rate: rate, others: others };
    }).filter(d => d.seen >= 4 && d.missed >= 3 && d.rate >= 0.6 && d.others <= d.rate / 2);
    if (clear.length) found.push(clear.reduce((best, d) => (d.rate > best.rate ? d : best)));
  });
  found.sort((a, b) => b.rate - a.rate);
  const first = found.filter((d, i) => found.findIndex(other => other.day === d.day) === i);
  return first.map(d => {
    const same = found.filter(other => other.day === d.day && other !== d).map(other => row_(other.habit));
    return oneLine_(d.habit.name) + ' was missed on ' + (d.missed === d.seen ? 'all' : d.missed) + ' of the last ' + d.seen + ' ' + WEEKDAYS[d.day] + 's.' +
      (same.length ? ' ' + WEEKDAYS[d.day] + 's are also the weak day for ' + names_(same, 2) + '.' : '');
  });
}

/** A weekly or fortnightly target missed three or more times running, unless it has since been met or lowered. */
function missedRuns_(habits, judge, today) {
  const found = [];
  habits.filter(h => h.period !== 'd').forEach(h => {
    const now = judge(h, periodStart_(h.period, today)), run = [];
    if (now.status !== 'unfinished') return;
    for (let start = addDays_(now.start, -PERIOD_DAYS[h.period]); run.length < 8; start = addDays_(start, -PERIOD_DAYS[h.period])) {
      const p = judge(h, start);
      if (p.status !== 'missed') break;
      run.push(p);
    }
    if (run.length < 3 || now.target < run[0].target) return;
    const best = run.reduce((a, b) => (b.done / b.target > a.done / a.target ? b : a));
    found.push({ length: run.length, text: oneLine_(h.name) + ' missed its target in the last ' + run.length + ' finished ' + (h.period === 'w' ? 'weeks' : 'fortnights') +
      '. The best was ' + amount_(h, best.done) + ' of ' + amount_(h, best.target) + '.' });
  });
  return found.sort((a, b) => b.length - a.length).map(f => f.text);
}

/* ---- Words ---- */

function row_(h, more) {
  const name = oneLine_(h.name);
  return Object.assign({ name: name, letter: oneLine_(h.letter) || name.slice(0, 1).toUpperCase(), colour: h.colour, value: '', note: '', open: false, days: null }, more);
}

/** A name edited by hand in the Sheet could hold a line break, which a subject must not. */
function oneLine_(text) {
  return String(text).replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, ' ').trim();
}

/** "A", "A and B", or "A, B and 3 more". */
function names_(rows, most) {
  const names = rows.slice(0, most).map(r => r.name), more = rows.length - names.length;
  if (more) names.push(more + ' more');
  return names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0] || '';
}

function progress_(h, p) {
  return amount_(h, p.done) + ' of ' + amount_(h, p.target) + (p.skips && p.status === 'unfinished' ? ', ' + p.skips + ' skipped' : '');
}

/** "2 to go by Sunday", or by a date when that is next week or later. */
function toGo_(h, p, today) {
  const left = h.money ? (Math.round(p.target * 100) - Math.round(p.done * 100)) / 100 : p.target - p.skips - p.done;
  const days = dayNumber_(p.end) - dayNumber_(today);
  return amount_(h, left) + ' to go ' + (days === 0 ? 'today' : 'by ' + (days > 6 ? shortDate_(p.end) : 'Sunday'));
}

function amount_(h, value) {
  if (!h.money) return String(value);
  const parts = (value % 1 ? value.toFixed(2) : String(value)).split('.');
  return '$' + parts[0].replace(/\B(?=(\d{3})+$)/g, ',') + (parts[1] ? '.' + parts[1] : '');
}

/** Monday is 0. */
function weekday_(date) {
  return dayNumber_(date) - dayNumber_(periodStart_('w', date));
}

function shortDate_(date) {
  return Number(date.slice(8)) + ' ' + MONTHS[Number(date.slice(5, 7)) - 1];
}

function longDate_(date) {
  return WEEKDAYS[weekday_(date)] + ' ' + shortDate_(date);
}
