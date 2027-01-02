/**
 * The page's API. doPost in Code.gs checks the device's token (see Auth.gs), then calls api_.
 * Every reply is JSON: { ok: true, state } or { ok: false, error: 'code' }.
 * New entries are timed by the server. Only edit takes a time, and never a date.
 */

const SKIP_REASONS = ['Sick', 'Exams', 'Injury'];
const MAX_ACTIVE = 10;
const MAX_TARGET = { count: 99, money: 99999 };
const MAX_CENTS = 9999900;
const MAX_NAME = 40;
const MAX_WINDOW_DAYS = 84;
const REPEAT_MS = 60000;
// Names of the colour variables in the page.
const COLOURS = ['maths', 'quant', 'gym', 'run', 'save', 'cook', 'invest', 'spare-1', 'spare-2', 'spare-3'];

/** `receivedAt` dates an entry, so waiting for another write cannot push it past midnight. */
function api_(request, receivedAt) {
  const writes = new Map([
    ['log', log_], ['skip', skip_], ['remove', remove_], ['restore', restore_], ['edit', edit_], ['setTarget', setTarget_],
    ['addHabit', addHabit_], ['renameHabit', renameHabit_], ['archiveHabit', archiveHabit_],
  ]);
  const write = writes.get(request.action);
  if (!write && request.action !== 'state') return fail_('unknown_action');
  // Checked before writing, so a bad window cannot fail a write that was saved.
  if (!validWindow_(request)) return fail_('invalid_window');
  try {
    if (!write) return { ok: true, state: state_(readBook_(), request, new Date()) };
    return withLock_(() => {
      const now = new Date(), dated = ['log', 'skip', 'remove'].includes(request.action);
      // Each write returns an error, { replayed: true }, or nothing.
      const result = write(request, readBook_(), dated ? receivedAt : now) || {};
      if (result.error) return result;
      return Object.assign({ ok: true }, result, { state: state_(readBook_(), request, now) });
    });
  } catch (err) {
    console.error(err);
    return fail_('server_error');
  }
}

function fail_(code, details) {
  return Object.assign({ ok: false, error: code }, details);
}

/* ---- Writes ---- */

function log_(request, book, now) {
  const checked = checkEntry_(request, book);
  if (checked.error || checked.replayed) return checked;
  const habit = checked.habit, again = repeated_(request, book, habit, now, false);
  if (again) return again;
  appendEntry_(request.id, habit, now, habit.money ? (toCents_(request.amount) / 100).toFixed(2) : '', '');
}

function skip_(request, book, now) {
  const checked = checkEntry_(request, book, true);
  if (checked.error || checked.replayed) return checked;
  const again = repeated_(request, book, checked.habit, now, true);
  if (again) return again;
  appendEntry_(request.id, checked.habit, now, '', request.reason);
}

/** Asks before a second log, or a second skip, of one habit within a minute. */
function repeated_(request, book, habit, now, skips) {
  if (request.confirmed === true) return null;
  const last = book.log.filter(e => e.habitId === habit.id && Boolean(e.skip) === skips && !e.removedAt)
    .reduce((latest, e) => (e.at > latest ? e.at : latest), '');
  return last && now.getTime() - Date.parse(last) < REPEAT_MS ? fail_('needs_confirmation', { lastLoggedAt: last }) : null;
}

/** Shared by log and skip. Returns an error, { replayed: true } or { habit }. */
function checkEntry_(request, book, skipping) {
  if (!validId_(request.id)) return fail_('invalid_id');
  const habit = book.habits.find(h => h.id === request.habitId);
  if (!habit) return fail_('habit_not_found');
  if (skipping) {
    if (!SKIP_REASONS.includes(request.reason)) return fail_('invalid_reason');
    if (!habit.skippable || habit.money) return fail_('not_skippable');
  } else if (!validAmount_(habit, request.amount)) {
    return fail_('invalid_amount');
  }
  // A replay comes before the archive check: the first attempt may have been saved long ago.
  const same = book.log.find(e => e.id === request.id);
  if (same) {
    const matches = same.habitId === habit.id && same.skip === (skipping ? request.reason : '') &&
      (!habit.money || same.cents === toCents_(request.amount));
    return matches ? { replayed: true } : fail_('id_conflict');
  }
  if (book.logIds.has(request.id)) return fail_('entry_unreadable');
  if (habit.archivedFrom) return fail_('habit_archived');
  return { habit: habit };
}

function appendEntry_(id, habit, now, amount, reason) {
  appendRows_('Log', [[id, habit.id, now.toISOString(), sydneyDate_(now), amount, reason, '']]);
}

function remove_(request, book, now) {
  const entry = book.log.find(e => e.id === request.id);
  if (!entry) return fail_('entry_not_found');
  if (entry.removedAt) return { replayed: true };
  writeCell_('Log', entry.row, 'removed at', now.toISOString());
}

/** Undoes remove_. */
function restore_(request, book) {
  const entry = book.log.find(e => e.id === request.id);
  if (!entry) return fail_('entry_not_found');
  if (!entry.removedAt) return { replayed: true };
  writeCell_('Log', entry.row, 'removed at', '');
}

/** Changes the time of day of an entry, on any day. Its date never changes, so it cannot move between periods. */
function edit_(request, book, now) {
  const entry = book.log.find(e => e.id === request.id && !e.removedAt);
  if (!entry) return fail_('entry_not_found');
  const at = sydneyInstant_(entry.date, request.time);
  if (!at) return fail_('invalid_time');
  if (at.getTime() > now.getTime()) return fail_('future_time');
  if (sydneyTime_(at).slice(0, 16) === sydneyTime_(new Date(entry.at)).slice(0, 16)) return { replayed: true };
  writeCell_('Log', entry.row, 'server timestamp', at.toISOString());
}

/** The moment a Sydney clock showed this time on this date. Null if it never did, as when clocks go forward. */
function sydneyInstant_(date, time) {
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  // Summer time first: when clocks go back, a repeated time means its first showing.
  return ['+11:00', '+10:00'].map(offset => new Date(date + 'T' + time + ':00' + offset))
    .find(at => sydneyTime_(at).slice(0, 16) === date + ' ' + time) || null;
}

function setTarget_(request, book, now) {
  const habit = book.habits.find(h => h.id === request.habitId);
  if (!habit) return fail_('habit_not_found');
  if (habit.archivedFrom) return fail_('habit_archived');
  if (!validTarget_(habit.money, request.target)) return fail_('invalid_target');
  const today = sydneyDate_(now), from = nextPeriodStart_(habit.period, today);
  if (targetFor_(book.targets, habit.id, from) === request.target) return { replayed: true };
  if (request.target > 0 && activeCount_(book, today, habit.id) >= MAX_ACTIVE) return fail_('too_many_active');
  appendRows_('Targets', [[habit.id, request.target, from, now.toISOString()]]);
}

function addHabit_(request, book, now) {
  const name = cleanName_(request.name), money = request.money === true;
  if (!validId_(request.id)) return fail_('invalid_id');
  if (!name) return fail_('invalid_name');
  if (!['d', 'w', 'f'].includes(request.period)) return fail_('invalid_period');
  if (!optionalFlag_(request.money)) return fail_('invalid_money');
  // A skip lowers a target by one, which means nothing for dollars.
  if (!optionalFlag_(request.skippable) || (money && request.skippable)) return fail_('invalid_skippable');
  if (!validTarget_(money, request.target)) return fail_('invalid_target');
  const same = book.habits.find(h => h.id === request.id);
  // The name may have changed since the first attempt.
  if (same) return same.period === request.period && same.money === money ? { replayed: true } : fail_('id_conflict');
  if (nameTaken_(name, book)) return fail_('name_taken');
  if (request.target > 0 && activeCount_(book, sydneyDate_(now)) >= MAX_ACTIVE) return fail_('too_many_active');
  const letter = pickLetter_(name, book.habits);
  if (!letter) return fail_('no_letter_left');
  addHabitRows_([{ id: request.id, name: name, period: request.period, money: money,
    skippable: money ? false : request.skippable !== false, colour: pickColour_(book.habits), letter: letter }], [request.target], now);
}

function renameHabit_(request, book) {
  const habit = book.habits.find(h => h.id === request.habitId), name = cleanName_(request.name);
  if (!habit) return fail_('habit_not_found');
  if (habit.archivedFrom) return fail_('habit_archived');
  if (!name) return fail_('invalid_name');
  if (name === habit.name) return { replayed: true };
  if (nameTaken_(name, book, habit.id)) return fail_('name_taken');
  writeCell_('Habits', habit.row, 'name', guardText_(name));
}

function archiveHabit_(request, book, now) {
  const habit = book.habits.find(h => h.id === request.habitId);
  if (!habit) return fail_('habit_not_found');
  if (habit.archivedFrom) return { replayed: true };
  writeCell_('Habits', habit.row, 'archived from', sydneyDate_(now));
}

/* ---- Checks ---- */

/** Also stops a double tap on Add from making the same habit twice. */
function nameTaken_(name, book, exceptId) {
  return book.habits.some(h => h.id !== exceptId && !h.archivedFrom && h.name.toLowerCase() === name.toLowerCase());
}

function validId_(id) {
  return typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{7,63}$/.test(id);
}

function validAmount_(habit, amount) {
  if (!habit.money) return amount === undefined || amount === null;
  const cents = typeof amount === 'number' ? toCents_(amount) : null;
  return cents !== null && cents >= 1 && cents <= MAX_CENTS;
}

function validTarget_(money, target) {
  return Number.isInteger(target) && target >= 0 && target <= (money ? MAX_TARGET.money : MAX_TARGET.count);
}

function optionalFlag_(value) {
  return value === undefined || typeof value === 'boolean';
}

/** One line of visible text, or '' if the name cannot be used. */
function cleanName_(name) {
  if (typeof name !== 'string' || name.length > 200) return '';
  const text = name.replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, ' ').trim()
    .replace(/^'/, '\u2019'); // Sheets treats a leading straight apostrophe as its own.
  // Half an emoji cannot be stored.
  if (/\p{Cs}/u.test(text) || !/[\p{L}\p{N}\p{P}\p{S}]/u.test(text)) return '';
  return Array.from(text).length <= MAX_NAME ? text : '';
}

function validWindow_(request) {
  const from = request.from, to = request.to;
  if (from === undefined && to === undefined) return true;
  return isDate_(from) && isDate_(to) && from <= to && dayNumber_(to) - dayNumber_(from) < MAX_WINDOW_DAYS;
}

/** Habits with a current or queued target above 0. `exceptId` leaves one out. */
function activeCount_(book, today, exceptId) {
  return book.habits.filter(h => h.id !== exceptId && !h.archivedFrom &&
    (targetFor_(book.targets, h.id, periodStart_(h.period, today)) > 0 ||
     targetFor_(book.targets, h.id, nextPeriodStart_(h.period, today)) > 0)).length;
}

/** Prefers a letter from the name. Reuses an archived habit's letter only when all 36 are gone. */
function pickLetter_(name, habits) {
  const all = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const wanted = Array.from(name.toUpperCase().replace(/[^A-Z0-9]/g, '') + all);
  const free = list => wanted.find(letter => !list.some(h => h.letter === letter));
  return free(habits) || free(habits.filter(h => !h.archivedFrom)) || '';
}

/** A colour nobody has, or else the one fewest unarchived habits have. */
function pickColour_(habits) {
  const uses = (list, colour) => list.filter(h => h.colour === colour).length;
  const live = habits.filter(h => !h.archivedFrom);
  return COLOURS.find(c => !uses(habits, c)) ||
    COLOURS.reduce((best, c) => (uses(live, c) < uses(live, best) ? c : best));
}

/* ---- State ---- */

/**
 * Everything the page draws. The window is widened to whole fortnights (and so whole
 * weeks), and the current fortnight's entries are always included for the tiles.
 */
function state_(book, request, now) {
  const today = sydneyDate_(now), monday = periodStart_('w', today);
  const from = periodStart_('f', request.from || addDays_(monday, -35));
  const to = periodEnd_('f', periodStart_('f', request.to || addDays_(monday, 6)));
  const thisFortnight = periodStart_('f', today), fortnightEnd = periodEnd_('f', thisFortnight);
  const live = book.log.filter(e => !e.removedAt);

  const habits = book.habits.map(h => {
    // Grouped by period first, so judging 12 weeks does not rescan the log.
    const targets = book.targets.filter(t => t.habitId === h.id), groups = new Map();
    live.forEach(e => {
      if (e.habitId !== h.id) return;
      const start = periodStart_(h.period, e.date);
      if (!groups.has(start)) groups.set(start, []);
      groups.get(start).push(e);
    });
    const judge = start => judgePeriod_(h, targets, groups.get(start) || [], start, today);
    const current = judge(periodStart_(h.period, today));
    const nextFrom = nextPeriodStart_(h.period, today), nextTarget = targetFor_(targets, h.id, nextFrom) || 0;
    const last = [to, today, h.archivedFrom || today].sort()[0], periods = [];
    const created = periodStart_(h.period, h.createdOn);
    for (let start = from > created ? from : created; start <= last; start = nextPeriodStart_(h.period, start)) periods.push(judge(start));
    return {
      id: h.id, name: h.name, period: h.period, money: h.money, skippable: h.skippable, colour: h.colour, letter: h.letter,
      createdAt: h.createdAt, archivedFrom: h.archivedFrom || null,
      target: current.target,
      next: !h.archivedFrom && nextTarget !== current.target ? { target: nextTarget, from: nextFrom } : null,
      current: current, periods: periods,
    };
  });

  const known = new Set(book.habits.map(h => h.id));
  const entries = live
    .filter(e => known.has(e.habitId) && ((e.date >= from && e.date <= to) || (e.date >= thisFortnight && e.date <= fortnightEnd)))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
    .map(e => ({ id: e.id, habitId: e.habitId, at: e.at, date: e.date, amount: e.cents === null ? null : e.cents / 100, skip: e.skip || null }));

  return { sydneyDate: today, serverTime: now.toISOString(), from: from, to: to, habits: habits, entries: entries, unreadableRows: book.unreadable,
    lastCheck: PropertiesService.getScriptProperties().getProperty('LAST_CHECK') };
}
