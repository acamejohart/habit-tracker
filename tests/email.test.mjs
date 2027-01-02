// The design and wording of the 6pm emails, through the real script code. Nothing is sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { examples, tracker } from './email-preview.mjs';
import { load } from './fakes.mjs';

const made = Object.fromEntries(Object.entries(examples).map(([name, make]) => [name, make()]));
const decode = text => text.replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(code)).replace(/&nbsp;/g, ' ');
/** What a reader sees: no head, no hidden preview, tags as breaks. */
const visible = html => decode(html.replace(/<head>[^]*<\/head>/, '').replace(/<div style="display:none[^]*?<\/div>/, '').replace(/<[^>]+>/g, '\n')).split('\n').map(s => s.trim()).filter(Boolean);

test('every example is well under the size at which Gmail cuts an email short', () => {
  for (const [name, mail] of Object.entries(made)) assert.ok(Buffer.byteLength(mail.html) < 60000, name);
});

test('the largest email possible is still under 102 KB', () => {
  const t = tracker(), wide = '&'.repeat(38), codes = 'ABC';
  ['maths', 'quant', 'gym', 'run', 'save', 'cook', 'invest'].forEach((habitId, i) => t.at('2027-01-02').send('renameHabit', { habitId, name: wide + i }));
  for (const c of codes) t.add('2027-01-02', wide + c, 'd', 1);
  const mail = t.email('2027-01-17');
  assert.ok(Buffer.byteLength(mail.html) < 102 * 1024, String(Buffer.byteLength(mail.html)));
});

test('only email-safe HTML: no scripts, images, outside fonts, trackers or links elsewhere', () => {
  for (const [name, { html }] of Object.entries(made)) {
    assert.doesNotMatch(html, /<(script|img|link|iframe|form|svg|video)|url\(|@import|@font-face|\son\w+=|flex|grid|position:/i, name);
    assert.deepEqual([...new Set(html.match(/https?:\/\/[^"'\s<]+/g))], ['https://habit.penpoint.net.au'], name);
    assert.match(html, /^[\x00-\x7f]*$/, name);
    const stack = [];
    for (const [, close, tag] of html.replace(/<!DOCTYPE html>/, '').matchAll(/<(\/?)([a-z0-9]+)[^>]*>/g)) {
      if (tag === 'meta') continue;
      if (close) assert.equal(stack.pop(), tag, name); else stack.push(tag);
    }
    assert.deepEqual(stack, [], name);
  }
});

test('text and HTML say the same things', () => {
  for (const [name, { text, html }] of Object.entries(made)) {
    const seen = visible(html), shown = seen.join('\n').toLowerCase();
    const words = text.replace(/: https:.*$/, '').split('\n').filter(Boolean);
    for (const line of words) {
      if (!line.startsWith('- ')) { assert.ok(seen.includes(line), `${name}: ${line}`); continue; }
      const [, habit, value = ''] = line.slice(2).match(/^(.*?)(?:: (\$?\d[\d,.]* of \$?\d[\d,]*(?:\.\d\d)?.*))?$/);
      assert.ok(seen.includes(habit), `${name}: ${habit}`);
      for (const part of value.split('. ')) {
        if (/^(Missed|Skipped|Still open) [A-Z]/.test(part)) continue; // drawn as day marks, checked below
        assert.ok(shown.includes(part.toLowerCase()), `${name}: ${part}`);
      }
    }
    assert.equal(text.split('\n').filter(l => l.startsWith('- ')).length, (html.match(/font-weight:800/g) || []).length, name + ': same number of rows');
  }
});

test('day marks match the words in the text', () => {
  const { text, html } = made['poor-sunday'];
  assert.match(text, /Quant teaser: 2 of 7 days\. Missed Tue, Fri, Sat\. Skipped Wed\. Still open Sun/);
  assert.ok(decode(html).includes('aria-label="Monday done, Tuesday missed, Wednesday skipped, Thursday done, Friday missed, Saturday missed, Sunday still open"'));
});

test('names are escaped everywhere, and cannot break the subject', () => {
  const t = tracker(), nasty = `<img src=x onerror="a()">&'\u{1F3CB}`;
  t.at('2027-01-02').send('renameHabit', { habitId: 'maths', name: nasty });
  for (const day of ['2027-01-05', '2027-01-10']) {
    const mail = t.email(day);
    assert.ok(mail.text.includes(nasty));
    assert.doesNotMatch(mail.html, /<img|onerror="/);
    assert.ok(visible(mail.html).includes(nasty));
  }
  // Edited by hand in the Sheet: a line break, an unknown colour and a letter that is markup.
  const row = t.tabs.get('Habits').cells[1];
  row[1] = 'Two\r\nBcc: x'; row[5] = '"><b>'; row[6] = '<';
  const mail = t.email('2027-01-12');
  assert.match(mail.subject, /^2 left Tuesday: Two Bcc: x and/);
  assert.doesNotMatch(mail.html, /<b>/);
});

test('the subject and preview say something, and days do not repeat', () => {
  assert.equal(made['at-risk-friday'].subject, '1 left Friday: Maths 10m');
  assert.ok(made['at-risk-friday'].html.includes('At risk: Gym.'));
  assert.ok(made['busy-weekday'].html.includes('Nothing else needs you today.'));
  assert.equal(made['good-sunday'].subject, 'Your week to 17 January: 4 of 5 met');
});

test('met and met with skips are counted apart', () => {
  assert.match(made['good-sunday'].text, /4 of 5 met this week\n1 more met with skips\./);
});

test('a fortnight in progress is never called final', () => {
  const t = tracker(); t.log('2027-01-05', 'cook');
  const final = text => text.split('Last week, final')[1];
  assert.doesNotMatch(final(t.email('2027-01-17').text), /Cook|Invest/);
  const next = t.email('2027-01-24').text;
  assert.match(next, /Last fortnight, final\n- Cook: 1 of 1\. Met\n- Invest: \$0 of \$50\. Missed/);
  assert.match(next, /Fortnight to 31 January\n- Cook: 0 of 1\. 1 to go by 31 January/);
});

test('paused and archived habits are not chased, and keep the weeks they finished', () => {
  const { text } = made['paused-and-archived'], [now, last] = text.split('Last week, final');
  assert.doesNotMatch(now, /Quant|Run|Save/);
  assert.match(last, /Save: \$50 of \$50\. Met[^]*Paused\nQuant teaser and Run/);
});

test('all paused still sends on Sunday, and nothing at all sends nothing', () => {
  const ids = ['maths', 'quant', 'gym', 'run', 'save', 'cook', 'invest'], t = tracker();
  ids.forEach(habitId => t.at('2027-01-02').send('setTarget', { habitId, target: 0 }));
  assert.equal(t.email('2027-01-20'), null);
  assert.equal(t.email('2027-01-31').subject, 'Everything is paused');
  ids.forEach(habitId => t.at('2027-02-01').send('archiveHabit', { habitId }));
  assert.equal(t.email('2027-02-28'), null);
});

test('a weekday is only mentioned when the history is clear', () => {
  const report = (weeks, marks) => tracker().weeks('2027-01-04', weeks, { maths: marks }).email(['2027-01-24', '2027-01-31', '2027-02-14'][[3, 4, 6].indexOf(weeks)]).text;
  assert.match(report(4, 'xxxx.xx'), /Maths 10m was missed on all of the last 4 Fridays\./);
  assert.doesNotMatch(report(3, 'xxxx.xx'), /Maths 10m was missed/);   // too little history
  assert.doesNotMatch(report(6, '.x..x..'), /Maths 10m was missed/);   // bad on most days
  assert.doesNotMatch(report(6, 'xxxxsxx'), /Maths 10m was missed/);   // skips are not misses
  assert.doesNotMatch(report(6, 'xxxxxxx'), /Maths 10m was missed/);
});

test('a missed run needs three weeks, and ends when the target is met or lowered', () => {
  const week = { gym: 'x....x.', run: 'x......', save: [50, '.', '.', '.', '.', '.', '.'] };
  const t = tracker().weeks('2027-01-04', 3, week);
  assert.doesNotMatch(t.email('2027-01-24').text, /Gym missed/);
  t.weeks('2027-01-25', 1, week);
  assert.match(t.email('2027-01-31').text, /Gym missed its target in the last 3 finished weeks\. The best was 2 of 3\./);
  t.at('2027-01-31').send('setTarget', { habitId: 'gym', target: 2 });
  assert.doesNotMatch(t.email('2027-02-07').text, /Gym missed/);
  const met = tracker().weeks('2027-01-04', 3, week).weeks('2027-01-25', 1, { ...week, gym: 'x.x.x..' });
  assert.doesNotMatch(met.email('2027-01-31').text, /Gym missed/);
});

test('never more than two observations', () => {
  const t = tracker().weeks('2027-01-04', 6, { maths: 'xxxx.xx', quant: 'x.xxxxx', gym: 'x......' });
  const look = t.email('2027-02-14').text.split('Worth a look\n')[1].split('\n\n')[0].split('\n');
  assert.equal(look.length, 2);
});

test('the Sundays the clocks change count seven days', () => {
  for (const [monday, sunday] of [['2027-03-29', '2027-04-04'], ['2027-09-27', '2027-10-03']]) {
    const t = tracker().weeks(monday, 1, { maths: 'xxxxxxx' });
    assert.equal(t.email(sunday, '17:59'), null);
    const mail = t.email(sunday);
    assert.match(mail.text, /This week so far\n- Maths 10m: 7 of 7 days\n/);
    assert.equal(t.email(sunday, '18:10'), null);
  }
});

test('a failed report is retried whole, through either sender', () => {
  const t = tracker();
  t.mailFails = true;
  assert.throws(() => t.email('2027-01-10'), /Mail is down/);
  assert.equal(t.store.LAST_ALERT_DAY, undefined);
  t.mailFails = false;
  assert.match(t.email('2027-01-10', '18:10').html, /<h1/);
  assert.equal(t.email('2027-01-10', '18:20'), null);

  const app = load({ props: { RESEND_API_KEY: 'fake-resend-key', RESEND_FROM: 'Habits <habits@example.com>' }, resend: () => 500, mailFails: true, now: '2027-01-10T07:00:00Z' });
  app.context.setup();
  assert.throws(() => app.context.checkAlerts(), /Mail is down/);
  app.mailFails = false;
  app.context.checkAlerts();
  assert.equal(app.mail.length, 1);
  assert.equal(app.calls.at(-1).body.html, app.mail[0][3].htmlBody);
  assert.ok(!JSON.stringify([app.mail, app.errors]).includes('fake-resend-key'));
});
