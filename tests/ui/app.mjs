// The real page against the real script, with only Google simulated: node tests/ui/app.mjs index.html /tmp/shots
// Requests to script.google.com are caught in the browser and answered by apps-script/ running on the test fakes.
import {cdp,on,size,load,ev,wait,click,key,type,shot,end} from './drive.mjs';
import {load as script} from '../fakes.mjs';
const DAY=864e5,URL_='https://script.google.com/macros/s/AKfake_test-1/exec',KEY='test-key';
let bad=0,mode='ok',seen=[],shift=0;
const ok=(n,v,x='')=>{if(v!==true){bad++}console.log(v===true?'ok  ':'FAIL',n,v===true?'':JSON.stringify(v)+' '+x)};
const begin=Date.now()-60*DAY,app=script({props:{API_KEY:KEY},now:new Date(begin).toISOString()});app.context.setup();
const rows=t=>app.tabs.get(t).cells.slice(1).filter(r=>r?.[0]),logs=h=>rows('Log').filter(r=>r[1]==h&&!r[6]);
let n=0;const direct=b=>{const r=app.post(JSON.stringify({key:KEY,confirmed:true,...b}));if(!r.ok)throw new Error(JSON.stringify(r));return r};
// History: gym target 3, twice a week, then lowered to 2 five weeks ago
for(let t=begin+DAY;t<Date.now()-DAY;t+=DAY){app.clock=t;const wd=new Date(t).getUTCDay();if(wd==1||wd==3)direct({action:'log',id:'old-gym-'+ ++n+'00',habitId:'gym'});if(wd!=4)direct({action:'log',id:'old-maths-'+ ++n+'00',habitId:'maths'});
  if(t<Date.now()-35*DAY&&t>=Date.now()-36*DAY)direct({action:'setTarget',habitId:'gym',target:2})}
app.store.LAST_CHECK=new Date(Date.now()-6e5).toISOString();
const answer=new Map();
on('Fetch.requestPaused',async p=>{const id=p.requestId,u=p.request.url,cors=[{name:'Access-Control-Allow-Origin',value:'*'}];
  if(u.startsWith('https://script.googleusercontent.com/')){const k=u.split('=')[1];return cdp('Fetch.fulfillRequest',{requestId:id,responseCode:200,responseHeaders:[...cors,{name:'Content-Type',value:'application/json'}],body:Buffer.from(answer.get(k)).toString('base64')})}
  let body=p.request.postData;if(body==null)body=(await cdp('Network.getRequestPostData',{requestId:p.networkId})).postData;
  seen.push({method:p.request.method,url:u,type:p.request.headers['Content-Type'],body:JSON.parse(body||'null')});
  if(mode=='down')return cdp('Fetch.failRequest',{requestId:id,errorReason:'ConnectionFailed'});
  app.clock=Date.now()+shift;const r=JSON.stringify(mode=='html'?0:mode=='broken'?{ok:false,error:'server_error'}:app.post(body));
  if(mode=='lost'){mode='ok';return cdp('Fetch.failRequest',{requestId:id,errorReason:'ConnectionReset'})}
  const k=String(seen.length);answer.set(k,mode=='html'?'<html>Sign in</html>':r);
  // Google answers with a redirect to another host
  cdp('Fetch.fulfillRequest',{requestId:id,responseCode:302,responseHeaders:[...cors,{name:'Location',value:'https://script.googleusercontent.com/macros/echo?k='+k}]})});
await cdp('Fetch.enable',{patterns:[{urlPattern:'https://script*'}]});
await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`{const R=Date;let s=0;try{s=+(sessionStorage.shift||0)}catch{}window.__shift=v=>{s=v;sessionStorage.shift=v};window.Date=class extends R{constructor(...a){super(...(a.length?a:[R.now()+s]))}static now(){return R.now()+s}}}`});
const T=q=>ev(`document.querySelector(${JSON.stringify(q)})?.innerText.replace(/\\s+/g,' ')??null`),toast=()=>ev(`document.querySelector('#tmsg').textContent`),foot=()=>T('#skips');
const until=async(f,ms=4000)=>{for(let t=0;t<ms;t+=50){if(await f())return true;await wait(50)}return false};
const fresh=async()=>{await cdp('Page.navigate',{url:'about:blank'});await load()};
const fill=async(sel,v)=>{await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.focus();e.select()})()`);await type(v)};

await size(1440,900);await load();
ok('asks to connect first',await ev(`document.querySelector('#link').open`));await shot('link');
await key('Escape');ok('cannot be dismissed unconnected',await ev(`document.querySelector('#link').open`));
await fill('#url','https://example.com/exec');await fill('#code',KEY);await click('#key2 .go');ok('refuses other addresses',(await T('#lerr')).includes('should start with')&&!seen.length);
await fill('#url',URL_);await fill('#code','wrong');await click('#key2 .go');ok('says the key was refused',await until(async()=>(await T('#lerr'))=='That key was refused.'));
mode='html';await click('#key2 .go');ok('explains a sign-in page',await until(async()=>(await T('#lerr')).includes('access set to Anyone')));mode='ok';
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
before=logs('quant').length;mode='lost';await click('[data-tap=quant]');ok('says it is not saved yet',await until(async()=>/not saved yet/.test(await foot())),await foot());await shot('trouble');
ok('a lost reply is retried without a second row',await until(async()=>/^Quant teaser logged/.test(await toast()),9000)&&logs('quant').length==before+1,await toast());
ok('the warning clears',!/not saved/.test(await foot()),await foot());
before=logs('maths').length;mode='down';await click('[data-tap=maths]');await wait(300);await fresh();await wait(300);
ok('an unsaved tap survives a reload',await ev(`document.querySelector('[data-tap=maths]').closest('.tile').classList.contains('met')`)&&logs('maths').length==before);
mode='broken';await ev(`dispatchEvent(new Event('online'))`);await wait(300);ok('a Sheet error keeps the tap',await ev(`JSON.parse(localStorage['habit-queue']).length`)==1);
mode='ok';await ev(`dispatchEvent(new Event('online'))`);ok('and saves it once',await until(()=>logs('maths').length==before+1));await wait(200);ok('queue is empty',await ev(`JSON.parse(localStorage['habit-queue']).length`)==0);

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
mode='down';before=logs('gym').length;await click('[data-tap=gym]');await wait(200);shift=DAY;await ev(`__shift(${DAY})`);await fresh();mode='ok';await ev(`dispatchEvent(new Event('online'))`);
ok('a tap that missed its day is not saved as today',await until(async()=>/was not saved on/.test(await toast()),6000)&&logs('gym').length==before,await toast());
ok('today moved on',await ev(`document.querySelector('[data-tap=maths]').innerText.includes('Not yet')`));
mode='lost';before=logs('gym').length;await click('[data-tap=gym]');await wait(200);shift=2*DAY;await ev(`__shift(${2*DAY})`);await fresh();await wait(900);
ok('but one that did arrive is not reported lost',logs('gym').length==before+1&&!/was not saved/.test(await toast()),await toast());

// Key changed
app.store.API_KEY='new-key';await click('[data-tap=maths]');ok('a refused key asks again',await until(()=>ev(`document.querySelector('#link').open`)));
before=logs('maths').length;await wait(200);await fill('#code','new-key');await click('#key2 .go');ok('the waiting tap is then saved',await until(()=>logs('maths').length==before+1));
await wait(200);app.store.LAST_CHECK=new Date(Date.now()-3*DAY).toISOString();await fresh();ok('a dead reminder shows',await until(async()=>/Reminders stopped/.test(await foot())),await foot());
await size(390,664);await wait(300);await shot('phone');ok('no page scroll',await ev(`document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth`));
await click('#manage',400);await click('[data-link]',300);await shot('link-phone');await click('[data-forget]',500);ok('disconnect forgets everything',await ev(`!localStorage.length&&document.querySelector('#link').open`));
ok('script logged no key',!app.errors.map(String).join().includes(KEY));
console.log('failures',bad);end();
