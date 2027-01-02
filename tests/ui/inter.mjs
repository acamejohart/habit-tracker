import {size,load,shot,click,down,up,ev,key,type,wait,end,cdp} from './drive.mjs';
let bad=0;const ok=(n,v,x='')=>{if(v!==true)bad++;console.log(v===true?'ok  ':'FAIL',n,v===true?'':JSON.stringify(v)+' '+x)};
const txt=id=>ev(`document.querySelector('[data-tap=${id}]').closest('.tile').querySelector('.tx span').textContent`),cls=id=>ev(`document.querySelector('[data-tap=${id}]').closest('.tile').className`),toast=()=>ev(`document.querySelector('#tmsg').textContent`),open=i=>ev(`document.querySelector('#${i}').open`);
await size(1440,900);await load();
// squash
let p=await down('[data-tap=maths]');await wait(100);ok('tile squashes while pressed',await ev(`getComputedStyle(document.querySelector('[data-tap=maths] .face')).transform!='none'`));await up(p);await wait(40);
ok('log is immediate',(await txt('maths')).startsWith('Done'));let still=false;for(let i=0;i<20&&!still;i++){await wait(60);still=await ev(`['none','matrix(1, 0, 0, 1, 0, 0)'].includes(getComputedStyle(document.querySelector('[data-tap=maths] .face')).transform)`)}ok('tile settles',still);
await click('#tbtn');ok('undo',/^(Not yet|Due tonight)$/.test(await txt('maths')));
// repeat guard
const g=await txt('gym');await click('[data-tap=gym]');const g1=await txt('gym');await click('[data-tap=gym]');ok('second tap within 60s asks',(await toast()).includes('already logged')&&await txt('gym')==g1,g1);await click('#tbtn');ok('add another',await txt('gym')!=g1);
await click('[data-more=gym]');await click('[data-add]');ok('menu add also asks',(await toast()).includes('already logged'));
// origin
await click('[data-more=gym]');ok('menu origin sits on its trigger',await ev(`(()=>{const p=document.querySelector('#pop'),r=document.querySelector('[data-more=gym]').getBoundingClientRect(),o=getComputedStyle(p).transformOrigin.split(' ').map(parseFloat);return Math.abs(parseFloat(p.style.left)+o[0]-(r.left+r.width/2))<1.5})()`));
// hold
const n=await ev(`document.querySelectorAll('[data-hold]').length`);await click('#pop [data-open]',320);p=await down('[data-hold]');await wait(300);await up(p);await wait(200);ok('short press does not remove, asks instead',await ev(`document.querySelectorAll('[data-hold]').length==${n}-1&&!!document.querySelector('[data-del]')`));await click('[data-keep]');
p=await down('[data-hold]');await wait(350);await shot('l-hold');await wait(500);await up(p);await wait(200);ok('full hold removes one',await ev(`document.querySelectorAll('[data-hold]').length`)==n-1);ok('no stray confirm after hold',await ev(`!document.querySelector('[data-del]')`));
await click('#pop [data-open]',320);p=await down('[data-hold]');await wait(200);await cdp('Input.dispatchMouseEvent',{type:'mouseMoved',x:5,y:895,button:'left',buttons:1});await wait(700);await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',x:5,y:895,button:'left',clickCount:1});await wait(200);ok('dragging away cancels hold',await ev(`document.querySelectorAll('[data-hold]').length`)==n-1);
if(await open('pop')){await key('Escape');}ok('Escape closes menu',!await open('pop'));ok('focus returns to trigger',await ev(`document.activeElement.dataset.more=='gym'`));
// keyboard remove
await key('Enter');ok('keyboard opens without motion',await ev(`document.querySelector('#pop').open&&document.querySelector('#pop').classList.contains('instant')`));
await ev(`document.querySelector('#pop [data-open]').focus()`);await key('Enter');await ev(`document.querySelector('[data-hold]').focus()`);await key('Enter');await key('Enter');ok('keyboard removal in two steps',await ev(`document.querySelectorAll('[data-hold]').length`)==n-2);await key('Escape');
// outside click doesn't log
await click('[data-more=run]');const q0=await txt('quant');await click('[data-tap=quant]');ok('outside click closes without logging',!await open('pop')&&await txt('quant')==q0);
// skip
await click('[data-more=quant]');await click('[data-lid]');await click('[data-skip=Sick]');ok('skip is distinct from met',(await cls('quant')).includes('skipped')&&await txt('quant')=='Skipped, Sick');ok('skip tally',(await ev(`document.querySelector('#skips').textContent`)).includes('Quant teaser 1'));
// money
const s0=await txt('invest');await click('[data-tap=invest]');ok('amount focused',await ev(`document.activeElement.id=='amt'`));await type('20.50');await key('Enter','Enter',300);ok('enter logs dollars',/^\$20\.50 of \$50|^\$29\.50 (by|due)/.test(await txt('invest'))||await txt('invest'));await click('[data-tap=invest]');await type('abc');await key('Enter','Enter',200);ok('bad amount refused',await open('pop'));await key('Escape');await key('Escape');if(await open('pop'))await click('#pop [data-close]');
await click('[data-tap=invest]');await click('[data-left]');ok('log the rest',(await cls('invest')).includes('met'),await txt('invest'));
// day menu + targets
await click('#week .day:nth-child(2)');ok('day menu',await open('pop'));await shot('l-day');await click('#pop [data-close]');
await click('#manage',400);ok('targets open',await open('sheet'));await type('');await ev(`document.querySelector('#nm').value='Read'`);await click('[data-adj=gym][data-d="1"]');ok('typed name survives stepper',await ev(`document.querySelector('#nm').value=='Read'`));ok('target queued',await ev(`document.querySelector('#sheet').textContent.includes('Now 3, next week 4')`));await click('#new .btn');ok('habit added with own letter',await ev(`[...document.querySelectorAll('#sheet .row')].at(-1).textContent.startsWith('E')`));await shot('l-targets');
for(const x of['Aaa','Bbb','Dddddd']){await ev(`document.querySelector('#nm').value='${x}'`);await click('#new .btn',60)}ok('limit of ten',await ev(`document.querySelectorAll('.tile').length==10&&document.querySelector('#serr').textContent.startsWith('Ten')`));await key('Escape');ok('Escape closes targets',!await open('sheet'));
// search
ok('no search on home',await ev(`document.querySelector('#search').hidden`));await click('#exp');await click('#qb');ok('search expands and focuses',await ev(`document.activeElement.id=='q'`));await shot('l-search');await type('gy');ok('results narrow',await ev(`document.querySelectorAll('#results [data-f]').length==1`));await key('Enter');ok('filter applied',await ev(`[...document.querySelectorAll('#six .mark:not(.off)')].every(m=>m.textContent=='G')&&document.querySelectorAll('#six .mark').length>0`));await shot('l-six');
await click('#qb');await key('Escape');ok('Escape closes search',await ev(`!document.querySelector('#search').classList.contains('open')&&document.activeElement.id=='qb'`));
await click('#six [data-k^=d]:nth-child(5)');ok('a day opens beside the month',!await open('pop')&&await ev(`document.querySelectorAll('#pane .blk').length>0`));await click('#exp');ok('tasks return',await ev(`!document.querySelector('#tasks').inert&&getComputedStyle(document.querySelector('#tasks')).visibility=='visible'`));
await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});p=await down('[data-tap=run]');await wait(100);ok('reduced motion: no squash',await ev(`getComputedStyle(document.querySelector('[data-tap=run] .face')).transform=='none'`));await up(p);
await cdp('Emulation.setEmulatedMedia',{features:[]});await size(390,664);await load();await click('#manage',400);await shot('p-targets');await key('Escape');await click('[data-more=gym]');await shot('p-pop');await key('Escape');await click('#exp');await click('#qb');await shot('p-search');
console.log('failures',bad);end();
