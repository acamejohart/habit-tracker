/**
 * The Google Sheet: tabs, launch habits, reading and writing.
 *
 * Every cell is written as text into text-formatted cells, so Sheets never turns a
 * date or id into something else. Reading still accepts typed values, in case a
 * cell was edited by hand.
 */

const TABS = {
  Habits: ['id', 'name', 'period', 'money', 'skippable', 'colour', 'letter', 'created at', 'archived from'],
  Targets: ['habit id', 'target', 'effective from', 'set at'],
  Log: ['id', 'habit id', 'server timestamp', 'Sydney date', 'amount', 'skip reason', 'removed at'],
};

// id (also the colour name), name, period, money, skippable, letter, target
const LAUNCH_HABITS = [
  ['maths', 'Maths 10m', 'd', false, true, 'M', 1],
  ['quant', 'Quant teaser', 'd', false, true, 'Q', 1],
  ['gym', 'Gym', 'w', false, true, 'G', 3],
  ['run', 'Run', 'w', false, true, 'R', 1],
  ['save', 'Save', 'w', true, false, 'S', 50],
  ['cook', 'Cook', 'f', false, true, 'C', 1],
  ['invest', 'Invest', 'f', true, false, 'I', 50],
];

/**
 * The first run creates the tabs and launch habits. Later runs only check them: a
 * renamed tab must never be replaced by an empty one, which would hide the history.
 */
function setupSheet_() {
  const props = PropertiesService.getScriptProperties();
  const result = withLock_(() => {
    const book = SpreadsheetApp.getActiveSpreadsheet(), ready = props.getProperty('SHEET_READY') === 'yes';
    const names = Object.keys(TABS), missing = names.filter(name => !book.getSheetByName(name));
    const hasRows = name => !missing.includes(name) && book.getSheetByName(name).getLastRow() > 1;
    if (missing.length && (ready || names.some(hasRows))) {
      throw new Error('Cannot find the tab: ' + missing.join(', ') + '. If it was renamed, change its name back. Nothing was changed.');
    }
    names.forEach(name => {
      const headers = TABS[name];
      const sheet = book.getSheetByName(name) || book.insertSheet(name);
      const top = sheet.getRange(1, 1, 1, headers.length);
      const found = top.getValues()[0].map(String);
      if (!ready && sheet.getLastRow() === 0) {
        sheet.getRange(1, 1, sheet.getMaxRows(), headers.length).setNumberFormat('@');
        top.setValues([headers]);
        sheet.setFrozenRows(1);
      } else if (found.join('|') !== headers.join('|')) {
        throw new Error('The top row of ' + name + ' should be: ' + headers.join(', ') + '. Put it back, then run setup again.');
      }
    });
    if (sheet_('Habits').getLastRow() < 2) {
      if (ready || sheet_('Log').getLastRow() > 1) throw new Error('The Habits tab is empty. Restore it from File > Version history. Nothing was changed.');
      seedHabits_(new Date());
    }
    SpreadsheetApp.flush();
    props.setProperty('SHEET_READY', 'yes');
    return { ok: true };
  });
  if (!result.ok) throw new Error('The sheet is busy. Run setup again.');
}

function seedHabits_(now) {
  const habits = LAUNCH_HABITS.map(([id, name, period, money, skippable, letter]) =>
    ({ id: id, name: name, period: period, money: money, skippable: skippable, colour: id, letter: letter }));
  addHabitRows_(habits, LAUNCH_HABITS.map(row => row[6]), now);
}

/** Targets go first: if the second write fails, a stray target does no harm. */
function addHabitRows_(habits, targets, now) {
  const today = sydneyDate_(now), at = now.toISOString();
  appendRows_('Targets', habits.map((h, i) => [h.id, targets[i], periodStart_(h.period, today), at]));
  appendRows_('Habits', habits.map(h =>
    [h.id, guardText_(h.name), h.period, yesNo_(h.money), yesNo_(h.skippable), h.colour, h.letter, at, '']));
}

/** One writer at a time. Writes are flushed before the next one may start. */
function withLock_(work) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, error: 'busy' };
  try {
    return work();
  } finally {
    try {
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
    }
  }
}

function sheet_(name) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) throw new Error('Missing tab: ' + name + '. Run setup.');
  return sheet;
}

/** Data rows as arrays. Row 2 of the sheet is index 0. */
function readRows_(name) {
  const headers = TABS[name], sheet = sheet_(name);
  const rows = sheet.getRange(1, 1, Math.max(1, sheet.getLastRow()), headers.length).getValues();
  if (rows[0].join('|') !== headers.join('|')) throw new Error('The top row of ' + name + ' was changed. Run setup to see what it should be.');
  return rows.slice(1);
}

function appendRows_(name, rows) {
  const sheet = sheet_(name), first = sheet.getLastRow() + 1;
  const missing = first + rows.length - 1 - sheet.getMaxRows();
  if (missing > 0) sheet.insertRowsAfter(sheet.getMaxRows(), missing);
  sheet.getRange(first, 1, rows.length, TABS[name].length).setNumberFormat('@').setValues(rows.map(row => row.map(String)));
}

/** `row` is the sheet row number kept on each record. */
function writeCell_(name, row, header, text) {
  sheet_(name).getRange(row, TABS[name].indexOf(header) + 1).setNumberFormat('@').setValue(text);
}

/**
 * The whole sheet as records. Rows that cannot be understood are left out and
 * counted, so one bad hand edit is visible but does not stop the app.
 */
function readBook_() {
  const book = { habits: [], targets: [], log: [], unreadable: 0 };
  const unreadable = (name, row) => {
    book.unreadable++;
    console.error('Unreadable row ' + row + ' in ' + name);
  };
  const collect = (name, list, parse) => readRows_(name).forEach((cells, i) => {
    cells = cells.map(cell => (typeof cell === 'string' ? cell.trim() : cell));
    if (cells.every(cell => cell === '')) return;
    const record = parse(cells);
    if (!record) return unreadable(name, i + 2);
    record.row = i + 2;
    list.push(record);
  });

  collect('Habits', book.habits, c => {
    const createdAt = timeCell_(c[7]), archivedFrom = dateCell_(c[8]), period = String(c[2]);
    const money = yesNoCell_(c[3]), skippable = yesNoCell_(c[4]);
    if (c[0] === '' || !['d', 'w', 'f'].includes(period) || !createdAt || archivedFrom === null || money === null || skippable === null) return null;
    return { id: String(c[0]), name: unguardText_(String(c[1])), period: period, money: money, skippable: skippable,
      colour: String(c[5]), letter: String(c[6]), createdAt: createdAt, createdOn: sydneyDate_(new Date(createdAt)), archivedFrom: archivedFrom };
  });
  collect('Targets', book.targets, c => {
    const target = c[1] === '' ? NaN : Number(c[1]), effectiveFrom = dateCell_(c[2]), setAt = timeCell_(c[3]);
    if (c[0] === '' || !Number.isInteger(target) || target < 0 || !effectiveFrom || !setAt) return null;
    return { habitId: String(c[0]), target: target, effectiveFrom: effectiveFrom, setAt: setAt };
  });
  // A habit with no target at all means its id or its targets were edited.
  const aimed = new Set(book.targets.map(t => t.habitId)), known = new Map();
  book.habits.forEach(h => {
    known.set(h.id, h);
    if (!aimed.has(h.id)) unreadable('Habits', h.row);
  });
  // Every id ever used, readable or not, so a retry cannot add a second row.
  book.logIds = new Set();
  collect('Log', book.log, c => {
    const id = String(c[0]), habit = known.get(String(c[1])), skip = String(c[5]);
    if (id) book.logIds.add(id);
    const at = timeCell_(c[2]), date = dateCell_(c[3]), cents = c[4] === '' ? null : toCents_(c[4]);
    const removedAt = c[6] === '' ? '' : timeCell_(c[6]);
    if (!id || !habit || !at || !date || removedAt === null || (skip && !SKIP_REASONS.includes(skip))) return null;
    if (c[4] !== '' && cents === null) return null;
    if (habit.money && !skip && cents === null) return null;
    return { id: id, habitId: habit.id, at: at, date: date, cents: cents, skip: skip, removedAt: removedAt };
  });
  return book;
}

/** A yyyy-mm-dd date, '' for an empty cell, null if it is neither. */
function dateCell_(value) {
  if (value === '') return '';
  if (isDateObject_(value)) {
    // Sheets gives a date cell as midnight in the spreadsheet's own timezone.
    return Utilities.formatDate(value, SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), 'yyyy-MM-dd');
  }
  return isDate_(value) ? value : null;
}

/** A UTC ISO time, always in the same form so that times compare as text. Otherwise null. */
function timeCell_(value) {
  if (isDateObject_(value)) return isNaN(value.getTime()) ? null : value.toISOString();
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(value)) return null;
  const time = Date.parse(value);
  return isNaN(time) ? null : new Date(time).toISOString();
}

function isDateObject_(value) {
  return Object.prototype.toString.call(value) === '[object Date]';
}

/** true, false, or null for anything else. */
function yesNoCell_(value) {
  const text = String(value).toLowerCase();
  return text === 'yes' || text === 'true' ? true : text === 'no' || text === 'false' ? false : null;
}

function yesNo_(value) {
  return value ? 'yes' : 'no';
}

/** A leading apostrophe makes Sheets store text that would otherwise run as a formula. */
function guardText_(text) {
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

/** Sheets may keep or swallow that apostrophe, so reading copes with both. */
function unguardText_(text) {
  return /^'[=+\-@]/.test(text) ? text.slice(1) : text;
}

function sydneyDate_(date) {
  return Utilities.formatDate(date, TIMEZONE, 'yyyy-MM-dd');
}
