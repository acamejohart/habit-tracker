// Screenshots of the main screens: node tests/ui/look.mjs 'index.html#demo' /tmp/shots
import {size,load,ev,wait,click,shot,end} from './drive.mjs';
for(const [n,w,h] of [['small',375,553],['phone',390,664],['tablet',768,1024],['laptop',1440,900]]){await size(w,h);await load();await shot(n+'-week');
  const day=await ev(`[...document.querySelectorAll('#week [data-day]')].map(b=>b.dataset.day)[2]`);await click(`#week [data-day="${day}"]`,450);await click('#pop [data-open]',400);await shot(n+'-day');await ev(`document.querySelector('#pop [data-close]').click()`);await wait(300);
  await click('#exp',500);await click('#prev',300);const d=await ev(`[...document.querySelectorAll('#six .day:not(.out)')].find(b=>b.querySelectorAll('.pips i').length>=3).dataset.day`);await click(`#six [data-day="${d}"]`,400);await shot(n+'-month');await click('#pane [data-open]',400);await shot(n+'-edit');
  await click('#six .sum:nth-of-type(16)',400);await shot(n+'-weeksum');await click('#qb',300);await click('[data-f=gym]',300);await shot(n+'-gym')}
end();
