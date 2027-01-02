// Browser checks in headless Chrome (macOS path), no packages. Nothing is sent anywhere.
//   node tests/ui/inter.mjs prototype.html /tmp/shots        (also bugs, motion and parts)
//   The real page's sample data: 'index.html#demo'. Saving and bad connections: app.mjs and offline.mjs with index.html
//   node tests/ui/six.mjs takes sizes too, like this one:
//   node tests/ui/sizes.mjs prototype.html /tmp/shots '[[390,664],[1440,900]]'
import {spawn} from 'node:child_process';import {writeFileSync,mkdtempSync,mkdirSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {pathToFileURL} from 'node:url';
const [,,page,out]=process.argv;let [file,hash='']=page.split('#');export const use=f=>file=f;const prof=mkdtempSync(join(tmpdir(),'habit-ui-'));
mkdirSync(out,{recursive:true});
const ch=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--remote-debugging-port=0','--no-first-run','--user-data-dir='+prof,'about:blank'],{stdio:['ignore','ignore','pipe']});
process.on('exit',()=>ch.kill());
const ws0=await new Promise(r=>{let b='';ch.stderr.on('data',d=>{b+=d;const m=b.match(/ws:\/\/\S+/);if(m)r(m[0])})});
const port=new URL(ws0).port,tab=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t=>t.type=='page');
const ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let i=0;const w=new Map(),errs=[],subs={};export const on=(method,fn)=>{subs[method]=fn};
ws.onmessage=m=>{m=JSON.parse(m.data);if(m.id)w.get(m.id)(m.result??m);else if(subs[m.method])subs[m.method](m.params);else if(m.method=='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description?.slice(0,300))};
export const cdp=(method,params={})=>new Promise(r=>{w.set(++i,r);ws.send(JSON.stringify({id:i,method,params}))});
export const ev=async x=>{const r=await cdp('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});return r.exceptionDetails?'ERR '+r.exceptionDetails.exception?.description?.slice(0,200):r.result.value};
export const wait=ms=>new Promise(r=>setTimeout(r,ms));
export const size=(width,height)=>cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
export const load=async()=>{if(hash)await cdp('Page.navigate',{url:'about:blank'}); /* an address that differs only after # would not reload */await cdp('Page.navigate',{url:pathToFileURL(file).href+(hash?'#'+hash:'')});await wait(450)};
export const shot=async n=>writeFileSync(`${out}/${n}.png`,Buffer.from((await cdp('Page.captureScreenshot')).data,'base64'));
export const pos=s=>ev(`(()=>{const r=document.querySelector(${JSON.stringify(s)}).getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()`);
export const down=async s=>{const[x,y]=await pos(s);await cdp('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});await cdp('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});return[x,y]};
export const up=(p)=>cdp('Input.dispatchMouseEvent',{type:'mouseReleased',x:p[0],y:p[1],button:'left',clickCount:1});
export const click=async(s,t=260)=>{const p=await down(s);await up(p);await wait(t)};
export const key=async(k,code=k,t=60)=>{const vk={Escape:27,Enter:13,Tab:9}[k];await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:k,code,windowsVirtualKeyCode:vk,text:k=='Enter'?'\r':undefined});await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:k,code,windowsVirtualKeyCode:vk});await wait(t)};
export const type=text=>cdp('Input.insertText',{text});
export const end=()=>{console.log('page errors:',JSON.stringify(errs));ws.close();ch.kill();process.exit()};
await cdp('Page.enable');await cdp('Runtime.enable');
