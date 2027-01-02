import {size,load,shot,click,ev,end} from './drive.mjs';
const check=`(()=>{const o=[],W=innerWidth,H=innerHeight;if(document.documentElement.scrollWidth>W||document.body.scrollHeight>H)o.push('page overflow');
for(const e of document.querySelectorAll('header,#week,#tasks,#six,footer,.tile,.tools')){if(e.closest('[hidden]'))continue;const r=e.getBoundingClientRect();if(r.right>W+.5||r.bottom>H+.5||r.left<-.5)o.push(e.id||e.className)}
const t=document.querySelector('#tasks').getBoundingClientRect(),f=document.querySelector('footer').getBoundingClientRect();if(t.height&&t.bottom>f.top+.5)o.push('tasks hit footer '+Math.round(t.bottom-f.top));
const w=document.querySelector('#week').getBoundingClientRect();for(const d of document.querySelectorAll('#week .day'))for(const e of d.querySelectorAll('.ent')){if(!e.offsetWidth)break;const a=[...e.children].filter(c=>c.offsetWidth),l=a[0].getBoundingClientRect().left,r=a.at(-1).getBoundingClientRect().right,b=d.getBoundingClientRect();if(l<b.left-.5||r>b.right+.5){o.push('time clipped '+(r-l).toFixed()+'/'+b.width.toFixed());break}}
for(const b of document.querySelectorAll('#six .day')){const m=b.querySelector('.ms');if(b.offsetWidth&&m&&b.scrollHeight>b.clientHeight+1){o.push('six clipped');break}}
for(const t of document.querySelectorAll('.tile'))for(const e of t.querySelectorAll('.tx b,.tx span'))if(e.offsetWidth&&!t.textContent.includes('Extra')&&(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+2))o.push('cut text: '+e.textContent);
for(const e of document.querySelectorAll('#week .mark')){const a=e.getBoundingClientRect(),b=e.closest('.day').getBoundingClientRect();if(a.width&&a.bottom>b.bottom+.5){o.push('mark clipped');break}}
return [...new Set(o)].join('; ')+' | tile '+getComputedStyle(document.documentElement).getPropertyValue('--tile')+' week '+Math.round(w.height)})()`;
const splits={'7':[], '3/3/4':['d','f','f'],'3/4/3':['d','w','f'],'8/1/1*':['d','d','d']};
for(const [w,h] of JSON.parse(process.argv[4]))for(const [n,add] of Object.entries(splits)){await size(w,h);await load();
 for(const p of add){await ev(`(()=>{document.querySelector('#manage').click();document.querySelector('#nm').value='Extra long '+document.querySelectorAll('.tile').length+' ${p}';document.querySelector('[data-per=${p}]').click();document.querySelector('#new .btn').click();document.querySelector('#sheet [data-close]').click()})()`)}
 if(await ev(`document.querySelectorAll('.tile').length`)!=7+add.length)console.log('SETUP FAILED');const home=await ev(check);if(n=='3/4/3')await shot(`h10-${w}x${h}`);if(n=='7')await shot(`h7-${w}x${h}`);await ev(`document.querySelector('#exp').click()`);const six=await ev(check);console.log(`${w}x${h}`,n,'HOME',home,'  SIX',six.split('|')[0]||'ok')}
end();
