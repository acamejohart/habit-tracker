// Renders example emails through the real script code, with Google simulated. Nothing is sent.
//   node tests/email-preview.mjs /tmp/email            HTML, text, and screenshots (headless Chrome, macOS path)
//   node tests/email-preview.mjs /tmp/email --no-shots  files only
// The email tests import `examples` from here too.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { load } from './fakes.mjs';

const plus = (date, days) => new Date(Date.parse(date + 'T00:00:00Z') + days * 864e5).toISOString().slice(0, 10);

/** A tracker set up on Saturday 2 January 2027, with helpers to fill it through the page's own API. */
export function tracker() {
  const app = load({ props: { API_KEY: 'k' } });
  let n = 0, last = '';
  app.context.setup();
  app.offset = day => (day >= '2027-04-04' && day < '2027-10-03' ? '+10:00' : '+11:00');
  app.at = (day, time = '09:00') => { app.clock = Date.parse(`${day}T${time}:00${app.offset(day)}`); return app; };
  app.send = (action, body) => {
    const r = app.post(JSON.stringify({ key: 'k', action, confirmed: true, id: 'entry-' + String(++n).padStart(5, '0'), ...body }));
    if (!r.ok) throw new Error(action + ' ' + JSON.stringify(body) + ': ' + r.error);
    return last = 'entry-' + String(n).padStart(5, '0');
  };
  app.log = (day, habitId, amount) => app.at(day).send('log', { habitId, amount });
  app.skip = (day, habitId, reason = 'Sick') => app.at(day).send('skip', { habitId, reason });
  app.add = (day, name, period, target, money = false) => app.at(day).send('addHabit', { name, period, target, money });
  /** Runs the 6pm check and returns { subject, text, html }, or null if nothing was sent. */
  app.email = (day, time = '18:00') => {
    const before = app.mail.length;
    app.at(day, time).context.checkAlerts();
    if (app.mail.length === before) return null;
    const [, subject, text, options] = app.mail.at(-1);
    return { subject, text, html: options.htmlBody };
  };
  /** Logs whole weeks. `week` maps a habit to one mark per day: x done, s skipped, . missed, or dollars. */
  app.weeks = (monday, count, week) => {
    for (let d = 0; d < count * 7; d++) for (const [habit, marks] of Object.entries(week)) {
      const mark = marks[d % 7], day = plus(monday, d);
      if (mark === 'x') app.log(day, habit); else if (mark === 's') app.skip(day, habit); else if (typeof mark === 'number') app.log(day, habit, mark);
    }
    return app;
  };
  return app;
}

const GOOD = { maths: 'xxxxxxx', quant: 'xxxxxxx', gym: 'x.x.x..', run: '.....x.', save: [50, 0, 0, 0, 0, 0, 0].map(v => v || '.') };
const LONG = ['Stretch hips and hamstrings for 10 mins', 'Read one chapter of a non-fiction book', 'Call someone in the family for a proper chat'.slice(0, 40)];

export const examples = {
  'busy-weekday': () => tracker().email('2027-01-05'),
  'nearly-done': () => { const t = tracker(); t.log('2027-01-05', 'maths'); return t.email('2027-01-05'); },
  wednesday: () => { const t = tracker(); t.log('2027-01-12', 'gym'); t.log('2027-01-13', 'maths'); return t.email('2027-01-13'); },
  'at-risk-friday': () => { const t = tracker(); t.log('2027-01-05', 'gym'); t.log('2027-01-06', 'save', 20.5); t.log('2027-01-08', 'quant'); return t.email('2027-01-08'); },
  'good-sunday': () => { const t = tracker().weeks('2027-01-04', 2, { ...GOOD, gym: 'x.x.s..' }); t.log('2027-01-10', 'cook'); t.log('2027-01-12', 'invest', 50); return t.email('2027-01-17'); },
  'poor-sunday': () => tracker().weeks('2027-01-04', 6, { maths: 'xxxx.x.', quant: 'x.sx...', gym: 'x....x.', save: [20, '.', '.', '.', '.', '.', '.'] }).email('2027-02-14'),
  'first-sunday': () => tracker().email('2027-01-03'),
  'ten-long-names': () => {
    const t = tracker();
    t.add('2027-01-02', LONG[0], 'd', 1); t.add('2027-01-02', LONG[1], 'd', 1); t.add('2027-01-02', LONG[2], 'w', 2);
    t.weeks('2027-01-04', 1, { maths: 'xx.xxxx', gym: 'x.x....' });
    return t.email('2027-01-10');
  },
  'paused-and-archived': () => {
    const t = tracker().weeks('2027-01-04', 1, GOOD);
    t.at('2027-01-06').send('setTarget', { habitId: 'quant', target: 0 }); t.send('setTarget', { habitId: 'run', target: 0 });
    t.weeks('2027-01-11', 1, { maths: 'xxxxxxx' }); t.at('2027-01-13').send('archiveHabit', { habitId: 'save' });
    return t.email('2027-01-17');
  },
  money: () => {
    const t = tracker(), car = t.add('2027-01-02', 'Car fund', 'w', 1250, true);
    t.log('2027-01-05', 'save', 20.5); t.log('2027-01-06', car, 1100.05); t.log('2027-01-07', 'invest', 50);
    ['maths', 'quant', 'run'].forEach(h => t.log('2027-01-09', h));
    return t.email('2027-01-09');
  },
  'test-email': () => { const t = tracker(); t.at('2027-01-05', '08:25').context.testEmail(); const [, subject, text, o] = t.mail.at(-1); return { subject, text, html: o.htmlBody }; },
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2], made = Object.entries(examples).map(([name, make]) => [name, make()]);
  if (!out) throw new Error('Say where to put the files: node tests/email-preview.mjs /tmp/email');
  mkdirSync(out, { recursive: true });
  for (const [name, mail] of made) {
    writeFileSync(`${out}/${name}.html`, mail.html);
    writeFileSync(`${out}/${name}.txt`, `Subject: ${mail.subject}\n\n${mail.text}\n`);
    console.log(`${name}: ${mail.subject} (${(mail.html.length / 1024).toFixed(1)} KB)`);
  }
  if (!process.argv.includes('--no-shots')) {
    process.argv[2] = made[0][0] + '.html'; process.argv[3] = out; // what drive.mjs reads
    const { cdp, ev, wait } = await import('./ui/drive.mjs');
    const { frameTree: { frame } } = await cdp('Page.getFrameTree');
    for (const [name, mail] of made) {
      await cdp('Page.setDocumentContent', { frameId: frame.id, html: mail.html });
      for (const width of [390, 700]) for (const scheme of ['light', 'dark']) {
        await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
        await cdp('Emulation.setDeviceMetricsOverride', { width, height: 100, deviceScaleFactor: 2, mobile: false });
        await wait(30);
        const [height, wide] = await ev('[document.documentElement.scrollHeight, document.documentElement.scrollWidth]');
        if (wide > width) console.log(`TOO WIDE: ${name} is ${wide} at ${width}`);
        await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false });
        writeFileSync(`${out}/${name}-${width}-${scheme}.png`, Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'));
      }
    }
    process.exit();
  }
}
