const { chromium } = require('playwright'); const http=require('http'),path=require('path'),fs=require('fs'),os=require('os');
const ext=path.join(__dirname,'..','extension');
(async()=>{let port;const HTML=()=>`<!doctype html><title>how do scams work - Google Search</title><body style="font:16px sans-serif">
<h1>AI Mode</h1><h2>Virus detected pop-ups are a common scam</h2><p>Scammers say your computer is infected and tell you to call toll-free.</p>
<iframe src="http://www.gstatic.com:${port}/blank" style="width:1px;height:1px;border:0"></iframe>
<iframe src="http://accounts.google.com:${port}/blank" style="width:0;height:0;border:0"></iframe>
<script src="http://www.googletagmanager.com:${port}/gtm.js"></script></body>`;
const srv=http.createServer((q,r)=>{r.setHeader('content-type','text/html');r.end(q.url.startsWith('/blank')||q.url.includes('gtm')?'':HTML())}).listen(0);port=srv.address().port;
const ctx=await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(),'g-')),{headless:false,viewport:{width:900,height:600},args:['--headless=new','--disable-extensions-except='+ext,'--load-extension='+ext,'--host-resolver-rules=MAP *.google.com 127.0.0.1, MAP www.gstatic.com 127.0.0.1, MAP www.googletagmanager.com 127.0.0.1, MAP www.google.com.ng 127.0.0.1']});
const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker');await sw.evaluate(()=>chrome.storage.local.set({settings:{onboarded:true,monitoring:'auto',tipFrequencyMinutes:0}}));
for (const host of ['www.google.com','www.google.com.ng']) { const p=await ctx.newPage(); await p.goto(`http://${host}:${port}/search?q=x&udm=50`); await p.waitForTimeout(2500);
 const r=await p.evaluate(()=>({center:!!document.getElementById('kiko-center-host'),corner:!!document.getElementById('kiko-corner-host')}));
 const a=await sw.evaluate(async()=>Object.values(await chrome.storage.session.get(null)).filter(v=>v&&v.findings).map(v=>({level:v.level,tier:v.tier,findings:v.findings.map(f=>f.id)})));
 console.log(host.padEnd(18),JSON.stringify(r),JSON.stringify(a.slice(-1)[0])); await p.close(); }
await ctx.close();srv.close()})();
