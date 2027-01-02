// Run with: node --test
// Setup, the key check and alerts, against the fakes in fakes.mjs. Nothing is sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './fakes.mjs';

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

test('setup makes a key and one trigger, and keeps both on a second run', () => {
  const app = load();
  app.context.setup();
  const key = app.store.API_KEY;
  assert.ok(key);
  app.context.setup();
  assert.equal(app.store.API_KEY, key);
  assert.deepEqual(app.triggers, ['checkAlerts']);
});

test('setup needs an email address first', () => {
  assert.throws(() => load({ props: { ALERT_EMAIL: '' } }).context.setup(), /ALERT_EMAIL/);
});

test('email goes through Google unless Resend is set up', () => {
  const app = load();
  app.context.testEmail();
  assert.equal(app.mail.length, 1);
  assert.equal(app.calls.length, 0);
  const [to, subject, text, options] = app.mail[0];
  assert.equal(to, 'me@example.com');
  assert.match(subject, /^Test: /);
  assert.match(text, /^Test with made-up habits, sent 11:00 am\n/);
  assert.match(options.htmlBody, /^<!DOCTYPE html>/);
});

const RESEND = { RESEND_API_KEY: 'fake-resend-key', RESEND_FROM: 'Habits <habits@example.com>' };

test('Resend is used when it is set up', () => {
  const app = load({ props: RESEND });
  app.context.testEmail();
  assert.equal(app.calls[0].headers.Authorization, 'Bearer fake-resend-key');
  assert.deepEqual(app.calls[0].body.to, ['me@example.com']);
  assert.match(app.calls[0].body.html, /^<!DOCTYPE html>/);
  assert.match(app.calls[0].body.text, /^Test with made-up habits/);
  assert.equal(app.mail.length, 0);
});

test('Google takes over when Resend refuses or fails, and the key is never logged', () => {
  for (const resend of [() => 429, () => { throw new Error('failed with fake-resend-key'); }]) {
    const app = load({ props: RESEND, resend });
    app.context.testEmail();
    assert.equal(app.mail.length, 1);
    assert.match(app.mail[0][3].htmlBody, /^<!DOCTYPE html>/);
    assert.ok(!app.errors.join(' ').includes('fake-resend-key'));
  }
});
