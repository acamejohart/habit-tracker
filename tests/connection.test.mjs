// Run with: node --test
// Loads Code.gs against fake Google services. Nothing is sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');
const TOKEN = 'fake-token';

function load({ props = {}, telegram = () => ({ ok: true, result: {} }) } = {}) {
  const store = { TELEGRAM_TOKEN: TOKEN, ALERT_EMAIL: 'me@example.com', ...props };
  const calls = [], mail = [];
  let uuid = 0;
  const context = vm.createContext({
    console: { log() {}, error() {} },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => store[k] ?? null,
      setProperty: (k, v) => { store[k] = v; },
    }) },
    UrlFetchApp: { fetch: (url, options) => {
      calls.push({ url, body: JSON.parse(options.payload) });
      const body = telegram(url);
      return { getResponseCode: () => (body.ok ? 200 : 429), getContentText: () => JSON.stringify(body) };
    } },
    MailApp: { sendEmail: (...args) => mail.push(args) },
    Utilities: {
      getUuid: () => `0000-${++uuid}`,
      formatDate: (d, timeZone) => d.toLocaleString('sv-SE', { timeZone }),
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: text => ({ text, setMimeType() { return this; } }),
    },
  });
  vm.runInContext(source, context);
  const post = contents => JSON.parse(context.doPost({ postData: { contents } }).text);
  return { context, store, calls, mail, post };
}

const chat = (id, type = 'private') => ({ message: { chat: { id, type } } });
const updates = (...list) => () => ({ ok: true, result: list });

test('ping with the right key returns the time', () => {
  const reply = load({ props: { API_KEY: 'k' } }).post('{"key":"k","action":"ping"}');
  assert.equal(reply.ok, true);
  assert.match(reply.sydneyTime, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
});

test('wrong, missing and unset keys are all refused', () => {
  const app = load({ props: { API_KEY: 'k' } });
  for (const body of ['{"key":"x","action":"ping"}', '{"action":"ping"}', 'null']) {
    assert.deepEqual(app.post(body), { ok: false, error: 'unauthorised' });
  }
  assert.equal(load().post('{"action":"ping"}').ok, false);
});

test('bad JSON and unknown actions return JSON errors', () => {
  const app = load({ props: { API_KEY: 'k' } });
  assert.equal(app.post('not json').error, 'bad_request');
  assert.equal(app.post('{"key":"k","action":"nope"}').error, 'unknown_action');
  assert.equal(JSON.parse(app.context.doPost(undefined).text).error, 'bad_request');
});

test('setup stores the chat and a key, and keeps both on a second run', () => {
  const app = load({ telegram: updates(chat(42), chat(42), chat(-9, 'group')) });
  app.context.setup();
  assert.equal(app.store.TELEGRAM_CHAT_ID, '42');
  const key = app.store.API_KEY;
  assert.ok(key);
  app.context.setup();
  assert.equal(app.store.API_KEY, key);
  assert.equal(app.calls.length, 1);
});

test('setup refuses to guess the chat', () => {
  assert.throws(() => load({ telegram: updates() }).context.setup(), /Send your bot/);
  assert.throws(() => load({ telegram: updates(chat(1), chat(2)) }).context.setup(), /More than one/);
});

test('a failed push is reported and the email still goes', () => {
  const app = load({ props: { TELEGRAM_CHAT_ID: '42' }, telegram: () => ({ ok: false, description: 'Too Many Requests' }) });
  assert.throws(() => app.context.testAlerts(), /429 Too Many Requests/);
  assert.equal(app.mail.length, 1);
});

test('network errors never reveal the bot token', () => {
  const app = load({ props: { TELEGRAM_CHAT_ID: '42' }, telegram: url => { throw new Error('Address unavailable: ' + url); } });
  assert.throws(() => app.context.testAlerts(), err => /Address unavailable/.test(err.message) && !err.message.includes(TOKEN));
});
