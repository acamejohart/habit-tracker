/**
 * Periods, targets and judging. Everything here is pure: no Google services and
 * no clock. Dates are Sydney calendar dates as yyyy-mm-dd text, and arithmetic is
 * on whole days, so daylight saving cannot shift a boundary.
 */

const DAY_MS = 86400000;
const FIRST_FORTNIGHT = '2027-01-04';
const PERIOD_DAYS = { d: 1, w: 7, f: 14 };

function isDate_(text) {
  if (typeof text !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(text)) return false;
  const time = Date.parse(text + 'T00:00:00Z');
  return !isNaN(time) && new Date(time).toISOString().slice(0, 10) === text;
}

function dayNumber_(date) {
  return Math.round(Date.parse(date + 'T00:00:00Z') / DAY_MS);
}

function addDays_(date, days) {
  return new Date((dayNumber_(date) + days) * DAY_MS).toISOString().slice(0, 10);
}

/** First day of the day, Monday-to-Sunday week or fortnight that holds this date. */
function periodStart_(period, date) {
  // The first fortnight starts on a Monday, so it anchors weeks as well.
  const length = PERIOD_DAYS[period];
  const since = dayNumber_(date) - dayNumber_(FIRST_FORTNIGHT);
  return addDays_(FIRST_FORTNIGHT, Math.floor(since / length) * length);
}

function periodEnd_(period, start) {
  return addDays_(start, PERIOD_DAYS[period] - 1);
}

function nextPeriodStart_(period, date) {
  return addDays_(periodStart_(period, date), PERIOD_DAYS[period]);
}

/**
 * The target in force for the period starting on this date, or null if none was.
 * For one effective date the latest set-at wins, and the lower row breaks a tie.
 */
function targetFor_(targets, habitId, start) {
  let best = null;
  targets.forEach(row => {
    if (row.habitId !== habitId || row.effectiveFrom > start) return;
    if (!best || row.effectiveFrom > best.effectiveFrom ||
        (row.effectiveFrom === best.effectiveFrom && row.setAt >= best.setAt)) best = row;
  });
  return best ? best.target : null;
}

/** Whole cents, or null. Accepts a number or the text stored in the sheet. */
function toCents_(amount) {
  const value = typeof amount === 'string' && amount.trim() ? Number(amount) : amount;
  if (typeof value !== 'number' || !isFinite(value)) return null;
  const cents = Math.round(value * 100);
  return cents / 100 === value ? cents : null;
}

/** A day counts from the day after creation. A week or fortnight also counts if created on its first day. */
function fullPeriod_(habit, start) {
  return habit.period === 'd' ? start > habit.createdOn : start >= habit.createdOn;
}

/**
 * Judges the period that starts on `start`. Returns its dates, target, progress and
 * status: met, met_with_skips, missed, paused, unfinished or not_judged.
 *
 * habit:   { id, period, money, createdOn, archivedFrom }
 * targets: [{ habitId, target, effectiveFrom, setAt }]
 * entries: [{ habitId, date, cents, skip, removedAt }]
 */
function judgePeriod_(habit, targets, entries, start, today) {
  const end = periodEnd_(habit.period, start);
  const inForce = targetFor_(targets, habit.id, start);
  const target = inForce || 0;
  let count = 0, cents = 0, skips = 0;
  entries.forEach(entry => {
    if (entry.habitId !== habit.id || entry.removedAt || entry.date < start || entry.date > end) return;
    if (entry.skip) skips++;
    else if (habit.money) cents += entry.cents || 0;
    else count++;
  });
  // Compare money in cents, so adding amounts never drifts.
  const done = habit.money ? cents : count;
  const needed = habit.money ? target * 100 : target;

  let status;
  if (inForce === null || !fullPeriod_(habit, start) || start > today ||
      (habit.archivedFrom && habit.archivedFrom <= end)) status = 'not_judged';
  else if (target === 0) status = 'paused';
  else if (done >= needed) status = 'met';
  else if (!habit.money && done + skips >= needed) status = 'met_with_skips';
  else status = today <= end ? 'unfinished' : 'missed';

  return { start: start, end: end, target: target, done: habit.money ? cents / 100 : count, skips: skips, status: status };
}
