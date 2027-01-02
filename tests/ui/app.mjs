// The real page end to end: node tests/ui/app.mjs index.html /tmp/shots
import {DAY,URL_,PIN,KEY,repin,app,rows,logs,seen,g,T,toast,foot,until,fresh,fill,ok,ev,wait,click,key,type,shot,size,load,end} from './rig.mjs';

await size(1440,900);await load();
ok('asks to connect first',await ev(`document.querySelector('#link').open`));await shot('link');
await key('Escape');ok('cannot be dismissed unconnected',await ev(`document.querySelector('#link').open`));
await fill('#url','https://example.com/exec');await fill('#code',PIN);await click('#key2 .go');ok('refuses other addresses',(await T('#lerr')).includes('should start with')&&!seen.length);
await fill('#url',URL_);await fill('#code','000000');await click('#key2 .go');ok('says the PIN is wrong',await until(async()=>(await T('#lerr'))=='That PIN is not right.'));
g.mode='html';await click('#key2 .go');ok('explains a sign-in page',await until(async()=>(await T('#lerr')).includes('access set to Anyone')));g.mode='ok';
// A link carries the address, so only the PIN is left to enter
await ev(`location.href=location.pathname+'#'+${JSON.stringify(URL_)}`);await wait(600);ok('the link leaves the address bar',await ev(`location.hash==''&&document.activeElement.id=='code'&&!document.querySelector('#link details').open`));await shot('pin');
ok('nothing to find before the PIN',await ev(`!document.querySelector('.tile')&&Object.keys(localStorage).join()=='habit-addr'&&!sessionStorage.length`));
g.mode='lost';await fill('#code',PIN);await click('#key2 .go');await until(async()=>(await T('#lerr')).includes('No answer'));const paired=()=>JSON.parse(app.store.DEVICES).list.length;ok('a lost reply still paired it',paired()==2,paired());
await fill('#code',PIN);await click('#key2 .go');ok('connects',await until(()=>ev(`!document.querySelector('#link').open&&document.querySelectorAll('.tile').length==7`)));
ok('and the retry did not pair it twice',paired()==2,paired());
ok('plain POST, token only in the body, PIN only when pairing',seen.every(r=>r.method=='POST'&&/^text\/plain/.test(r.type)&&!r.url.includes(r.body.key)&&/^[0-9a-f]{64}$/.test(r.body.key)&&!!r.body.pin==(r.body.action=='pair')));
ok('the PIN is not kept',await ev(`!JSON.stringify(localStorage).includes('${PIN}')&&!document.documentElement.outerHTML.includes('${PIN}')&&!document.querySelector('#code')?.value`));
await ev(`location.hash='https://script.google.com/macros/s/AKsomeone_else/exec'`);await wait(300);ok('a link cannot move a connected device',await ev(`location.hash==''&&JSON.parse(localStorage['habit-link']).url`)==URL_&&await ev(`!localStorage['habit-addr']`));
ok('shows the reminder check',/Reminders checked \d/.test(await foot()),await foot());

// Logging
let before=logs('run').length;await click('[data-tap=run]',30);ok('tap shows at once',(await ev(`document.querySelector('[data-tap=run]').closest('.tile').classList.contains('met')`)));
ok('then says logged',await until(async()=>/^Run logged at .*[ap]m$/.test(await toast())),await toast());ok('one row',logs('run').length==before+1);
await fresh();ok('still there after a reload',await until(async()=>/^Run .*(am|pm)$/.test(await T('[data-tap=run] .tx'))),await T('[data-tap=run] .tx'));
before=logs('run').length;await click('[data-tap=run]');ok('a second tap asks',(await toast()).includes('already logged'));await click('#tbtn');ok('add another saves',await until(()=>logs('run').length==before+1));await until(async()=>(await toast()).startsWith('Run logged'));
await click('#tbtn');ok('undo removes it',await until(()=>logs('run').length==before));
await click('[data-tap=save]');await type('20.5');await key('Enter');ok('money is saved',await until(()=>logs('save').at(-1)?.[4]=='20.50'));ok('money shows',await until(async()=>(await T('[data-tap=save] .tx')).includes('$20.50 of $50')));
await wait(200);await click('[data-more=cook]');await click('[data-lid]',350);await click('[data-skip=Exams]');ok('skip is saved',await until(()=>logs('cook').at(-1)?.[5]=='Exams'));

// Trouble
before=logs('quant').length;g.mode='lost';await click('[data-tap=quant]');ok('says it is not saved yet',await until(async()=>/not saved yet/.test(await foot())),await foot());await shot('trouble');
ok('a lost reply is retried without a second row',await until(async()=>/^Quant teaser logged/.test(await toast()),9000)&&logs('quant').length==before+1,await toast());
ok('the warning clears',!/not saved/.test(await foot()),await foot());
before=logs('maths').length;g.mode='down';await click('[data-tap=maths]');await wait(300);await fresh();await wait(300);
ok('an unsaved tap survives a reload',await ev(`document.querySelector('[data-tap=maths]').closest('.tile').classList.contains('met')`)&&logs('maths').length==before);
g.mode='broken';await ev(`dispatchEvent(new Event('online'))`);await wait(300);ok('a Sheet error keeps the tap',await ev(`Object.keys(localStorage).filter(k=>k.startsWith('habit-q:')).length`)==1);
g.mode='ok';await ev(`dispatchEvent(new Event('online'))`);ok('and saves it once',await until(()=>logs('maths').length==before+1));await wait(200);ok('queue is empty',await ev(`Object.keys(localStorage).filter(k=>k.startsWith('habit-q:')).length`)==0);

// Targets and habits
const tr=()=>rows('Targets').filter(r=>r[0]=='gym');before=tr().length;await click('#manage',400);for(let k=0;k<3;k++)await click('[data-adj=gym][data-d="1"]',60);
ok('shows the next target',(await T('#sheet')).includes('Now 2, next week 5'),await T('#sheet'));ok('three taps save one change',await until(()=>tr().length>before)&&(await wait(300),tr().length==before+1)&&tr().at(-1)[1]=='5');
await fill('#nm','<b>Read</b>');await key('Enter');ok('adds a habit, name kept as text',await until(async()=>(await T('#sheet')).includes('<b>Read</b>'))&&await ev(`!document.querySelector('.tx b b')`));await shot('targets');
const nid=rows('Habits').at(-1)[0];await fill('#nm','gym');await key('Enter');ok('refuses a name in use',(await T('#serr')).includes('already have'));
await click(`[data-edit="${nid}"]`);await fill('#rn','Read');await shot('edit');await key('Enter');ok('renames',await until(()=>rows('Habits').at(-1)[1]=='Read'));await wait(300);
await click(`[data-edit="${nid}"]`);await click('[data-arch]');ok('a short press does not remove',!rows('Habits').at(-1)[8]&&await ev(`!!document.querySelector('[data-bury]')`));await click('[data-bury]');ok('confirming removes',await until(()=>!!rows('Habits').at(-1)[8]));
ok('its block goes',await until(()=>ev(`document.querySelectorAll('.tile').length==7`)));await click('#sheet [data-close]',400);

// History uses the target of the time
await click('#exp',500);await click('#prev',300);await until(()=>ev(`!document.querySelector('#six .sum[aria-label*=Loading]')`));const sums=[];
for(let m=0;m<2;m++){for(const w of await ev(`[...document.querySelectorAll('#six .sum')].map(b=>b.dataset.week)`)){await click(`#six [data-week="${w}"]`,60);sums.push(await ev(`[...document.querySelectorAll('#pane .wr')].find(r=>r.textContent.includes('Gym'))?.lastChild.textContent??''`))}if(!m){await click('#prev',500);await until(()=>ev(`!document.querySelector('#six .sum[aria-label*=Loading]')`))}}
ok('old weeks keep the old target',sums.some(x=>/of 3/.test(x))&&sums.some(x=>/of 2/.test(x)),JSON.stringify(sums));await shot('six');
ok('earlier months load with their entries',await ev(`document.querySelectorAll('#six .pips i').length>20`));
// Change and delete on a past day
const past=await ev(`[...document.querySelectorAll('#six .day:not(.out)')].filter(b=>b.querySelector('.pips i')).at(-1).dataset.day`);await click(`#six [data-day="${past}"]`);const pid=await ev(`document.querySelector('#pane [data-open]').dataset.open`),prow=()=>rows('Log').find(r=>r[0]==pid),pday=prow()[3];
await click('#pane [data-open]',300);await ev(`document.querySelector('#pane input[type=time]').value='06:45'`);await click('#pane form .btn');ok('a past time is changed in the Sheet',await until(()=>/^\d/.test(prow()[2])&&new Date(prow()[2]).toLocaleTimeString('en-GB',{timeZone:'Australia/Sydney'}).startsWith('06:45'))&&prow()[3]==pday,prow()[2]);
ok('and on the block',await until(async()=>(await T('#pane')).includes('6:45 am')));await wait(300);await ev(`document.querySelector('#pane [data-open="${pid}"]').click()`);await wait(300);await ev(`document.querySelector('#pane [data-hold="${pid}"]').click()`);await wait(50);await click('#pane [data-del]');ok('a past entry is deleted',await until(()=>!!prow()[6]));await wait(300);await click('#tbtn');ok('and Undo brings it back',await until(()=>!prow()[6])&&await until(()=>ev(`!!document.querySelector('#pane [data-open="${pid}"]')`)));
await click('#next',200);await click('#next',200);await click('#exp',400);ok('closing returns to this week',await ev(`!!document.querySelector('#week .today')`));

// Midnight
g.mode='down';before=logs('gym').length;await click('[data-tap=gym]');await wait(200);g.shift=DAY;await ev(`__shift(${DAY})`);await fresh();g.mode='ok';await ev(`dispatchEvent(new Event('online'))`);
ok('a tap that missed its day is not saved as today',await until(async()=>/Not saved before/.test(await toast()),6000)&&logs('gym').length==before,await toast());
ok('today moved on',await ev(`document.querySelector('[data-tap=maths]').innerText.match(/Not yet|Due tonight/)!=null`));
g.mode='lost';before=logs('gym').length;await click('[data-tap=gym]');await wait(200);g.shift=2*DAY;await ev(`__shift(${2*DAY})`);await fresh();await wait(900);
ok('but one that did arrive is not reported lost',logs('gym').length==before+1&&!/Not saved before/.test(await toast()),await toast());

// PIN changed: the device is signed out and holds nothing to inspect
repin('5190');await click('[data-tap=maths]');ok('a changed PIN asks again',await until(()=>ev(`document.querySelector('#link').open`)));await wait(300);
ok('nothing is left to inspect',await ev(`(()=>{const b=document.body.cloneNode(true);b.querySelectorAll('script').forEach(x=>x.remove());return!localStorage['habit-cache']&&!/Gym|Maths|Quant|Invest/.test(b.outerHTML)})()`),await ev(`document.querySelector('#app').innerText.slice(0,300)`));
await ev(`document.querySelector('#link').remove()`);ok('removing the PIN box shows no habits',await ev(`!document.querySelector('.tile')`));await fresh();await until(()=>ev(`document.querySelector('#link').open`));
before=logs('maths').length;await wait(200);await fill('#code','5190');await click('#key2 .go');ok('the waiting tap is then saved',await until(()=>logs('maths').length==before+1));
await wait(200);app.store.LAST_CHECK=new Date(Date.now()-3*DAY).toISOString();await fresh();ok('a dead reminder shows',await until(async()=>/Reminders stopped/.test(await foot())),await foot());
await size(390,664);await wait(300);await shot('phone');ok('no page scroll',await ev(`document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth`));
await click('#manage',400);await click('[data-link]',300);await shot('link-phone');await click('[data-forget]',700);ok('disconnect forgets everything',await ev(`!localStorage.length&&document.querySelector('#link').open`));ok('and the script forgets the device',paired()==1,paired());
ok('script logged no token or PIN',!app.errors.map(String).some(e=>e.includes(KEY)||e.includes(PIN)));
console.log('failures',g.bad);end();
