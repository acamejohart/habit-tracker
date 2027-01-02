// Screenshots of the main screens: node tests/ui/look.mjs 'index.html#demo' /tmp/shots
import {size,load,ev,wait,click,shot,end} from './drive.mjs';
for(const [n,w,h] of [['phone',390,664],['laptop',1440,900]]){await size(w,h);await load();await shot(n+'-week');
  const day=await ev(`[...document.querySelectorAll('#week [data-day]')].map(b=>b.dataset.day)[2]`);await click(`#week [data-day="${day}"]`,450);await shot(n+'-day');await ev(`document.querySelector('#pop [data-close]').click()`);await wait(300);
  await click('#exp',700);await shot(n+'-six')}
end();
