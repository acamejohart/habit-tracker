/**
 * Draws an alertModel_ as HTML and as plain text. Pure: nothing here sends, reads or keeps time.
 *
 * Email apps are not browsers. Layout is tables with every style inline, because Gmail drops
 * <style> in some accounts. The one <style> block only adds dark colours: Apple Mail uses
 * them, and Gmail ignores them and recolours the light version itself.
 */

const PAGE_URL = 'https://habit.penpoint.net.au';
const EMAIL_FONT = "ui-rounded,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
// The habit colours in index.html, by colour name.
const EMAIL_COLOURS = {
  maths: '#1746E0', quant: '#8A3FE0', gym: '#0B7A55', run: '#B04A00', save: '#0A74B8', cook: '#D01F7A', invest: '#3C6E0A',
  'spare-1': '#7A1F4B', 'spare-2': '#6B6560', 'spare-3': '#0B6570',
};
const INK = '#10222E', MUTED = '#475B68';
const DAY_WORDS = { met: 'done', met_with_skips: 'skipped', missed: 'missed', unfinished: 'still open' };

/* ---- Plain text ---- */

function emailText_(m) {
  const parts = [[m.date, m.title].concat(m.lead).join('\n')];
  m.sections.forEach(s => {
    const rows = (s.rows || []).map(r => '- ' + [r.name + (r.value ? ': ' + r.value : ''), r.days && !s.compact ? daysText_(r.days) : r.note].filter(Boolean).join('. '));
    parts.push((s.title ? [s.title] : []).concat(s.lines || [], rows).join('\n'));
  });
  parts.push('Open your habits: ' + PAGE_URL);
  return parts.join('\n\n');
}

/** "Missed Mon, Fri. Still open Sun". Days that went well are in the count already. */
function daysText_(days) {
  return ['missed', 'met_with_skips', 'unfinished'].map(state => {
    const names = days.filter(d => d.state === state).map(d => d.name.slice(0, 3)), word = DAY_WORDS[state];
    return names.length ? word[0].toUpperCase() + word.slice(1) + ' ' + names.join(', ') : '';
  }).filter(Boolean).join('. ');
}

/* ---- HTML ---- */

function emailHtml_(m) {
  const line = (text, style, cls) => '<p class="' + cls + '" style="margin:0;' + style + '">' + escapeHtml_(text) + '</p>';
  const body = [
    line(m.date, 'font-size:15px;line-height:20px;color:' + MUTED, 'mut'),
    '<h1 class="ink" style="margin:4px 0 0;font-size:30px;line-height:36px;font-weight:700;letter-spacing:-.02em;color:' + INK + '">' + escapeHtml_(m.title) + '</h1>',
  ].concat(
    m.lead.map(text => line(text, 'padding-top:8px;font-size:16px;line-height:23px;color:' + INK, 'ink')),
    m.sections.map(sectionHtml_),
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:32px"><tr><td class="btn" bgcolor="' + INK + '" style="border-radius:24px;background-color:' + INK + '">' +
      '<a class="btn" href="' + PAGE_URL + '" style="display:inline-block;padding:14px 26px;border-radius:24px;font-size:16px;line-height:20px;font-weight:700;color:#FFFFFF;text-decoration:none">Open your habits</a></td></tr></table>'
  ).join('\n');

  // The spaces after the preview stop mail apps filling the rest of the line with the email itself.
  return '<!DOCTYPE html>\n<html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">' +
    '<meta name="format-detection" content="telephone=no,date=no,address=no,email=no"><title>' + escapeHtml_(m.subject) + '</title>\n<style>' +
    '@media (prefers-color-scheme:dark){.bg{background-color:#0D151A!important}.card{background-color:#18232B!important}.ink{color:#EDF2F5!important}.mut{color:#A6B5BF!important}' +
    '.btn{background-color:#EDF2F5!important;color:#10222E!important}.skip{color:#EDF2F5!important;border-color:#A6B5BF!important}.miss{color:#A6B5BF!important;border-color:#71838F!important}}</style></head>\n' +
    '<body class="bg" style="margin:0;padding:0;background-color:#F1F4F6;-webkit-text-size-adjust:100%">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#F1F4F6">' + escapeHtml_(m.preview) + '&#8199;&#847;'.repeat(60) + '</div>\n' +
    '<table role="presentation" class="bg" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F1F4F6" style="background-color:#F1F4F6"><tr><td align="center" style="padding:16px 10px 32px">' +
    '<table role="presentation" class="card" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FCFDFD" style="max-width:520px;background-color:#FCFDFD;border-radius:28px"><tr>' +
    '<td align="left" style="padding:28px 24px 30px;font-family:' + EMAIL_FONT + '">\n' + body + '\n</td></tr></table></td></tr></table></body></html>';
}

function sectionHtml_(s) {
  const heading = s.title ? '<h2 class="ink" style="margin:32px 0 0;font-size:17px;line-height:22px;font-weight:700;color:' + INK + '">' + escapeHtml_(s.title) + '</h2>' : '<div style="height:12px;line-height:12px;font-size:1px">&nbsp;</div>';
  const lines = (s.lines || []).map(text => '<p class="' + (s.compact ? 'mut' : 'ink') + '" style="margin:6px 0 0;font-size:' + (s.compact ? 15 : 16) + 'px;line-height:23px;color:' + (s.compact ? MUTED : INK) + '">' + escapeHtml_(text) + '</p>');
  const rows = s.rows && s.rows.length ? ['<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' + s.rows.map(r => rowHtml_(r, s.compact)).join('\n') + '</table>'] : [];
  return [heading].concat(lines, rows).join('\n');
}

/** Letter, then name over its note or its week, with the count on the right. */
function rowHtml_(r, compact) {
  const size = compact ? 22 : 34, gap = compact ? 10 : 16, text = compact ? 15 : 17, top = compact ? 0 : r.note || r.days ? 0 : 6;
  const colour = EMAIL_COLOURS[r.colour] || MUTED;
  const mark = '<div style="width:' + size + 'px;height:' + size + 'px;line-height:' + size + 'px;border-radius:' + (compact ? 7 : 11) + 'px;background-color:' + colour +
    ';color:#FFFFFF;font-size:' + (compact ? 12 : 16) + 'px;font-weight:800;text-align:center">' + escapeHtml_(r.letter) + '</div>';
  // Last week is a record, so it stays on one quiet line.
  const value = compact && r.note ? r.value + ', ' + r.note.toLowerCase() : r.value, note = compact || r.days ? '' : r.note;
  const under = note ? '<div class="' + (r.open ? 'ink' : 'mut') + '" style="font-size:15px;line-height:20px;font-weight:' + (r.open ? 700 : 400) + ';color:' + (r.open ? INK : MUTED) + '">' + escapeHtml_(note) + '</div>'
    : !compact && r.days ? daysHtml_(r.days, colour) : '';
  const cell = 'padding-top:' + (gap + top) + 'px;font-size:' + text + 'px;line-height:22px;';
  return '<tr><td width="' + (size + 12) + '" valign="top" style="width:' + (size + 12) + 'px;padding-top:' + gap + 'px">' + mark + '</td>' +
    '<td class="ink" valign="top" style="' + cell + 'font-weight:' + (compact ? 400 : 700) + ';color:' + INK + ';word-break:break-word">' + escapeHtml_(r.name) + under + '</td>' +
    '<td class="mut" align="right" valign="top" style="' + cell + 'font-size:15px;padding-left:12px;white-space:nowrap;color:' + MUTED + '">' + escapeHtml_(value) + '</td></tr>';
}

/** The page's language: solid is done, an outline is skipped, dashed grey is missed. A bare letter is still open. */
function daysHtml_(days, colour) {
  const label = days.filter(d => DAY_WORDS[d.state]).map(d => d.name + ' ' + DAY_WORDS[d.state]).join(', ');
  const cells = days.map(d => {
    const style = {
      met: 'border:1px solid ' + colour + ';background-color:' + colour + ';color:#FFFFFF', met_with_skips: 'border:1px solid ' + colour + ';color:' + colour,
      missed: 'border:1px dashed #6E8290;color:' + MUTED, unfinished: 'border:1px solid transparent;color:' + INK,
    }[d.state];
    const cls = { met_with_skips: 'skip', missed: 'miss', unfinished: 'ink' }[d.state] || '';
    return '<td style="padding-right:4px"><div' + (cls ? ' class="' + cls + '"' : '') + ' style="width:18px;height:18px;line-height:18px;border-radius:6px;font-size:11px;font-weight:700;text-align:center;' +
      (style || 'border:1px solid transparent') + '">' + (style ? d.name[0] : '&nbsp;') + '</div></td>';
  });
  return '<table role="img" aria-label="' + escapeHtml_(label) + '" cellpadding="0" cellspacing="0" border="0" style="margin-top:5px"><tr>' + cells.join('') + '</tr></table>';
}

/** Anything outside plain ASCII becomes a number code, so no mail server can garble it. */
function escapeHtml_(text) {
  return String(text).replace(/[&<>"']|[^\x00-\x7f]/gu, c => '&#' + c.codePointAt(0) + ';');
}

/* ---- Test email ---- */

/** A Sunday report on made-up habits, so the design can be seen in a real inbox on any day. */
function sampleModel_(now) {
  const today = '2027-03-07', at = '2027-01-01T00:00:00.000Z', log = [];
  const habits = LAUNCH_HABITS.slice(0, 5).map(([id, name, period, money, , letter]) =>
    ({ id: id, name: name, period: period, money: money, colour: id, letter: letter, createdOn: '2027-01-01', archivedFrom: '' }));
  const targets = LAUNCH_HABITS.slice(0, 5).map(row => ({ habitId: row[0], target: row[6], effectiveFrom: '2026-12-28', setAt: at }));
  const add = (habitId, date, skip, cents) => log.push({ habitId: habitId, date: date, skip: skip || '', cents: cents || null, removedAt: '' });
  for (let day = '2027-01-04'; day < today; day = addDays_(day, 1)) {
    const n = weekday_(day);
    if (n !== 4) add('maths', day);
    add('quant', day, n === 1 ? 'Exams' : '');
    if (n === 0 || n === 3 || n === 5) add('gym', day, day === '2027-03-04' ? 'Sick' : '');
    if (n === 2 && day < '2027-03-01') add('run', day);
    if (n === 0) add('save', day, '', 5000);
  }
  add('quant', today);
  const time = sydneyTime_(now), hour = Number(time.slice(11, 13)), model = alertModel_({ habits: habits, targets: targets, log: log }, today);
  return Object.assign(model, { subject: 'Test: ' + model.subject,
    date: 'Test with made-up habits, sent ' + (hour % 12 || 12) + time.slice(13, 16) + (hour < 12 ? ' am' : ' pm') });
}
