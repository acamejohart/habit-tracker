// The real page end to end: node tests/ui/app.mjs index.html /tmp/shots
import {DAY,URL_,KEY,app,rows,logs,seen,g,T,toast,foot,until,fresh,fill,ok,ev,wait,click,key,type,shot,size,load,end} from './rig.mjs';

await size(1440,900);await load();
ok('asks to connect first',await ev(`document.querySelector('#link').open`));await shot('link');
await key('Escape');ok('cannot be dismissed unconnected',await ev(`document.querySelector('#link').open`));
await fill('#url','https://example.com/exec');await fill('#code',KEY);await click('#key2 .go');ok('refuses other addresses',(await T('#lerr')).includes('should start with')&&!seen.length);
await fill('#url',URL_);await fill('#code','wrong');await click('#key2 .go');ok('says the key was refused',await until(async()=>(await T('#lerr'))=='That key was refused.'));
g.mode='html';await click('#key2 .go');ok('explains a sign-in page',await until(async()=>(await T('#lerr')).includes('access set to Anyone')));g.mode='ok';
await fill('#code',KEY);await click('#key2 .go');ok('connects',await until(()=>ev(`!document.querySelector('#link').open&&document.querySelectorAll('.tile').length==7`)));
ok('plain POST, key only in the body',seen.every(r=>r.method=='POST'&&/^text\/plain/.test(r.type)&&!r.url.includes(KEY)&&r.body.key));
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
await click('#exp',500);const sums=await ev(`[...document.querySelectorAll('#six .sum')].map(b=>b.getAttribute('aria-label').match(/Gym[^.]*/)?.[0])`);
ok('old weeks keep the old target',sums.some(x=>/of 3/.test(x))&&sums.some(x=>/of 2/.test(x)),JSON.stringify(sums));await shot('six');
const asked=seen.length;for(let k=0;k<4;k++)await click('#prev',40);ok('earlier weeks load',await until(async()=>!(await T('#six')).includes('Loading'))&&seen.length>asked);ok('and show entries',await ev(`document.querySelectorAll('#six .mark:not(.miss):not(.open)').length>20`));
await click('#exp',400);for(let k=0;k<4;k++)await click('#next',30);

// Midnight
g.mode='down';before=logs('gym').length;await click('[data-tap=gym]');await wait(200);g.shift=DAY;await ev(`__shift(${DAY})`);await fresh();g.mode='ok';await ev(`dispatchEvent(new Event('online'))`);
ok('a tap that missed its day is not saved as today',await until(async()=>/Not saved before/.test(await toast()),6000)&&logs('gym').length==before,await toast());
ok('today moved on',await ev(`document.querySelector('[data-tap=maths]').innerText.includes('Not yet')`));
g.mode='lost';before=logs('gym').length;await click('[data-tap=gym]');await wait(200);g.shift=2*DAY;await ev(`__shift(${2*DAY})`);await fresh();await wait(900);
ok('but one that did arrive is not reported lost',logs('gym').length==before+1&&!/Not saved before/.test(await toast()),await toast());

// Key changed
app.store.API_KEY='new-key';await click('[data-tap=maths]');ok('a refused key asks again',await until(()=>ev(`document.querySelector('#link').open`)));
before=logs('maths').length;await wait(200);await fill('#code','new-key');await click('#key2 .go');ok('the waiting tap is then saved',await until(()=>logs('maths').length==before+1));
await wait(200);app.store.LAST_CHECK=new Date(Date.now()-3*DAY).toISOString();await fresh();ok('a dead reminder shows',await until(async()=>/Reminders stopped/.test(await foot())),await foot());
await size(390,664);await wait(300);await shot('phone');ok('no page scroll',await ev(`document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth`));
await click('#manage',400);await click('[data-link]',300);await shot('link-phone');await click('[data-forget]',500);ok('disconnect forgets everything',await ev(`!localStorage.length&&document.querySelector('#link').open`));
ok('script logged no key',!app.errors.map(String).join().includes(KEY));
console.log('failures',g.bad);end();
