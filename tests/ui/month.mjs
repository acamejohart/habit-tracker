// The month, its day panel and entry blocks: node tests/ui/month.mjs 'index.html#demo' /tmp/shots
import {cdp,size,load,ev,wait,click,key,shot,end} from './drive.mjs';
let bad=0;const ok=(n,v,x='')=>{if(v!==true)bad++;console.log(v===true?'ok  ':'FAIL',n,v===true?'':JSON.stringify(v)+' '+x)};
const T=q=>ev(`document.querySelector(${JSON.stringify(q)})?.innerText.replace(/\\s+/g,' ')??null`),n=q=>ev(`document.querySelectorAll(${JSON.stringify(q)}).length`);
const lens=()=>ev(`(()=>{const l=document.querySelector('#weeks .lens').getBoundingClientRect(),c=document.querySelector('#cells [aria-pressed=true]').getBoundingClientRect();return Math.abs(l.x-c.x)<1.5&&Math.abs(l.y-c.y)<1.5&&Math.abs(l.width-c.width)<1.5})()`);
await size(1440,900);await load();
// Opening, and turning round half way without a jump
const top=()=>ev(`document.querySelector('#weeks').getBoundingClientRect().top`);await ev(`document.querySelector('#exp').dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}))`);await wait(90);
const jump=await ev(`(()=>{const t=()=>document.querySelector('#weeks').getBoundingClientRect().top,a=t();document.querySelector('#exp').dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));return Math.abs(t()-a)})()`);ok('opening turns round without a jump',jump<8,jump);await wait(400);
await click('#exp',500);ok('names the month',/^[A-Z][a-z]+ 20\d\d$/.test(await T('#range')),await T('#range'));ok('today is chosen first',await ev(`document.querySelector('#cells [aria-pressed=true]').classList.contains('today')`));ok('the glass sits on it',await lens());
const was=await T('#range');await click('#prev',450);ok('goes back a whole month',await T('#range')!=was&&await ev(`document.querySelector('#cells .day:not(.out) b').textContent=='1'`));ok('starts on a Monday, whole weeks',await ev(`document.querySelectorAll('#cells .day').length%7==0&&new Date(document.querySelector('#cells .day').dataset.day*864e5).getUTCDay()==1`));
ok('a day holds dots only, four at most',await ev(`[...document.querySelectorAll('#cells .day')].every(d=>d.querySelectorAll('.pips i').length<=4&&!d.querySelector('.mark')&&/^\\d+$/.test(d.innerText.trim().replace(/\\+\\d$/,'').trim()))`));
// Choose a day
const day=await ev(`[...document.querySelectorAll('#cells .day:not(.out)')].find(b=>b.querySelectorAll('.pips i').length>=3).dataset.day`);await click(`#cells [data-day="${day}"]`,450);ok('the glass slides to the chosen day',await lens());ok('each entry is a block',await n('#pane .blk')>=3);
ok('blocks start closed, out of reach',await ev(`[...document.querySelectorAll('#pane .bx>div')].every(d=>d.inert)`));
// Edit
await click('#pane [data-open]',350);ok('a block opens in place',await ev(`document.querySelector('#pane .blk').classList.contains('open')&&document.querySelector('#pane input[type=time]').getBoundingClientRect().height>=44`));await shot('block');
await ev(`document.querySelector('#pane input[type=time]').value='05:10'`);await click('#pane form .btn',300);ok('saves a new time',(await T('#pane')).includes('5:10 am'));ok('and says so',/changed to 5:10.am/.test(await T('#tmsg')));await click('#tbtn',300);ok('Undo puts it back',!(await T('#pane')).includes('5:10 am'));
await click('#pane [data-open]',350);await click('#pane .blk:nth-child(2) [data-open]',350);ok('one block open at a time',await n('#pane .blk.open')==1);await click('#pane .blk:nth-child(2) [data-open]',350);ok('tapping again closes it',await n('#pane .blk.open')==0);
// Delete, by hold and by keyboard
const b0=await n('#pane .blk');await click('#pane [data-open]',350);{const r=await ev(`(()=>{const r=document.querySelector('#pane [data-hold]').getBoundingClientRect();return[r.x+40,r.y+20]})()`);await cdp('Input.dispatchMouseEvent',{type:'mousePressed',x:r[0],y:r[1],button:'left',clickCount:1});await wait(850);await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',x:r[0],y:r[1],button:'left',clickCount:1})}await wait(200);
ok('holding deletes on a past day',await n('#pane .blk')==b0-1);await click('#tbtn',300);ok('and Undo restores it',await n('#pane .blk')==b0);
await ev(`document.querySelector('#pane [data-open]').focus()`);await key('Enter');await ev(`document.querySelector('#pane [data-hold]').focus()`);await key('Enter');ok('keyboard is asked first',await ev(`document.activeElement.hasAttribute('data-del')`));await key('Enter');ok('then deletes',await n('#pane .blk')==b0-1);
// Week result
await click('#cells .sum:nth-of-type(16)',400);ok('a week result opens its summary',await n('#pane .wr')>=5&&/met/.test(await T('#pane .dh')));
// Filter
await click('#qb',300);await click('[data-f=gym]',300);ok('filtering shows that habit by letter',await ev(`[...document.querySelectorAll('#cells .mark')].every(m=>m.textContent=='G')&&document.querySelectorAll('#cells .mark').length>5`));await click('#qb',300);await click('[data-f=all]',300);
// Keyboard
await ev(`document.querySelector('#cells [data-day="${day}"]').focus()`);await key('ArrowRight');ok('arrows move by a day',await ev(`document.activeElement.dataset.day||document.activeElement.dataset.week`)!=day);ok('one Tab stop',await n('#cells [tabindex="0"]')==1);
await ev(`document.querySelector('#cells .day').focus()`);const m0=await T('#range');await key('ArrowUp');ok('past the edge the month turns and keeps focus',await T('#range')!=m0&&await ev(`!!document.activeElement.dataset.day`));
for(let i=0;i<6;i++)if(!await ev(`document.querySelector('#prev').disabled`))await click('#prev',60);ok('stops where tracking began',await ev(`document.querySelector('#prev').disabled`));
// Closing goes to the chosen day's week
for(let i=0;i<6;i++)if(!await ev(`document.querySelector('#next').disabled`))await click('#next',60);await click('#prev',300);await click(`#cells [data-day="${day}"]`,300);await click('#exp',500);ok('closing shows the chosen week',await ev(`!!document.querySelector('#week [data-day="${day}"]')`));
// Today: a time still to come is refused
await load();await click('[data-tap=quant]',300);await click('#week .today',450);await click('#pop [data-open]',350);if(await ev(`new Date().toLocaleTimeString('en-GB',{timeZone:'Australia/Sydney'})<'23:58'`)){await ev(`document.querySelector('#pop input[type=time]').value='23:59'`);await click('#pop form .btn',200);ok('a time still to come is refused',await ev(`document.querySelector('#pop .blk').classList.contains('open')&&document.querySelector('#pop input[type=time]').validationMessage.includes('not happened yet')`))}
console.log('failures',bad);end();
