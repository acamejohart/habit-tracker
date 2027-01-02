/**
 * The 6pm email: what is left, what is at risk, and a report on Sundays.
 *
 * A trigger runs checkAlerts every 10 minutes and the Sydney clock decides, because
 * Google's daily triggers keep 24-hour spacing and can drift when the clocks change.
 * A failed email is not recorded as sent, so the next run tries again until midnight.
 */

const ALERT_HOUR = 18;

/** Run by the trigger. */
function checkAlerts() {
  const result = withLock_(() => {
    const props = PropertiesService.getScriptProperties(), now = new Date();
    const today = sydneyDate_(now), hour = Number(Utilities.formatDate(now, TIMEZONE, 'H'));
    if (hour >= ALERT_HOUR && props.getProperty('LAST_ALERT_DAY') !== today) {
      const message = alertMessage_(readBook_(), today);
      if (message) sendEmail_(message.subject, message.body);
      props.setProperty('LAST_ALERT_DAY', today);
    }
    props.setProperty('LAST_CHECK', now.toISOString());
    return { ok: true };
  });
  if (!result.ok) console.log('Busy. The next run will check again.');
}

function installTrigger_() {
  if (ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'checkAlerts')) return;
  ScriptApp.newTrigger('checkAlerts').timeBased().everyMinutes(10).create();
}

/* ---- What to say. Pure from here down. ---- */

/** { subject, body }, or null when there is nothing to say. */
function alertMessage_(book, today) {
  const habits = book.habits.filter(h => !h.archivedFrom);
  const judge = (h, start) => judgePeriod_(h, book.targets, book.log, start, today);
  const weekday = dayNumber_(today) - dayNumber_(periodStart_('w', today)); // Monday is 0
  const daily = [], risk = [], behind = [];

  habits.forEach(h => {
    const now = judge(h, periodStart_(h.period, today));
    if (now.status !== 'unfinished') return;
    const needed = now.target - now.skips, daysAfter = dayNumber_(now.end) - dayNumber_(today);
    const line = '- ' + h.name + ': ' + progress_(h, now);
    if (h.period === 'd') return daily.push('- ' + h.name);
    // Dollars can be paid in one go, so an unfinished money habit counts as one session.
    const left = h.money ? 1 : needed - now.done;
    if (left >= daysAfter) risk.push(line + ', ' + daysLeft_(daysAfter));
    else if (weekday === 2 && (h.period === 'w' ? now.done < needed / 2 : daysAfter < 7)) behind.push(line);
  });

  const parts = [], count = daily.length + risk.length + behind.length;
  if (daily.length) parts.push('Still to do today\n' + daily.join('\n'));
  if (risk.length) parts.push('At risk\n' + risk.join('\n'));
  if (behind.length) parts.push('Falling behind\n' + behind.join('\n'));
  if (weekday === 6) parts.push(report_(habits, judge, today));
  if (!parts.length) return null;
  const subject = (weekday === 6 ? 'Habits: weekly report' : 'Habits') +
    (count ? (weekday === 6 ? ', ' : ': ') + count + (count === 1 ? ' thing needs you' : ' things need you') : '');
  return { subject: subject, body: parts.join('\n\n') };
}

function report_(habits, judge, today) {
  const monday = periodStart_('w', today);
  const week = (title, from, to) => {
    const lines = habits.map(h => reportLine_(h, judge, from, to)).filter(Boolean);
    return title + '\n' + (lines.length ? lines.join('\n') : '- Nothing was being judged yet');
  };
  return week('This week so far', monday, today) + '\n\n' + week('Last week, final', addDays_(monday, -7), addDays_(monday, -1));
}

function reportLine_(h, judge, from, to) {
  if (h.period === 'd') {
    const days = [];
    for (let day = from; day <= to; day = addDays_(day, 1)) days.push(judge(h, day));
    const judged = days.filter(d => d.status !== 'not_judged' && d.status !== 'paused');
    if (!judged.length) return days.some(d => d.status === 'paused') ? '- ' + h.name + ': paused' : '';
    const met = judged.filter(d => d.status === 'met').length, skipped = judged.filter(d => d.status === 'met_with_skips').length;
    return '- ' + h.name + ': ' + met + ' of ' + judged.length + (judged.length === 1 ? ' day' : ' days') + (skipped ? ', ' + skipped + ' skipped' : '');
  }
  const p = judge(h, periodStart_(h.period, to));
  if (p.status === 'not_judged') return '';
  const words = { met: 'met', met_with_skips: 'met with skips', missed: 'missed', paused: 'paused', unfinished: 'not finished yet' };
  return '- ' + h.name + ': ' + (p.status === 'paused' ? 'paused' : progress_(h, p) + ', ' + words[p.status]);
}

function progress_(h, p) {
  const show = value => (h.money ? '$' + (value % 1 ? value.toFixed(2) : value) : value);
  return show(p.done) + ' of ' + show(p.target) + (p.skips ? ', ' + p.skips + ' skipped' : '');
}

function daysLeft_(days) {
  return days === 0 ? 'last day' : days === 1 ? '1 day after today' : days + ' days after today';
}
