// Background to every edge, one hue, and urgency in words: node tests/ui/edges.mjs 'index.html#demo' /tmp/shots
import {cdp,size,load,ev,wait,shot,end} from './drive.mjs';
let bad=0;const ok=(n,v,x='')=>{if(v!==true)bad++;console.log(v===true?'ok  ':'FAIL',n,v===true?'':JSON.stringify(v)+' '+x)};
await size(390,664);await load();
const c=JSON.parse(await ev(`(()=>{const g=e=>getComputedStyle(e),h=g(document.documentElement),b=g(document.body),r=h.getPropertyValue('--base').trim();return JSON.stringify({html:h.backgroundColor,body:b.backgroundColor,img:b.backgroundImage,base:r,theme:document.querySelector('meta[name=theme-color]').content,fit:document.querySelector('meta[name=viewport]').content,vars:['--base','--base-mid','--ink','--muted','--control','--solid','--danger'].map(v=>[v,h.getPropertyValue(v).trim()])})})()`));
const rgb=x=>[1,3,5].map(i=>parseInt(x.slice(i,i+2),16)),css=x=>`rgb(${rgb(x).join(', ')})`,hue=x=>{const[r,g,b]=rgb(x),M=Math.max(r,g,b),d=M-Math.min(r,g,b);return d?60*(M==r?((g-b)/d+6)%6:M==g?(b-r)/d+2:(r-g)/d+4):0};
ok('the page itself has the edge colour',c.html==css(c.base)&&c.body==css(c.base));const stops=c.img.match(/rgb\([^)]*\)/g);ok('the gradient starts and ends on it',stops[0]==css(c.base)&&stops.at(-1)==css(c.base));
ok('older phones are told the same colour',c.theme.toLowerCase()==c.base.toLowerCase());ok('the page reaches under the notch',c.fit.includes('viewport-fit=cover'));
ok('every shade is one hue',c.vars.every(([,x])=>Math.abs(hue(x)-204)<=8),c.vars.map(([v,x])=>v+' '+hue(x).toFixed()).join());
// Wording, on fixed days: Monday 4 January 2027 starts a week and a fortnight
let inj;const say=async(day,time,w=390)=>{if(inj)await cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier:inj});await size(w,800);
  inj=(await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`{const D=Date,by=D.parse('2027-01-${String(day).padStart(2,'0')}T${time}:00+11:00')-D.now();window.Date=class extends D{constructor(...a){a.length?super(...a):super(D.now()+by)}static now(){return D.now()+by}}}`})).identifier;await load();
  return JSON.parse(await ev(`JSON.stringify(Object.fromEntries([...document.querySelectorAll('[data-tap]')].map(b=>[b.dataset.tap,b.querySelector('.tx span').textContent])))`))};
let t=await say(5,'09:00');ok('nothing is urgent early on',!/due|by/i.test(Object.values(t).join()),JSON.stringify(t));
t=await say(5,'18:30');ok('daily habits say tonight from 6pm',t.maths=='Due tonight'&&t.run=='Not yet',JSON.stringify(t));
t=await say(8,'09:00');ok('two of three by Friday is not urgent',t.gym=='2 of 3'&&t.run=='Not yet',JSON.stringify(t));
for(let k=0;k<2;k++){await ev(`[...document.querySelectorAll('#week .day')].find(d=>d.getAttribute('aria-label').includes('Gym')).click()`);await wait(300);await ev(`(()=>{const b=[...document.querySelectorAll('#pop .blk')].find(x=>x.textContent.includes('Gym'));b.querySelector('[data-open]').click();b.querySelector('[data-hold]').click()})()`);await wait(150);await ev(`document.querySelector('#pop [data-del]').click()`);await wait(150);await ev(`document.querySelector('#pop [data-close]').click()`);await wait(300)}
{const g=await ev(`document.querySelector('[data-tap=gym] .tx span').textContent`);ok('three sessions in the last three days',g=='3 by Sun',g)}
t=await say(9,'09:00');ok('the day before',t.gym=='Due tomorrow'&&t.run=='Due tomorrow'&&t.save=='$50 by Sun'&&t.invest=='$0 of $50',JSON.stringify(t));
t=await say(17,'09:00');ok('the last day',t.save=='$50 due today'&&t.invest=='$50 due today'&&t.gym=='3 of 3',JSON.stringify(t));
t=await say(9,'09:00',1440);ok('a laptop has room for both',t.save=='$0 of $50, due tomorrow',JSON.stringify(t));
await cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier:inj});
for(const[w,h]of[[375,553],[390,664],[768,1024],[1100,700],[1440,900]]){await size(w,h);await load();await wait(200);ok('words fit at '+w,await ev(`(()=>{const a=[];for(const e of document.querySelectorAll('.tile .tx span')){const was=e.textContent,l=e.closest('.tile');l.classList.add('due');for(const x of innerWidth>=1100?['$0 of $50, due tomorrow','0 of 3, due by Sunday']:['$50 due today','Due tomorrow','Due tonight','3 due today']){e.textContent=x;if(e.scrollWidth>e.clientWidth+1)a.push(x+' '+e.scrollWidth+'/'+e.clientWidth)}e.textContent=was;l.classList.remove('due')}return a.length?a.slice(0,3).join():true})()`));await shot('edges-'+w)}
console.log('failures',bad);end();
