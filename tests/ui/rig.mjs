// Shared by app.mjs and offline.mjs: the real page against the real script, with only Google simulated.
// Requests to script.google.com are caught in the browser and answered by apps-script/ running on the test fakes.
import {readFileSync,writeFileSync} from 'node:fs';import {use,cdp,on,size,load,ev,wait,click,key,type,shot,end} from './drive.mjs';
import {load as script} from '../fakes.mjs';import {createHash} from 'node:crypto';
const DAY=864e5,URL_='https://script.google.com/macros/s/AKfake_test-1/exec',PIN='860413',KEY='d1'.repeat(32); // made up. KEY is the token of a second device, used by direct()
// The page with a made-up address in place of the built-in one, so a test can never reach the real script
const real=readFileSync(process.argv[2],'utf8');if(!/const HOME='[^']*';/.test(real))throw new Error('No HOME in the page');
export const home=u=>{const f=`${process.argv[3]}/page.html`;writeFileSync(f,real.replace(/const HOME='[^']*';/,`const HOME='${u}';`));use(f)};home(URL_);
export const g={mode:'ok',shift:0,bad:0},seen=[];export{DAY,URL_,PIN,KEY,app,rows,logs,direct,T,toast,foot,until,fresh,fill,ok,cdp,size,load,ev,wait,click,key,type,shot,end};
const ok=(n,v,x='')=>{if(v!==true){g.bad++}console.log(v===true?'ok  ':'FAIL',n,v===true?'':JSON.stringify(v)+' '+x)};
const begin=Date.now()-60*DAY,app=script({props:{APP_PIN:PIN},now:new Date(begin).toISOString()});app.context.Utilities.DigestAlgorithm={SHA_256:'sha256'};app.context.Utilities.Charset={UTF_8:'utf8'};app.context.Utilities.computeDigest=(a,t)=>[...new Int8Array(createHash(a).update(t).digest())];app.context.setup();
const rejoin=()=>{const r=app.post(JSON.stringify({action:'pair',key:KEY,pin:app.store.APP_PIN}));if(!r.ok)throw new Error(JSON.stringify(r))};rejoin();export const repin=p=>{app.store.APP_PIN=p;rejoin()};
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
  if(g.mode=='down')return cdp('Fetch.failRequest',{requestId:id,errorReason:'ConnectionFailed'});
  app.clock=Date.now()+g.shift;const r=JSON.stringify(g.mode=='html'?0:g.mode=='broken'?{ok:false,error:'server_error'}:app.post(body));
  if(g.mode=='lost'){g.mode='ok';return cdp('Fetch.failRequest',{requestId:id,errorReason:'ConnectionReset'})}
  const k=String(seen.length);answer.set(k,g.mode=='html'?'<html>Sign in</html>':r);
  // Google answers with a redirect to another host
  cdp('Fetch.fulfillRequest',{requestId:id,responseCode:302,responseHeaders:[...cors,{name:'Location',value:'https://script.googleusercontent.com/macros/echo?k='+k}]})});
await cdp('Fetch.enable',{patterns:[{urlPattern:'https://script*'}]});
await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`{const R=Date;let s=0;try{s=+(sessionStorage.shift||0)}catch{}window.__shift=v=>{s=v;sessionStorage.shift=v};window.Date=class extends R{constructor(...a){super(...(a.length?a:[R.now()+s]))}static now(){return R.now()+s}}}`});
const T=q=>ev(`document.querySelector(${JSON.stringify(q)})?.innerText.replace(/\\s+/g,' ')??null`),toast=()=>ev(`document.querySelector('#tmsg').textContent`),foot=()=>T('#skips');
const until=async(f,ms=4000)=>{for(let t=0;t<ms;t+=50){if(await f())return true;await wait(50)}return false};
const fresh=async()=>{await cdp('Page.navigate',{url:'about:blank'});await load()};
const fill=async(sel,v)=>{await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.focus();e.select()})()`);await type(v)};
export const online=()=>ev(`dispatchEvent(new Event('online'))`);
export const link=async()=>{await load();await fill('#code',PIN);await click('#key2 .go');return until(()=>ev(`!document.querySelector('#link').open&&document.querySelectorAll('.tile').length==7`))};
