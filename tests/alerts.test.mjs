// The 6pm email, on simulated Sydney dates. Nothing is sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './fakes.mjs';

let n = 0;
/** Set up on Saturday 2 January, so 4 January is the first full week and fortnight. */
function start() {
  const app = load({ props: { API_KEY: 'k' } });
  app.context.setup();
  // Sydney local time, given its offset (+11 in summer, +10 in winter).
  app.at = (day, time, offset = '+11:00') => { app.clock = Date.parse(`${day}T${time}:00${offset}`); return app; };
  app.send = (action, body) => { const r = app.post(JSON.stringify({ key: 'k', action, confirmed: true, id: 'entry-' + String(++n).padStart(4, '0'), ...body })); assert.equal(r.ok, true, JSON.stringify(r)); return r; };
  app.log = (habitId, amount) => app.send('log', { habitId, amount });
  app.skip = habitId => app.send('skip', { habitId, reason: 'Sick' });
  app.check = () => { const before = app.mail.length; app.context.checkAlerts(); return app.mail.length > before ? app.mail.at(-1)[1] + '\n' + app.mail.at(-1)[2] : null; };
  return app;
}

test('nothing before 6pm, then one email, then quiet', () => {
  const app = start();
  assert.equal(app.at('2027-01-05', '17:59').check(), null);
  const mail = app.at('2027-01-05', '18:04').check();
  assert.match(mail, /^2 left Tuesday: Maths 10m and Quant teaser\nTuesday 5 January\n2 left today\n\n- Maths 10m\n- Quant teaser\n\nOpen your habits/);
  assert.equal(app.at('2027-01-05', '18:14').check(), null);
  assert.ok(app.at('2027-01-06', '18:00').check());
});

test('no email when everything due is done, and a skip counts as handled', () => {
  const app = start().at('2027-01-05', '09:00');
  app.log('maths'); app.skip('quant');
  assert.equal(app.at('2027-01-05', '18:00').check(), null);
  assert.equal(app.store.LAST_ALERT_DAY, '2027-01-05');
});

test('Wednesday lists weekly habits under half done', () => {
  const app = start().at('2027-01-04', '09:00');
  app.log('gym'); app.log('save', 25);
  const mail = app.at('2027-01-06', '18:00').check();
  assert.match(mail, /Falling behind\n- Gym: 1 of 3\. 2 to go by Sunday\n- Run: 0 of 1\. 1 to go by Sunday\n\nOpen/);
  assert.doesNotMatch(mail, /Save|Cook|Invest/);
});

test('the second Wednesday lists fortnightly habits', () => {
  const app = start().at('2027-01-13', '09:00');
  app.log('run'); app.log('gym'); app.log('gym'); app.log('save', 50); app.log('cook');
  const mail = app.at('2027-01-13', '18:00').check();
  assert.match(mail, /Falling behind\n- Invest: \$0 of \$50\. \$50 to go by Sunday\n\nOpen/);
});

test('at risk starts when sessions left reach the days after today', () => {
  const app = start().at('2027-01-04', '09:00');
  app.log('gym'); app.log('run'); app.log('save', 50);
  assert.doesNotMatch(app.at('2027-01-07', '18:00').check(), /at risk/i);
  assert.match(app.at('2027-01-08', '18:00').check(), /At risk\n- Gym: 1 of 3\. 2 to go by Sunday\n\nOpen/);
});

test('a finished habit is never at risk, and dollars count as one session', () => {
  const app = start().at('2027-01-04', '09:00');
  app.log('gym'); app.log('gym'); app.log('gym'); app.log('run'); app.log('save', 20.5);
  assert.doesNotMatch(app.at('2027-01-08', '18:00').check(), /at risk/i);
  const sunday = app.at('2027-01-10', '18:00').check();
  assert.match(sunday, /Still to do today: .*\n\nThis week so far[^]*- Save: \$20\.50 of \$50\. \$29\.50 to go today\n/);
});

test('Sunday reports this week so far and last week, with skips kept apart', () => {
  const app = start().at('2027-01-04', '09:00');
  app.log('maths'); app.log('gym'); app.log('gym'); app.skip('gym'); app.log('save', 50);
  app.at('2027-01-05', '09:00'); app.skip('maths');
  const mail = app.at('2027-01-17', '18:00').check();
  assert.match(mail, /^Your week to 17 January: 0 of 5 met\nSunday 17 January\n0 of 5 met this week\n7 still to do today\./);
  assert.match(mail, /This week so far\n- Maths 10m: 0 of 7 days/);
  const last = mail.split('Last week, final\n')[1].split('\n\n')[0];
  assert.match(last, /- Maths 10m: 1 of 7 days\. 1 skipped/);
  assert.match(last, /^1 of 5 met, 1 more with skips\.\n[^]*- Gym: 2 of 3\. Met with 1 skip/);
  assert.match(last, /- Run: 0 of 1\. Missed/);
  assert.match(last, /- Save: \$50 of \$50\. Met/);
});

test('the Sunday report goes out even when everything is done', () => {
  const app = start().at('2027-01-10', '09:00');
  ['maths', 'quant', 'run', 'cook', 'gym', 'gym', 'gym'].forEach(h => app.log(h));
  app.log('save', 50); app.log('invest', 50);
  const mail = app.at('2027-01-10', '18:00').check();
  assert.match(mail, /^Your week to 10 January: 3 of 5 met\n[^]*\n\nThis week so far\n/);
  assert.match(mail, /Last week, final\n- Maths 10m: 0 of 1 day\. Missed\n- Quant teaser: 0 of 1 day\. Missed\n\nOpen/);
});

test('habits are not chased before their first full period', () => {
  const app = start();
  assert.equal(app.at('2027-01-02', '18:00').check(), null);
  assert.match(app.at('2027-01-03', '18:00').check(), /^Your first full week starts tomorrow\n[^]*Still to do today: Maths 10m and Quant teaser\./);
});

test('a failed email is tried again', () => {
  const app = start().at('2027-01-05', '18:00');
  app.mailFails = true;
  assert.throws(() => app.context.checkAlerts(), /Mail is down/);
  assert.equal(app.locked, false);
  app.mailFails = false;
  assert.ok(app.at('2027-01-05', '18:10').check());
});

test('6pm holds on both sides of each clock change', () => {
  const app = start();
  for (const [day, offset] of [['2027-04-03', '+11:00'], ['2027-04-04', '+10:00'], ['2027-10-02', '+10:00'], ['2027-10-03', '+11:00']]) {
    assert.equal(app.at(day, '17:55', offset).check(), null, day);
    assert.ok(app.at(day, '18:05', offset).check(), day);
  }
});

test('the page can see when reminders last ran', () => {
  const app = start().at('2027-01-05', '12:00');
  app.check();
  assert.equal(app.send('state', {}).state.lastCheck, '2027-01-05T01:00:00.000Z');
});
