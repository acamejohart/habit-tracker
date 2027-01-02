/**
 * Habit tracker: setup, web entry point and alerts.
 * Periods.gs holds the rules, Sheet.gs the storage, Api.gs the page's actions and Auth.gs the PIN.
 * All .gs files share one global scope.
 *
 * No secrets in this file: the repo is public. They live in Script Properties:
 *   ALERT_EMAIL     you add it: where reminders go
 *   APP_PIN         you add it: 4 to 12 digits, asked for once per device
 *   API_KEY         the old way in, used only while APP_PIN is not set
 *   RESEND_API_KEY  optional, with RESEND_FROM: send through Resend instead of Google
 * The script keeps its own notes there too: SHEET_READY, LAST_ALERT_DAY, LAST_CHECK, DEVICES and PIN_GUESSES.
 */

const TIMEZONE = 'Australia/Sydney';

/** Run once, after adding ALERT_EMAIL and APP_PIN. Safe to run again: it only adds what is missing. */
function setup() {
  const props = PropertiesService.getScriptProperties();
  requireProp_('ALERT_EMAIL');
  setupSheet_();
  if (pinIsSet_()) {
    if (pin_().length < 6) console.log('APP_PIN is short. Six or more digits that are not a date are much harder to guess.');
  } else if (!props.getProperty('API_KEY')) {
    props.setProperty('API_KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  }
  installTrigger_();
  console.log('Setup complete. Now run testEmail.');
}

/** Sends one email now: a Sunday report on made-up habits. */
function testEmail() {
  const model = sampleModel_(new Date());
  const sender = sendEmail_(model.subject, emailText_(model), emailHtml_(model));
  console.log('Email sent with ' + sender + '.');
}

/**
 * The page sends JSON as text/plain, because Apps Script cannot answer a CORS
 * preflight. Every error must be returned: an uncaught one reaches the browser
 * as a misleading CORS failure.
 */
function doPost(e) {
  const receivedAt = new Date();
  let request;
  try {
    request = JSON.parse(e.postData.contents);
  } catch (err) {
    // The parser's message can quote the body, which holds the PIN or token.
    console.error('The request was not valid JSON.');
    return json_({ ok: false, error: 'bad_request' });
  }
  try {
    return json_(handle_(request, receivedAt));
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'server_error' });
  }
}

function handle_(request, receivedAt) {
  // Everything except pairing needs a paired device.
  if (request && request.action === 'pair') return pair_(request);
  if (!allowed_(request)) return { ok: false, error: 'unauthorised' };
  if (request.action === 'unpair') return unpair_(request);
  if (request.action === 'ping') {
    return { ok: true, sydneyTime: sydneyTime_(new Date()) };
  }
  return api_(request, receivedAt);
}

/**
 * Uses Resend if it is set up, and Google's own mail if it is not or if it fails.
 * `body` is the plain text, always sent beside the HTML.
 */
function sendEmail_(subject, body, html) {
  const props = PropertiesService.getScriptProperties(), to = requireProp_('ALERT_EMAIL');
  const key = props.getProperty('RESEND_API_KEY'), from = props.getProperty('RESEND_FROM');
  if (key && from) {
    try {
      const response = UrlFetchApp.fetch('https://api.resend.com/emails', {
        method: 'post',
        contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + key },
        payload: JSON.stringify({ from: from, to: [to], subject: subject, text: body, html: html }),
        muteHttpExceptions: true,
      });
      const status = response.getResponseCode();
      if (status >= 200 && status < 300) return 'Resend';
      console.error('Resend refused the email (' + status + '). Using Google instead.');
    } catch (err) {
      console.error('Resend could not be reached. Using Google instead.');
    }
  }
  MailApp.sendEmail(to, subject, body, { htmlBody: html, name: 'Habits' });
  return 'Google';
}

function requireProp_(name) {
  const value = PropertiesService.getScriptProperties().getProperty(name);
  if (!value) throw new Error('Missing Script Property: ' + name);
  return value;
}

function sydneyTime_(date) {
  return Utilities.formatDate(date, TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
}

function json_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
