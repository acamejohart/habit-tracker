// Loads every .gs file into one shared scope, as Apps Script does, against fake
// Google services. Nothing is sent and nothing leaves this process.
import { readdirSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

const folder = new URL('../apps-script/', import.meta.url);
const scripts = readdirSync(folder).filter(name => name.endsWith('.gs'))
  .map(name => new vm.Script(readFileSync(new URL(name, folder), 'utf8'), { filename: name }));

/** Stricter than Sheets where its behaviour is in doubt, so the code relies on nothing unproven. */
class FakeSheet {
  constructor(app, name, rows = 1000) {
    Object.assign(this, { app, name, maxRows: rows, maxColumns: 26, cells: [], formats: [], frozen: 0 });
  }
  getMaxRows() { return this.maxRows; }
  getLastRow() { return this.cells.reduce((last, row, i) => (row?.some(v => v !== undefined && v !== '') ? i + 1 : last), 0); }
  insertRowsAfter(after, count) { if (after !== this.maxRows) throw new Error('fake only appends'); this.maxRows += count; }
  setFrozenRows(count) { this.frozen = count; }
  getRange(row, column, rows = 1, columns = 1) {
    if (row < 1 || column < 1 || rows < 1 || columns < 1 || row + rows - 1 > this.maxRows || column + columns - 1 > this.maxColumns) {
      throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
    }
    const sheet = this, grid = fill => Array.from({ length: rows }, (_, r) => Array.from({ length: columns }, (_, c) => fill(row - 1 + r, column - 1 + c)));
    return {
      getValues: () => grid((r, c) => sheet.cells[r]?.[c] ?? ''),
      setNumberFormat(format) { grid((r, c) => { (sheet.formats[r] ??= [])[c] = format; }); return this; },
      setValue(value) { return this.setValues([[value]]); },
      setValues(values) {
        if (values.length !== rows || values.some(v => v.length !== columns)) throw new Error('The number of rows or columns does not match the range.');
        sheet.app.write(sheet);
        grid((r, c) => { (sheet.cells[r] ??= [])[c] = sheet.app.store(values[r - row + 1][c - column + 1], sheet.formats[r]?.[c]); });
        return this;
      },
    };
  }
}

export function load({ props = {}, resend = () => 200, mailFails = false, now = '2027-01-02T00:00:00Z', sheetTimeZone = 'Australia/Sydney', keepApostrophe = false, reverse = false } = {}) {
  const store = { ALERT_EMAIL: 'me@example.com', ...props };
  const calls = [], mail = [], errors = [], events = [], triggers = [], tabs = new Map();
  const app = { clock: Date.parse(now), lockFree: true, failWrite: null, locked: false, rows: 1000, mailFails };
  let uuid = 0;

  class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [app.clock])); }
    static now() { return app.clock; }
  }

  const sheetApp = {
    write(sheet) {
      if (!app.locked) throw new Error('Wrote without the lock');
      if (app.failWrite === sheet.name) throw new Error('Service Spreadsheets failed');
      events.push('write ' + sheet.name);
    },
    store(value, format) {
      if (typeof value !== 'string') return value;
      if (value[0] === "'") return keepApostrophe ? value : value.slice(1);
      if (/^[=+\-@]./.test(value)) return '#ERROR!';
      if (format === '@' || value === '') return value;
      if (/^\d{4}-\d\d-\d\d$/.test(value)) return new Date(value + 'T00:00:00Z');
      return isNaN(Number(value)) ? value : Number(value);
    },
  };
  const book = {
    getSheetByName: name => tabs.get(name) ?? null,
    insertSheet: name => { const sheet = new FakeSheet(sheetApp, name, app.rows); tabs.set(name, sheet); return sheet; },
    getSpreadsheetTimeZone: () => sheetTimeZone,
  };

  const context = vm.createContext({
    Date: FakeDate,
    Intl: undefined,
    console: { log() {}, error: err => errors.push(err) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => store[k] ?? null,
      setProperty: (k, v) => { store[k] = v; },
    }) },
    UrlFetchApp: { fetch: (url, options) => {
      calls.push({ url, headers: options.headers, body: JSON.parse(options.payload) });
      const status = resend(url);
      return { getResponseCode: () => status, getContentText: () => '{}' };
    } },
    MailApp: { sendEmail: (...args) => { if (app.mailFails) throw new Error('Mail is down'); mail.push(args); } },
    ScriptApp: {
      getProjectTriggers: () => triggers.map(name => ({ getHandlerFunction: () => name })),
      newTrigger: name => ({ timeBased: () => ({ everyMinutes: m => ({ create: () => { if (![1, 5, 10, 15, 30].includes(m)) throw new Error('Bad interval'); triggers.push(name); } }) }) }),
    },
    Utilities: {
      getUuid: () => `0000-${++uuid}`,
      formatDate: (date, timeZone, pattern) => {
        const text = new Date(date.getTime()).toLocaleString('sv-SE', { timeZone });
        if (pattern === 'H') return String(Number(text.slice(11, 13)));
        if (pattern === 'yyyy-MM-dd') return text.slice(0, 10);
        if (pattern === 'yyyy-MM-dd HH:mm:ss') return text;
        throw new Error('Unknown pattern ' + pattern);
      },
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: text => ({ text, setMimeType() { return this; } }),
    },
    LockService: { getScriptLock: () => ({
      tryLock: () => { if (app.lockFree) { events.push('lock'); app.locked = true; } return app.lockFree; },
      releaseLock: () => { events.push('release'); app.locked = false; },
    }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => book, flush: () => events.push('flush') },
  });
  for (const script of reverse ? [...scripts].reverse() : scripts) script.runInContext(context);

  const post = contents => JSON.parse(context.doPost({ postData: { contents } }).text);
  return Object.assign(app, { context, store, calls, mail, errors, events, triggers, tabs, book, post });
}
