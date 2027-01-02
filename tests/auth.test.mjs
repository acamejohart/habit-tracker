// Run with: node --test
// The PIN and device tokens, through doPost, against the fakes in fakes.mjs. Every PIN here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { load } from './fakes.mjs';

const PIN = '860413', MINUTE = 60000, DAY = 1440 * MINUTE;
const token = n => String(n).padStart(64, '0');

function start(props = {}) {
  const app = load({ props: { APP_PIN: PIN, ...props } }), utilities = app.context.Utilities;
  utilities.DigestAlgorithm = { SHA_256: 'sha256' };
  utilities.Charset = { UTF_8: 'utf8' };
  // Apps Script returns signed bytes.
  utilities.computeDigest = (name, text) => [...new Int8Array(createHash(name).update(text).digest())];
  app.context.setup();
  app.send = (action, key, more = {}) => app.post(JSON.stringify({ action, key, ...more }));
  app.pair = (key, pin = PIN) => app.send('pair', key, { pin });
  app.works = key => app.send('state', key).ok;
  app.devices = () => JSON.parse(app.store.DEVICES).list;
  return app;
}

test('the PIN pairs a device, and only a hash of its token is kept', () => {
  const app = start();
  assert.equal(app.store.API_KEY, undefined);
  assert.equal(app.works(token(1)), false);
  assert.deepEqual(app.pair(token(1)), { ok: true });
  assert.equal(app.works(token(1)), true);
  assert.equal(app.works(token(2)), false);
  assert.ok(!JSON.stringify(app.store).includes(token(1)));
  assert.equal(app.devices()[0].token, createHash('sha256').update(token(1)).digest('hex'));
});

test('nothing but pairing runs without a token, and refusals give nothing away', () => {
  const app = start();
  app.pair(token(1));
  const before = JSON.stringify([...app.tabs.values()].map(t => t.cells));
  const actions = ['ping', 'state', 'log', 'skip', 'remove', 'restore', 'edit', 'setTarget', 'addHabit', 'renameHabit', 'archiveHabit', 'unpair', 'nope', '__proto__', undefined];
  const keys = [undefined, null, '', 0, true, [], {}, [token(1)], { length: 64 }, token(2), token(1) + ' ', app.devices()[0].token, PIN];
  for (const action of actions) for (const key of keys) assert.deepEqual(app.send(action, key), { ok: false, error: 'unauthorised' });
  for (const body of ['null', '[]', '1', '"pair"', '{}', '{"action":["pair"]}']) assert.equal(app.post(body).error, 'unauthorised');
  assert.deepEqual(app.post('not json'), { ok: false, error: 'bad_request' });
  assert.equal(JSON.stringify([...app.tabs.values()].map(t => t.cells)), before);
  assert.equal(app.devices().length, 1);
});

test('a retry after a lost reply does not pair twice or need the wait to end', () => {
  const app = start();
  app.pair(token(1));
  for (let i = 0; i < 5; i++) app.pair(token(2), '000000');
  assert.equal(app.pair(token(3)).error, 'locked');
  assert.deepEqual(app.pair(token(1)), { ok: true });
  assert.equal(app.devices().length, 1);
});

test('the fifth wrong PIN starts a wait that doubles, and the right PIN is not tested during it', () => {
  const app = start();
  app.pair(token(1));
  const waits = [];
  for (let i = 0; i < 18; i++) {
    const reply = app.pair(token(2), '000000');
    assert.equal(reply.error, 'wrong_pin');
    waits.push(reply.minutes);
    if (!reply.minutes) continue;
    const stored = app.store.PIN_GUESSES;
    assert.deepEqual(app.pair(token(2)), { ok: false, error: 'locked', minutes: reply.minutes });
    assert.equal(app.store.PIN_GUESSES, stored);
    assert.equal(app.works(token(1)), true); // paired devices carry on
    app.clock += reply.minutes * MINUTE;
  }
  assert.deepEqual(waits, [0, 0, 0, 0, 1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 1440, 1440, 1440]);
  assert.equal(app.pair(token(2)).ok, true);
  assert.deepEqual(JSON.parse(app.store.PIN_GUESSES), { count: 0, until: 0 });
});

test('a flood of guesses gets 15 in a day and under 400 in a year', () => {
  const app = start(), begin = app.clock;
  let tested = 0, day = 0;
  while (app.clock < begin + 365 * DAY) {
    while (app.pair(token(2), '000000').error === 'wrong_pin') tested++;
    if (app.clock < begin + DAY) day = tested;
    app.clock = JSON.parse(app.store.PIN_GUESSES).until; // the very moment each wait ends
  }
  assert.equal(day, 15);
  assert.equal(tested, 379);
  assert.ok(app.mail.length <= 14, String(app.mail.length));
});

test('guesses sent at the same moment share one limit', () => {
  const app = start(), replies = [], lock = app.context.LockService.getScriptLock;
  let waiting = 0;
  // Each caller passes the first check, then finds 49 others ahead of it at the lock.
  app.context.LockService.getScriptLock = () => ({ ...lock(), tryLock: () => {
    if (++waiting < 50) replies.push(app.pair(token(2), '000000').error);
    return lock().tryLock();
  } });
  replies.push(app.pair(token(2), '000000').error);
  assert.equal(replies.length, 50);
  assert.equal(replies.filter(e => e === 'wrong_pin').length, 5);
  assert.equal(replies.filter(e => e === 'locked').length, 45);
});

test('a guess that cannot take the lock is not tested, and one that dies is still counted', () => {
  const app = start();
  app.lockFree = false;
  assert.equal(app.pair(token(1)).error, 'busy');
  assert.equal(app.store.PIN_GUESSES, undefined);
  app.lockFree = true;
  const real = app.context.Utilities.computeDigest;
  app.context.Utilities.computeDigest = (name, text) => { if (text === '000000') throw new Error('stopped'); return real(name, text); };
  assert.deepEqual(app.pair(token(1), '000000'), { ok: false, error: 'server_error' });
  assert.equal(JSON.parse(app.store.PIN_GUESSES).count, 1);
});

test('a wrong PIN of any shape is refused', () => {
  for (const pin of [null, '', 860413, [PIN], { a: 1 }, PIN + ' ', PIN + '0']) {
    assert.equal(start().pair(token(1), pin).error, 'wrong_pin');
  }
  assert.equal(start().send('pair', token(1)).error, 'wrong_pin');
});

test('changing the PIN or removing all devices signs every device out', () => {
  const app = start();
  app.pair(token(1));
  app.pair(token(2));
  app.store.APP_PIN = '5190';
  assert.equal(app.works(token(1)), false);
  assert.equal(app.pair(token(1)).error, 'wrong_pin');
  app.pair(token(1), '5190');
  assert.equal(app.works(token(1)), true);
  assert.equal(app.devices().length, 1);
  app.context.removeAllDevices();
  assert.equal(app.works(token(1)), false);
});

test('a device can remove only itself, and the oldest makes way for the 21st', () => {
  const app = start();
  for (let i = 1; i <= 21; i++) app.pair(token(i));
  assert.equal(app.devices().length, 20);
  assert.equal(app.works(token(1)), false);
  assert.ok(app.store.DEVICES.length < 9000);
  assert.equal(app.send('unpair', token(2)).ok, true);
  assert.equal(app.works(token(2)), false);
  assert.equal(app.works(token(3)), true);
});

test('the owner is emailed at the first wait, and can end it', () => {
  const app = start();
  for (let i = 0; i < 5; i++) app.pair(token(1), '000000');
  assert.equal(app.mail.length, 1);
  assert.ok(!JSON.stringify(app.mail).includes(PIN));
  assert.equal(app.pair(token(1)).error, 'locked');
  app.context.showDevices();
  app.context.unlockPairing();
  assert.equal(app.pair(token(1)).ok, true);
});

test('a failed email does not break the limit', () => {
  const app = start();
  app.mailFails = true;
  for (let i = 0; i < 4; i++) app.pair(token(1), '000000');
  assert.deepEqual(app.pair(token(1), '000000'), { ok: false, error: 'wrong_pin', minutes: 1 });
});

test('the old key works only until a PIN is set', () => {
  const app = start({ API_KEY: 'k' });
  assert.equal(app.send('ping', 'k').error, 'unauthorised');
  app.store.APP_PIN = '';
  assert.equal(app.send('ping', 'k').ok, true);
  assert.deepEqual(app.pair(token(1)), { ok: false, error: 'no_pin' });
});

test('an unusable PIN or device list lets nobody in', () => {
  assert.throws(() => start({ APP_PIN: '12' }), /4 to 12 digits/);
  const app = start();
  app.pair(token(1));
  app.store.APP_PIN = 'abcd';
  assert.deepEqual([app.pair(token(2), 'abcd').error, app.send('state', token(1)).error], ['server_error', 'server_error']);
  app.store.APP_PIN = PIN;
  app.store.DEVICES = '{broken';
  assert.deepEqual([app.pair(token(2)).error, app.send('state', token(1)).error], ['server_error', 'server_error']);
});
