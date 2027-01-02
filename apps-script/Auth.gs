/**
 * Who may use the API. Code.gs calls allowed_, pair_ and unpair_.
 *
 * A device makes its own random token and sends it once with the PIN. If the PIN is
 * right, a hash of the token is kept and the token alone is enough from then on.
 * The device makes the token so that a retry after a lost reply cannot pair it twice.
 *
 * Run these from the editor: showDevices, removeAllDevices, unlockPairing.
 * Changing APP_PIN also signs out every device. Until APP_PIN is set, API_KEY works as before.
 */

const MAX_DEVICES = 20;       // the oldest makes way, so the list always fits in one property
const FREE_GUESSES = 5;       // the fifth wrong PIN in a row starts a wait
const MAX_WAIT_MINUTES = 1440; // each wait doubles, up to a day

function allowed_(request) {
  const key = request && request.key;
  if (typeof key !== 'string') return false;
  if (!pinIsSet_()) return key === requireProp_('API_KEY');
  return validToken_(key) && paired_(hash_(key));
}

/** Waits apply to all callers together: Apps Script cannot tell them apart. Paired devices are not affected. */
function pair_(request) {
  if (!pinIsSet_()) return fail_('no_pin');
  if (!validToken_(request.key)) return fail_('bad_request');
  const token = hash_(request.key);
  let wrong = 0;
  // Checked before taking the lock too, so a flood of guesses does not hold up the owner's taps.
  const early = () => (paired_(token) ? { ok: true } : waiting_());
  const result = early() || withLock_(() => {
    const again = early();
    if (again) return again;
    const pin = hash_(pin_()), count = guesses_().count + 1;
    const minutes = count < FREE_GUESSES ? 0 : Math.min(MAX_WAIT_MINUTES, Math.pow(2, count - FREE_GUESSES));
    // Counted before the PIN is compared, so a run that dies cannot give a free guess.
    setJson_('PIN_GUESSES', { count: count, until: Date.now() + minutes * 60000 });
    if (typeof request.pin !== 'string' || !same_(hash_(request.pin), pin)) {
      wrong = count;
      return fail_('wrong_pin', { minutes: minutes });
    }
    setJson_('DEVICES', { pin: pin, list: devices_().concat({ token: token, at: sydneyTime_(new Date()) }).slice(-MAX_DEVICES) });
    setJson_('PIN_GUESSES', { count: 0, until: 0 });
    return { ok: true };
  });
  if (wrong % 30 === FREE_GUESSES) warnOwner_(wrong); // at the first wait, then about monthly
  return result;
}

/** Only ever removes the device that asks. */
function unpair_(request) {
  return withLock_(() => {
    if (pinIsSet_()) setJson_('DEVICES', { pin: hash_(pin_()), list: devices_().filter(d => !same_(d.token, hash_(request.key))) });
    return { ok: true };
  });
}

/* ---- For the owner, from the editor ---- */

function showDevices() {
  const list = devices_(), wait = waiting_();
  console.log(list.length + ' paired.' + list.map(d => '\nPaired ' + d.at).join(''));
  console.log(wait ? 'New devices must wait ' + wait.minutes + ' minutes. Run unlockPairing to end the wait.' : 'New devices can pair now.');
}

function removeAllDevices() {
  const result = withLock_(() => { setJson_('DEVICES', { pin: '', list: [] }); return { ok: true }; });
  if (!result.ok) throw new Error('Busy. Nothing was removed. Run it again.');
  console.log('Every device now needs the PIN.');
}

function unlockPairing() {
  const result = withLock_(() => { setJson_('PIN_GUESSES', { count: 0, until: 0 }); return { ok: true }; });
  if (!result.ok) throw new Error('Busy. Nothing changed. Run it again.');
  console.log('New devices can pair now.');
}

function warnOwner_(count) {
  try {
    sendEmail_('Habits: wrong PINs', count + ' wrong PINs in a row, so new devices must now wait before trying again. ' +
      'Paired devices still work.\n\nIf this was not you, change APP_PIN to a longer one in Script Properties. ' +
      'To pair a device during a wait, run unlockPairing in the script editor.');
  } catch (err) {
    console.error('The wrong PIN email could not be sent.');
  }
}

/* ---- Storage ---- */

function pinIsSet_() {
  return Boolean(PropertiesService.getScriptProperties().getProperty('APP_PIN'));
}

function pin_() {
  const pin = requireProp_('APP_PIN').trim();
  if (!/^\d{4,12}$/.test(pin)) throw new Error('APP_PIN must be 4 to 12 digits.');
  return pin;
}

/** None if the PIN has changed since they paired. */
function devices_() {
  const saved = getJson_('DEVICES');
  return saved && saved.pin === hash_(pin_()) ? saved.list : [];
}

function paired_(token) {
  return devices_().some(d => same_(d.token, token));
}

function guesses_() {
  return getJson_('PIN_GUESSES') || { count: 0, until: 0 };
}

function waiting_() {
  const left = guesses_().until - Date.now();
  return left > 0 ? fail_('locked', { minutes: Math.ceil(left / 60000) }) : null;
}

function getJson_(name) {
  return JSON.parse(PropertiesService.getScriptProperties().getProperty(name) || 'null');
}

function setJson_(name, value) {
  PropertiesService.getScriptProperties().setProperty(name, JSON.stringify(value));
}

function validToken_(token) {
  return typeof token === 'string' && /^[0-9a-f]{64}$/.test(token);
}

function hash_(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)
    .map(byte => ((byte + 256) % 256).toString(16).padStart(2, '0')).join('');
}

/** Takes the same time wherever two hashes differ. */
function same_(a, b) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
