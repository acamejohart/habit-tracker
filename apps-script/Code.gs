/**
 * Habit tracker: connection test (build step 1).
 *
 * No secrets in this file: the repo is public. They live in Script Properties:
 *   TELEGRAM_TOKEN    you add it, from @BotFather
 *   ALERT_EMAIL       you add it, for backup alerts
 *   TELEGRAM_CHAT_ID  setup() fills it in
 *   API_KEY           setup() fills it in
 */

const TIMEZONE = 'Australia/Sydney';

/** Run once, after adding the two properties and sending your bot a message. */
function setup() {
  const props = PropertiesService.getScriptProperties();
  requireProp_('ALERT_EMAIL');
  if (!props.getProperty('API_KEY')) {
    props.setProperty('API_KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  }
  if (!props.getProperty('TELEGRAM_CHAT_ID')) {
    props.setProperty('TELEGRAM_CHAT_ID', findChatId_());
  }
  console.log('Setup complete. Now run testAlerts.');
}

/** Sends one push and one email. Fails loudly if either does. */
function testAlerts() {
  const time = sydneyTime_(new Date());
  const errors = [];
  try {
    sendPush_('Habit tracker: test push, ' + time);
    console.log('Push sent.');
  } catch (err) {
    errors.push('Push: ' + err.message);
  }
  try {
    sendEmail_('Habit tracker: test email', 'Sent at ' + time);
    console.log('Email sent.');
  } catch (err) {
    errors.push('Email: ' + err.message);
  }
  if (errors.length) throw new Error(errors.join(' | '));
}

/**
 * The page sends JSON as text/plain, because Apps Script cannot answer a CORS
 * preflight. Every error must be returned: an uncaught one reaches the browser
 * as a misleading CORS failure.
 */
function doPost(e) {
  try {
    return json_(handle_(JSON.parse(e.postData.contents)));
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'bad_request' });
  }
}

function handle_(request) {
  if (!request || request.key !== requireProp_('API_KEY')) {
    return { ok: false, error: 'unauthorised' };
  }
  if (request.action === 'ping') {
    return { ok: true, sydneyTime: sydneyTime_(new Date()) };
  }
  return { ok: false, error: 'unknown_action' };
}

function sendPush_(text) {
  telegram_('sendMessage', { chat_id: requireProp_('TELEGRAM_CHAT_ID'), text: text });
}

function sendEmail_(subject, body) {
  MailApp.sendEmail(requireProp_('ALERT_EMAIL'), subject, body);
}

/** Uses the one private chat that has messaged the bot. Refuses to guess between several. */
function findChatId_() {
  const ids = telegram_('getUpdates', {})
    .map(update => update.message && update.message.chat)
    .filter(chat => chat && chat.type === 'private')
    .map(chat => String(chat.id));
  const unique = Array.from(new Set(ids));
  if (unique.length === 0) throw new Error('Send your bot any message in Telegram, then run setup again.');
  if (unique.length > 1) throw new Error('More than one person has messaged this bot. Set TELEGRAM_CHAT_ID by hand.');
  return unique[0];
}

function telegram_(method, payload) {
  const token = requireProp_('TELEGRAM_TOKEN');
  let status, body;
  try {
    const response = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    });
    status = response.getResponseCode();
    body = JSON.parse(response.getContentText());
  } catch (err) {
    // Network errors can quote the URL, which contains the token.
    throw new Error('Telegram ' + method + ' failed: ' + String(err.message).split(token).join('[token]'));
  }
  if (!body.ok) throw new Error('Telegram ' + method + ' failed: ' + status + ' ' + body.description);
  return body.result;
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
