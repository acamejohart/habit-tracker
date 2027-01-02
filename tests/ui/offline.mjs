// Bad connections, midnight, two tabs and redraws: node tests/ui/offline.mjs index.html /tmp/shots
import {DAY,URL_,KEY,app,rows,logs,direct,seen,g,T,toast,foot,until,fresh,fill,ok,ev,wait,click,key,type,shot,size,online,link,end} from './rig.mjs';
const waiting=()=>ev(`Object.keys(localStorage).filter(k=>k.startsWith('habit-q:')).length`),H=36e5;
const move=async v=>{g.shift=v;await ev(`__shift(${v})`)},noon=(()=>{const[h,m]=new Intl.DateTimeFormat('en-GB',{timeZone:'Australia/Sydney',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()).split(':').map(Number);return(9-h)*H-m*6e4})(); // 9am, whatever the time is now
await size(1440,900);await link();await move(noon+2*DAY);await fresh();await until(async()=>!!(await foot()));await wait(300);

// Taps hours apart, offline
let before=logs('gym').length;g.mode='down';await click('[data-tap=gym]');await move(g.shift+5*H);await click('[data-tap=gym]');ok('both taps wait',await waiting()==2,await waiting());
for(const v of['10','20','30']){await click('[data-tap=save]');await type(v);await key('Enter');await wait(500)}
g.mode='ok';await online();ok('taps hours apart are both saved',await until(()=>logs('gym').length==before+2));ok('and every amount',await until(()=>logs('save').length==3),logs('save').length);await wait(500);ok('nothing left waiting',await waiting()==0);
await click('[data-tap=save]');await type('30');await key('Enter');await wait(220);ok('the same amount at once still asks',(await toast()).includes('already logged'));

// Another device within a minute is still asked about
direct({action:'log',id:'other-device-1',habitId:'cook'});before=logs('cook').length;await click('[data-tap=cook]');ok('asks about a tap from another device',await until(async()=>(await toast()).includes('not saved')));await click('#tbtn');ok('and adds it if wanted',await until(()=>logs('cook').length==before+1));

// Midnight while the page stays open. Now 2pm: go to 11:58pm
await move(g.shift+10*H-2*6e4);await ev(`document.dispatchEvent(new Event('visibilitychange'))`);await wait(300);
before=logs('maths').length;g.mode='down';await click('[data-tap=maths]');await move(g.shift+9*H);g.mode='ok';await online();
ok('a tap from before midnight is not saved as the new day',await until(async()=>/Not saved before the day closed: Maths/.test(await toast()))&&logs('maths').length==before,await toast());await shot('missed');
await wait(100);ok('the notice stays until dismissed',await ev(`document.querySelector('#toast').classList.contains('open')`));await click('#tbtn');
await move(g.shift+13*H);await wait(50);before=logs('quant').length;await move(g.shift+3*H);g.mode='down';await click('[data-tap=quant]');await wait(200);g.mode='ok';await online();
ok('a tap just after midnight counts for the new day',await until(()=>logs('quant').length==before+1),await toast());

// Target changes survive the night
await click('#manage',400);g.mode='down';await click('[data-adj=run][data-d="1"]',50);await click('#sheet [data-close]',400);before=rows('Targets').length;await move(g.shift+DAY);await fresh();g.mode='ok';await online();ok('a target change survives closing and the night',await until(()=>rows('Targets').length==before+1&&rows('Targets').at(-1)[1]=='2'));

// A target lowered below what was done on a past day
direct({action:'setTarget',habitId:'maths',target:3});app.clock=Date.now()+(g.shift+=DAY);await ev(`__shift(${g.shift})`);direct({action:'log',id:'two-done-1a',habitId:'maths'});direct({action:'log',id:'two-done-1b',habitId:'maths'});direct({action:'setTarget',habitId:'maths',target:1});
g.shift+=2*DAY;await ev(`__shift(${g.shift})`);await fresh();await wait(500);await click('#exp',500);ok('a lowered target still draws',await ev(`document.querySelectorAll('#six .day').length`)==42);await click('#exp',400);

// Typing and holding through a reply
await click('[data-tap=save]',300);await type('12');await ev(`document.querySelector('#amt').setSelectionRange(1,1)`);await ev(`document.dispatchEvent(new Event('visibilitychange'))`);const reply=async()=>{const n=seen.length;await move(g.shift+2*6e4);await ev(`document.dispatchEvent(new Event('visibilitychange'))`);await until(()=>seen.length>n);await wait(200)};
await reply();await type('5');ok('a reply keeps the amount and caret',await ev(`document.querySelector('#amt').value`)=='152',await ev(`document.querySelector('#amt').value`));await key('Escape');
await click('#manage',400);await fill('#nm','Rea');await reply();await type('ding');ok('a reply keeps the name and caret',await ev(`document.querySelector('#nm').value`)=='Reading',await ev(`document.querySelector('#nm').value`));await ev(`document.querySelector('#nm').value=''`);await click('#sheet [data-close]',400);

// Undo belongs to the latest tap
await click('[data-tap=run]',40);await click('[data-tap=gym]',40);await wait(700);ok('the message stays with the latest tap',(await toast()).startsWith('Gym'),await toast());

// Two tabs: the other tab's waiting tap is not overwritten
g.mode='down';await click('[data-tap=invest]',300);await type('50');await key('Enter');await wait(250);before=logs('invest').length;await ev(`localStorage['habit-q:othertab']=JSON.stringify({key:'othertab',seq:0,at:1,stored:true,day:JSON.parse(localStorage[Object.keys(localStorage).find(k=>k.startsWith('habit-q:'))]).day,entry:{id:'othertabtap1',h:'cook',n:JSON.parse(localStorage[Object.keys(localStorage).find(k=>k.startsWith('habit-q:'))]).entry.n,ts:new Date().toISOString()},body:{action:'log',id:'othertabtap1',habitId:'cook'}})`);
ok('waiting taps are kept apart',await waiting()==2);await fresh();g.mode='ok';await online();ok('both tabs\' taps are saved',await until(()=>logs('invest').length==before+1&&logs('cook').some(r=>r[0]=='othertabtap1')));

// No request storm on weeks that are not loaded
g.mode='down';await wait(300);const n0=seen.length;for(let k=0;k<12;k++)await click('#prev',20);await wait(2500);ok('offline paging does not flood',seen.length-n0<6,seen.length-n0);g.mode='ok';await online();await wait(400);for(let k=0;k<12;k++)await click('#next',20);

// Refused key: the field is left alone; a new address keeps waiting taps
app.store.API_KEY='changed';before=logs('gym').length;await move(g.shift+5*6e4);await click('[data-tap=gym]');await until(()=>ev(`document.querySelector('#link').open`));await wait(200);const asked=seen.length;await fill('#code','chan');await ev(`document.dispatchEvent(new Event('visibilitychange'))`);await wait(400);await type('ged');
ok('the key field is left alone',await ev(`document.querySelector('#code').value`)=='changed'&&seen.length==asked);await fill('#url',URL_.replace('test-1','test-2'));await click('#key2 .go');ok('a new address keeps the waiting tap',await until(()=>logs('gym').length==before+1));app.store.API_KEY=KEY;

// Ids edited by hand never reach the page
app.store.API_KEY='changed';rows('Habits').find(r=>r[0]=='cook')[0]='"><img src=x onerror=window.__x=1>';await move(g.shift+2*6e4);await fresh();await wait(600);ok('a hostile id does nothing',await ev(`!window.__x&&!document.querySelector('img')&&document.querySelectorAll('.tile').length==6`));ok('and is counted',(await foot()).includes('unreadable'),await foot());

// A device clock that is a day fast
await ev(`__shift(${g.shift+DAY})`);await fresh();await wait(700);ok('a wrong device clock is corrected',await ev(`document.querySelector('#week .today .d b')?.textContent`)==String(+new Intl.DateTimeFormat('en-AU',{timeZone:'Australia/Sydney',day:'numeric'}).format(new Date(Date.now()+g.shift))));
// Storage blocked
await ev(`Storage.prototype.setItem=()=>{throw new Error('full')}`);g.mode='down';await click('[data-more=quant]');await click('[data-add]',400);ok('says when a tap cannot be kept',(await foot()).includes('Keep this page open'),await foot());
console.log('failures',g.bad);end();
