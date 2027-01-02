// Run with: node --test
// The sheet and the page's API, through doPost, against the fakes in fakes.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from './fakes.mjs';

// Monday 4 January 2027, 9am in Sydney.
const MONDAY = '2027-01-03T22:00:00Z';
let serial = 0;
const newId = () => 'entry-' + String(++serial).padStart(6, '0');

function start({ now = MONDAY, setupAt = '2027-01-02T00:00:00Z', ...options } = {}) {
  const app = load({ props: { API_KEY: 'k' }, now: setupAt, ...options });
  app.context.setup();
  app.at = time => { app.clock = Date.parse(time); return app; };
  app.at(now);
  app.events.length = 0;
  app.send = (action, body = {}) => app.post(JSON.stringify({ key: 'k', action, ...body }));
  app.log = (habitId, more = {}) => app.send('log', { id: newId(), habitId, ...more });
  app.skip = (habitId, reason = 'Sick', more = {}) => app.send('skip', { id: newId(), habitId, reason, ...more });
  app.add = (name, more = {}) => app.send('addHabit', { id: newId(), name, period: 'd', target: 1, ...more });
  app.habit = (id, reply = app.send('state')) => reply.state.habits.find(h => h.id === id);
  app.rows = name => app.tabs.get(name).cells.slice(1);
  return app;
}
const fails = (reply, error) => { assert.equal(reply.ok, false); assert.equal(reply.error, error); };
const works = reply => { assert.equal(reply.ok, true, reply.error); return reply; };

/* ---- Setup ---- */

test('setup creates text tabs and seeds the launch habits once', () => {
  const app = start();
  assert.deepEqual([...app.tabs.keys()], ['Habits', 'Targets', 'Log']);
  assert.deepEqual(app.rows('Habits').map(r => r.slice(0, 7).join()), [
    'maths,Maths 10m,d,no,yes,maths,M', 'quant,Quant teaser,d,no,yes,quant,Q', 'gym,Gym,w,no,yes,gym,G', 'run,Run,w,no,yes,run,R',
    'save,Save,w,yes,no,save,S', 'cook,Cook,f,no,yes,cook,C', 'invest,Invest,f,yes,no,invest,I']);
  assert.deepEqual(app.rows('Targets').map(r => r[1]), ['1', '1', '3', '1', '50', '1', '50']);
  assert.ok(app.tabs.get('Log').formats[999].every(f => f === '@'));
  const all = () => JSON.stringify([...app.tabs.values()].map(t => t.cells)), before = all();
  app.context.setup();
  assert.equal(all(), before);
  works(app.send('archiveHabit', { habitId: 'run' }));
  works(app.send('renameHabit', { habitId: 'gym', name: 'Lift' }));
  app.context.setup();
  assert.equal(app.rows('Habits').length, 7);
  assert.equal(app.habit('gym').name, 'Lift');
});

test('setup finishes an interrupted run and refuses to overwrite', () => {
  const app = load({ props: { API_KEY: 'k' } });
  app.failWrite = 'Habits';
  assert.throws(() => app.context.setup(), /failed/);
  app.failWrite = null;
  app.context.setup();
  assert.equal(app.tabs.get('Habits').getLastRow(), 8);
  app.tabs.get('Log').cells[0][1] = 'mine';
  assert.throws(() => app.context.setup(), /top row of Log should be/);
  app.tabs.get('Log').cells = [[], ['data']];
  assert.throws(() => app.context.setup(), /top row of Log should be/);
});

test('files load in any order, and the manifest asks only for the bound sheet', () => {
  works(start({ reverse: true }).send('state'));
  const manifest = JSON.parse(readFileSync(new URL('../apps-script/appsscript.json', import.meta.url), 'utf8'));
  assert.deepEqual(manifest.oauthScopes.filter(s => /spreadsheets|drive/.test(s)), ['https://www.googleapis.com/auth/spreadsheets.currentonly']);
});

/* ---- Request handling ---- */

test('the key is checked before anything else', () => {
  const app = start();
  for (const key of ['x', '', null, ['k'], { k: 1 }]) fails(app.send('log', { key, id: newId(), habitId: 'gym' }), 'unauthorised');
  assert.deepEqual(app.events, []);
});

test('writes flush before releasing the lock, and a busy lock is an error', () => {
  const app = start();
  works(app.log('gym'));
  assert.deepEqual(app.events, ['lock', 'write Log', 'flush', 'release']);
  app.lockFree = false;
  fails(app.log('run'), 'busy');
  assert.equal(app.rows('Log').length, 1);
});

test('a sheet failure is a JSON error, frees the lock and can be retried', () => {
  const app = start(), id = newId();
  app.failWrite = 'Log';
  fails(app.log('gym', { id }), 'server_error');
  assert.equal(app.locked, false);
  app.failWrite = null;
  works(app.log('gym', { id }));
  app.tabs.delete('Log');
  fails(app.send('state'), 'server_error');
});

test('malformed and hostile requests return codes and write nothing', () => {
  const app = start(), id = 'entry-hostile';
  for (const action of [undefined, null, 7, 'constructor', '__proto__', ['log']]) fails(app.send(action), 'unknown_action');
  for (const bad of [undefined, null, 5, '', 'short', '=cmd|x!A1', '-1234567890', 'has space 1', 'x'.repeat(65), { a: 1 }]) {
    fails(app.send('log', { id: bad, habitId: 'gym' }), 'invalid_id');
  }
  for (const habitId of [undefined, null, 'nope', '__proto__', ['gym']]) fails(app.send('log', { id, habitId }), 'habit_not_found');
  for (const target of [-1, 1.5, '3', null, undefined, 100, true]) fails(app.send('setTarget', { habitId: 'gym', target }), 'invalid_target');
  fails(app.send('setTarget', { habitId: 'save', target: 100000 }), 'invalid_target');
  for (const name of [undefined, 7, '', '   ', '\u200b', '\ud800', 'x'.repeat(41), 'x'.repeat(1e5)]) fails(app.add(name), 'invalid_name');
  fails(app.add('Read', { period: 'm' }), 'invalid_period');
  fails(app.add('Read', { money: 'yes' }), 'invalid_money');
  fails(app.add('Read', { money: true, skippable: true }), 'invalid_skippable');
  fails(app.add('Read', { id: 'x' }), 'invalid_id');
  fails(app.add('Read', { target: undefined }), 'invalid_target');
  for (const action of ['setTarget', 'renameHabit', 'archiveHabit']) fails(app.send(action, { habitId: 'nope', name: 'x', target: 1 }), 'habit_not_found');
  fails(app.send('remove', { id: 'nope' }), 'entry_not_found');
  assert.ok(!app.events.some(e => e.startsWith('write')));
});

/* ---- Logging ---- */

test('a log uses server time only and returns fresh state', () => {
  const app = start(), id = newId();
  const reply = works(app.log('gym', { id, date: '2026-12-01', at: '2026-12-01T00:00:00Z', timestamp: 1 }));
  assert.deepEqual(app.rows('Log'), [[id, 'gym', '2027-01-03T22:00:00.000Z', '2027-01-04', '', '', '']]);
  assert.deepEqual(reply.state.entries, [{ id, habitId: 'gym', at: '2027-01-03T22:00:00.000Z', date: '2027-01-04', amount: null, skip: null }]);
  assert.deepEqual(app.habit('gym', reply).current, { start: '2027-01-04', end: '2027-01-10', target: 3, done: 1, skips: 0, status: 'unfinished' });
});

test('the day changes at midnight in Sydney, in summer and winter', () => {
  const day = (now, habit = 'maths') => works(start({ now }).log(habit)).state.entries[0].date;
  assert.equal(day('2027-01-04T12:59:59.999Z'), '2027-01-04');
  assert.equal(day('2027-01-04T13:00:00Z'), '2027-01-05');
  assert.equal(day('2027-07-01T13:59:59Z'), '2027-07-01');
  assert.equal(day('2027-07-01T14:00:00Z'), '2027-07-02');
  // 4 April has 25 hours and 3 October has 23.
  assert.equal(day('2027-04-03T12:59:59Z'), '2027-04-03');
  assert.equal(day('2027-04-03T13:00:00Z'), '2027-04-04');
  assert.equal(day('2027-04-04T13:59:59Z'), '2027-04-04');
  assert.equal(day('2027-04-04T14:00:00Z'), '2027-04-05');
  assert.equal(day('2027-10-02T14:00:00Z'), '2027-10-03');
  assert.equal(day('2027-10-03T12:59:59Z'), '2027-10-03');
  assert.equal(day('2027-10-03T13:00:00Z'), '2027-10-04');
  assert.equal(day('2027-12-31T12:59:59Z'), '2027-12-31');
  assert.equal(day('2027-12-31T13:00:00Z'), '2028-01-01');
});

test('a retry never adds a second row, even after midnight, removal or archiving', () => {
  const app = start(), id = newId();
  works(app.log('gym', { id }));
  assert.equal(works(app.log('gym', { id })).replayed, true);
  app.at('2027-01-20T00:00:00Z');
  assert.equal(works(app.log('gym', { id })).replayed, true);
  works(app.send('archiveHabit', { habitId: 'gym' }));
  assert.equal(works(app.log('gym', { id })).replayed, true);
  assert.equal(app.rows('Log').length, 1);

  const other = start(), gone = newId();
  works(other.log('run', { id: gone }));
  works(other.send('remove', { id: gone }));
  assert.deepEqual(works(other.log('run', { id: gone })).state.entries, []);
  fails(other.log('gym', { id: gone }), 'id_conflict');
});

test('a repeat within 60 seconds needs confirmation', () => {
  const app = start(), id = newId();
  works(app.log('gym', { id }));
  app.clock += 59999;
  const reply = app.log('gym');
  fails(reply, 'needs_confirmation');
  assert.equal(reply.lastLoggedAt, '2027-01-03T22:00:00.000Z');
  for (const confirmed of ['true', 1, false]) fails(app.log('gym', { confirmed }), 'needs_confirmation');
  works(app.log('run'));
  app.clock += 1;
  works(app.log('gym'));
  works(app.log('gym', { confirmed: true }));
  assert.equal(app.habit('gym').current.done, 3);
});

test('skips and removed entries are not repeats, but midnight does not excuse one', () => {
  const app = start({ now: '2027-01-04T12:59:50Z' }), id = newId();
  works(app.skip('maths'));
  works(app.log('maths', { id }));
  fails(app.skip('maths'), 'needs_confirmation');
  works(app.skip('maths', 'Sick', { confirmed: true }));
  works(app.send('remove', { id }));
  works(app.log('maths'));
  app.clock += 20000;
  fails(app.log('maths'), 'needs_confirmation');
});

test('skips need a listed reason and a skippable habit', () => {
  const app = start();
  for (const reason of [undefined, '', 'sick', 'Lazy', ['Sick']]) fails(app.skip('gym', reason ?? null), 'invalid_reason');
  fails(app.skip('save'), 'not_skippable');
  for (const reason of ['Sick', 'Exams', 'Injury']) works(app.skip('gym', reason, { confirmed: true }));
  const reply = works(app.skip('run'));
  assert.equal(app.habit('run', reply).current.status, 'met_with_skips');
  assert.equal(app.habit('gym', reply).current.skips, 3);
  assert.equal(reply.state.entries[0].skip, 'Sick');
});

test('money amounts are checked and add up exactly', () => {
  const app = start();
  for (const amount of [undefined, null, 0, 0.001, 0.009, -5, 1.005, 99999.01, 100000, '50', NaN, [5]]) fails(app.log('save', { amount }), 'invalid_amount');
  fails(app.log('gym', { amount: 5 }), 'invalid_amount');
  for (const amount of [0.1, 0.2, 0.29, 1.15, 99999, 0.01]) works(app.log('save', { amount, confirmed: true }));
  assert.equal(app.habit('save').current.done, 100000.75);
  assert.equal(app.habit('save').current.status, 'met');
  assert.deepEqual(app.rows('Log').map(r => r[4]), ['0.10', '0.20', '0.29', '1.15', '99999.00', '0.01']);
});

test('an entry can be deleted on any day and brought back, and the row stays', () => {
  const app = start({ now: '2027-01-05T00:00:00Z' }), id = newId();
  works(app.log('gym', { id }));
  app.at('2027-02-20T00:00:00Z');
  const seen = reply => reply.state.entries.some(e => e.id === id), around = { from: '2027-01-04', to: '2027-02-28' };
  assert.equal(seen(works(app.send('state', around))), true);
  assert.equal(seen(works(app.send('remove', { id, ...around }))), false);
  assert.equal(works(app.send('remove', { id })).replayed, true);
  assert.equal(app.rows('Log').length, 1);
  assert.equal(seen(works(app.send('restore', { id, ...around }))), true);
  assert.equal(works(app.send('restore', { id })).replayed, true);
  fails(app.send('restore', { id: newId() }), 'entry_not_found');
});

test('the time of an entry can be changed on any day, never its date', () => {
  const app = start({ now: '2027-01-05T00:00:00Z' }), id = newId();
  works(app.log('gym', { id }));
  app.at('2027-02-20T00:00:00Z');
  const edit = (time, more = {}) => app.send('edit', { id, time, from: '2027-01-04', to: '2027-02-28', ...more });
  assert.deepEqual(works(edit('18:40')).state.entries.map(e => [e.at, e.date]), [['2027-01-05T07:40:00.000Z', '2027-01-05']]);
  assert.equal(works(edit('18:40')).replayed, true);
  assert.equal(works(edit('00:00', { date: '2027-01-09' })).state.entries[0].date, '2027-01-05');
  for (const time of [undefined, null, '', '24:00', '7:30', '07:60', '07:30:00', 730, ['07:30']]) fails(edit(time), 'invalid_time');
  works(app.send('remove', { id }));
  fails(edit('10:00'), 'entry_not_found');
});

test('a time still to come is refused, and clock changes are handled', () => {
  const app = start({ now: '2027-01-04T22:00:00Z' }), id = newId();
  works(app.log('gym', { id }));
  fails(app.send('edit', { id, time: '09:01' }), 'future_time');
  works(app.send('edit', { id, time: '08:59' }));
  // Clocks go forward on 3 October 2027, so 2:30 am never shows, and back on 4 April, so it shows twice
  assert.equal(app.context.sydneyInstant_('2027-10-03', '02:30'), null);
  assert.equal(app.context.sydneyInstant_('2027-10-03', '03:30').toISOString(), '2027-10-02T16:30:00.000Z');
  assert.equal(app.context.sydneyInstant_('2027-04-04', '02:30').toISOString(), '2027-04-03T15:30:00.000Z');
  assert.equal(app.context.sydneyInstant_('2027-07-01', '12:00').toISOString(), '2027-07-01T02:00:00.000Z');
});

/* ---- Targets and habits ---- */

test('targets apply from the next day, week or fortnight, and the last change wins', () => {
  const app = start({ now: '2027-01-06T00:00:00Z' });
  const next = (habitId, target) => app.habit(habitId, works(app.send('setTarget', { habitId, target }))).next;
  assert.deepEqual(next('maths', 2), { target: 2, from: '2027-01-07' });
  assert.deepEqual(next('cook', 2), { target: 2, from: '2027-01-18' });
  assert.deepEqual(next('gym', 4), { target: 4, from: '2027-01-11' });
  app.clock += 1000;
  assert.deepEqual(next('gym', 5), { target: 5, from: '2027-01-11' });
  const rows = app.rows('Targets').length;
  assert.equal(works(app.send('setTarget', { habitId: 'gym', target: 5 })).replayed, true);
  assert.equal(app.rows('Targets').length, rows);
  assert.equal(app.habit('gym').target, 3);
  app.at('2027-01-11T00:00:00Z');
  assert.equal(app.habit('gym').target, 5);
  assert.equal(app.habit('gym').next, null);
  assert.deepEqual(app.habit('gym').periods.map(p => [p.start, p.target, p.status]),
    [['2026-12-28', 3, 'not_judged'], ['2027-01-04', 3, 'missed'], ['2027-01-11', 5, 'unfinished']]);
});

test('changing back to the current target clears the queue', () => {
  const app = start();
  works(app.send('setTarget', { habitId: 'gym', target: 0 }));
  app.clock += 1;
  assert.equal(app.habit('gym', works(app.send('setTarget', { habitId: 'gym', target: 3 }))).next, null);
});

test('a new habit can be logged at once and is judged from its first full period', () => {
  const app = start({ now: '2027-01-06T00:00:00Z' }), id = newId();
  const habit = app.habit(id, works(app.add('  Read\n a  book ', { id, period: 'w', target: 2 })));
  assert.equal(habit.name, 'Read a book');
  assert.equal(habit.letter, 'E');
  assert.equal(habit.colour, 'spare-1');
  assert.equal(habit.skippable, true);
  assert.equal(habit.target, 2);
  assert.equal(habit.next, null);
  assert.equal(works(app.log(id)).state.entries.length, 1);
  assert.equal(works(app.add('Read', { id, period: 'w', target: 2 })).replayed, true);
  fails(app.add('Read', { id, period: 'f', target: 2 }), 'id_conflict');
  app.at('2027-01-19T00:00:00Z');
  assert.deepEqual(app.habit(id).periods.map(p => p.status), ['not_judged', 'missed', 'unfinished']);
});

test('ten habits can be active, and a paused one frees its place next period', () => {
  const app = start();
  for (const name of ['Alpha', 'Beta', 'Delta']) works(app.add(name));
  fails(app.add('Echo'), 'too_many_active');
  const paused = newId();
  works(app.add('Echo', { id: paused, target: 0 }));
  fails(app.send('setTarget', { habitId: paused, target: 1 }), 'too_many_active');
  works(app.send('setTarget', { habitId: 'maths', target: 2 }));
  app.clock += 1;
  works(app.send('setTarget', { habitId: 'maths', target: 0 }));
  fails(app.add('Foxtrot'), 'too_many_active');
  app.at('2027-01-05T00:00:00Z');
  // Queued above 0 counts as active straight away.
  works(app.send('setTarget', { habitId: paused, target: 1 }));
  fails(app.add('Foxtrot'), 'too_many_active');
  works(app.send('archiveHabit', { habitId: 'quant' }));
  works(app.add('Foxtrot'));
});

test('letters stay unique, including against archived habits', () => {
  const app = start();
  works(app.send('archiveHabit', { habitId: 'gym' }));
  works(app.add('Gym'));
  works(app.add('12'));
  works(app.add('読書', { target: 0 }));
  for (let i = 0; i < 26; i++) works(app.add('M' + '!'.repeat(i), { target: 0 }));
  const habits = app.send('state').state.habits;
  assert.equal(habits.length, 36);
  assert.equal(new Set(habits.map(h => h.letter)).size, 36);
  assert.equal(habits[7].letter, 'Y');
  assert.equal(works(app.add('M?', { target: 0 })).state.habits.at(-1).letter, 'G');
  fails(app.add('M??', { target: 0 }), 'no_letter_left');
});

test('an archived habit keeps its history and takes no more changes', () => {
  const app = start(), id = newId();
  works(app.log('gym', { id }));
  app.at('2027-01-12T00:00:00Z');
  const reply = works(app.send('archiveHabit', { habitId: 'gym' }));
  const gym = app.habit('gym', reply);
  assert.equal(gym.archivedFrom, '2027-01-12');
  assert.deepEqual(gym.periods.map(p => p.status), ['not_judged', 'missed', 'not_judged']);
  assert.equal(reply.state.entries[0].id, id);
  fails(app.log('gym'), 'habit_archived');
  fails(app.skip('gym'), 'habit_archived');
  fails(app.send('setTarget', { habitId: 'gym', target: 1 }), 'habit_archived');
  fails(app.send('renameHabit', { habitId: 'gym', name: 'X' }), 'habit_archived');
  assert.equal(works(app.send('archiveHabit', { habitId: 'gym' })).replayed, true);
});

test('names cannot run as formulas and come back unchanged', () => {
  for (const keepApostrophe of [false, true]) {
    const app = start({ keepApostrophe });
    for (const name of ['=IMPORTXML("http://x","//a")', '+61', '-5 kg', '@home', '’til dawn', '2027', '10%', 'Água 💧']) {
      const reply = works(app.send('renameHabit', { habitId: 'gym', name }));
      assert.equal(app.habit('gym', reply).name, name);
      assert.notEqual(app.rows('Habits')[2][1], '#ERROR!');
    }
    assert.equal(app.habit('gym', app.send('renameHabit', { habitId: 'gym', name: "'=1" })).name, '’=1');
    assert.equal(works(app.add('=1+1')).state.habits.at(-1).name, '=1+1');
  }
});

/* ---- State ---- */

test('the window is limited, widened to whole fortnights and checked before writing', () => {
  const app = start();
  const state = body => app.send('state', body);
  assert.deepEqual([state({}).state.from, state({}).state.to], ['2026-11-23', '2027-01-17']);
  const wide = works(state({ from: '2027-01-06', to: '2027-03-30' })).state;
  assert.deepEqual([wide.from, wide.to], ['2027-01-04', '2027-04-11']);
  for (const body of [{ from: '2027-01-06', to: '2027-03-31' }, { from: '2027-01-06' }, { from: '2027-01-06', to: '2027-01-05' }, { from: '2027-02-30', to: '2027-03-01' }, { from: 1, to: 2 }, { from: null, to: null }]) {
    fails(state(body), 'invalid_window');
    fails(app.log('gym', body), 'invalid_window');
  }
  assert.equal(app.rows('Log').length, 0);
});

test('an old window still carries the current fortnight for the tiles', () => {
  const app = start();
  works(app.log('run'));
  app.at('2027-06-01T00:00:00Z');
  works(app.log('run'));
  works(app.log('gym'));
  app.at('2027-09-01T00:00:00Z');
  const reply = works(app.log('gym', { from: '2027-01-04', to: '2027-01-10' }));
  assert.deepEqual(reply.state.entries.map(e => e.date), ['2027-01-04', '2027-09-01']);
  assert.equal(app.habit('run', reply).periods[0].start, '2027-01-04');
  assert.equal(app.habit('gym', reply).current.done, 1);
});

test('values that Sheets has retyped are still read correctly', () => {
  for (const sheetTimeZone of ['Australia/Sydney', 'America/Los_Angeles']) {
    const app = start({ sheetTimeZone }), id = newId();
    works(app.log('save', { id, amount: 12.5 }));
    const midnight = { 'Australia/Sydney': '2027-01-03T13:00:00Z', 'America/Los_Angeles': '2027-01-04T08:00:00Z' }[sheetTimeZone];
    const [entry] = app.rows('Log'), habit = app.rows('Habits')[4], target = app.rows('Targets')[4];
    entry[2] = new Date(entry[2]); entry[3] = new Date(midnight); entry[4] = 12.5;
    habit[3] = true; habit[4] = false; habit[7] = new Date(habit[7]);
    target[1] = 50; target[3] = new Date(target[3]);
    const reply = works(app.send('state'));
    assert.equal(reply.state.unreadableRows, 0);
    assert.deepEqual(reply.state.entries[0], { id, habitId: 'save', at: '2027-01-03T22:00:00.000Z', date: '2027-01-04', amount: 12.5, skip: null });
    assert.deepEqual([app.habit('save', reply).money, app.habit('save', reply).target], [true, 50]);
  }
});

test('rows that cannot be read are counted, blank rows are not', () => {
  const app = start();
  works(app.log('gym'));
  app.tabs.get('Log').cells.push([], ['bad-row-1', 'save', 'yesterday', '2027-01-04', '$50', '', '']);
  const reply = works(app.send('state'));
  assert.equal(reply.state.unreadableRows, 1);
  assert.equal(reply.state.entries.length, 1);
});

test('the log grows past the end of the sheet and stays text', () => {
  const app = start();
  Object.assign(app.tabs.get('Log'), { maxRows: 2, formats: [] });
  works(app.log('gym'));
  works(app.log('run'));
  assert.equal(app.rows('Log')[1][3], '2027-01-04');
});

test('a 12-week state on a large log is quick', () => {
  const app = start({ now: '2028-12-31T00:00:00Z' });
  const cells = app.tabs.get('Log').cells;
  app.tabs.get('Log').maxRows = 8000;
  for (let i = 0; i < 7000; i++) cells.push(['old-' + i, 'maths', '2027-01-05T00:00:00.000Z', app.context.addDays_('2027-01-05', i % 720), '', '', '']);
  const began = performance.now();
  works(app.send('state', { from: '2028-10-09', to: '2028-12-31' }));
  assert.ok(performance.now() - began < 1000);
});

/* ---- Found in review ---- */

test('a renamed or emptied tab stops setup instead of hiding the history', () => {
  for (const name of ['Habits', 'Targets', 'Log']) {
    const app = start();
    works(app.log('gym'));
    const tab = app.tabs.get(name);
    app.tabs.delete(name); app.tabs.set('Old', tab);
    fails(app.send('state'), 'server_error');
    for (const ready of ['yes', '']) {
      app.store.SHEET_READY = ready;
      if (ready || name !== 'Log') assert.throws(() => app.context.setup(), /Cannot find the tab/);
    }
    assert.equal(app.tabs.has(name), false);
    app.store.SHEET_READY = 'yes';
    app.tabs.delete('Old'); app.tabs.set(name, tab);
    app.context.setup();
    assert.equal(app.habit('gym').current.done, 1);
  }
  const app = start();
  app.tabs.get('Habits').cells.length = 1;
  assert.throws(() => app.context.setup(), /Habits tab is empty/);
});

test('bad hand edits are counted, never guessed at', () => {
  for (const [tab, row, column, value] of [['Habits', 2, 0, 'gymm'], ['Habits', 4, 3, 'y'], ['Targets', 2, 1, ' '], ['Log', 0, 6, 'FALSE'],
    ['Log', 0, 5, 'tired'], ['Log', 1, 4, ''], ['Log', 0, 1, 'nope']]) {
    const app = start();
    works(app.log('gym')); works(app.log('save', { amount: 20 }));
    app.rows(tab)[row][column] = value;
    assert.ok(works(app.send('state')).state.unreadableRows > 0, [tab, column, value].join());
  }
  const app = start();
  works(app.log('gym'));
  app.rows('Log')[0][5] = ' ';
  const reply = works(app.send('state'));
  assert.equal(app.habit('gym', reply).current.done, 1);
  assert.equal(reply.state.unreadableRows, 0);
});

test('retrying an entry whose row was damaged adds nothing', () => {
  const app = start(), id = newId();
  works(app.log('gym', { id }));
  app.rows('Log')[0][2] = 'yesterday';
  fails(app.log('gym', { id }), 'entry_unreadable');
  assert.equal(app.rows('Log').length, 1);
});

test('an entry keeps the time it arrived, even if it waited past midnight', () => {
  const app = start(), received = new Date('2027-01-04T12:59:55Z');
  app.at('2027-01-04T13:00:03Z');
  const reply = app.context.api_({ action: 'log', id: newId(), habitId: 'gym' }, received);
  assert.equal(works(reply).state.entries[0].date, '2027-01-04');
  assert.equal(reply.state.sydneyDate, '2027-01-05');
});

test('a double tap on Add makes one habit', () => {
  const app = start();
  works(app.add('Read'));
  fails(app.add('read'), 'name_taken');
  fails(app.send('renameHabit', { habitId: 'gym', name: 'Run' }), 'name_taken');
});

test('a malformed request never logs the key', () => {
  const app = start();
  fails(app.post('{key: SECRETKEY}'), 'bad_request');
  assert.ok(!app.errors.map(String).join().includes('SECRET'));
});
