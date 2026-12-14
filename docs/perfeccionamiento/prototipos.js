const {chromium}=require('playwright');const B='http://127.0.0.1:4174/',O='docs/perfeccionamiento/img/';
const V={
actual:{css:'',js:()=>{}},
cartela:{css:`
 .hall{display:grid;grid-template-columns:minmax(300px,380px) minmax(0,1fr);gap:clamp(28px,3vw,52px);align-items:center;padding-top:40px;max-width:1440px;margin:0 auto}
 .hall>.desk{background:none;backdrop-filter:none;border:0;padding:0 0 40px;align-self:center}
 .hall>.desk h1{font-size:clamp(40px,3.6vw,56px);max-width:9ch;color:var(--ink)}
 .hall>.desk .lede{font:400 19px/1.45 Newsreader,serif;color:var(--ink);opacity:.82}
 .hall>.desk .count{border-top-color:var(--glassline)}
 .case{grid-template-columns:minmax(0,1fr) minmax(0,1fr);width:100%}
 .case .cornice .lamp:nth-child(1){left:25%!important}.case .cornice .lamp:nth-child(2){left:75%!important}`,
 js:()=>{const d=document.querySelector('.desk');document.querySelector('.hall').insertBefore(d,document.querySelector('.case'))}},
placa:{css:`
 .case{grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:auto auto 1fr}
 .desk{display:none}
 .plaque{grid-column:1/-1;display:grid;grid-template-columns:auto minmax(0,560px) auto;align-items:center;gap:22px;padding:14px 24px;background:linear-gradient(180deg,#241c15,#18130e);border-inline:12px solid #211a13;border-bottom:1px solid rgba(255,220,170,.10);position:relative;z-index:4}
 .plaque h1{font:500 22px/1.1 Newsreader,serif;color:#f1e3c2;letter-spacing:.01em;white-space:nowrap}
 .plaque h1 small{display:block;font:500 11px/1.4 Archivo;letter-spacing:.16em;text-transform:uppercase;color:#c9a96b;margin-bottom:3px}
 .plaque .search{background:rgba(255,248,235,.06);border-color:rgba(230,197,122,.28);box-shadow:none;color:#f1e3c2}
 .plaque .search input{color:#f1e3c2}
 .plaque .quick{margin:0;flex-wrap:nowrap}
 .plaque .quick>*:nth-child(n+4){display:none}`,
 js:()=>{const c=document.querySelector('.case'),p=document.createElement('div');p.className='plaque';const h=document.createElement('h1');h.innerHTML='<small>Biblioteca jurídica</small>del Ecuador';p.append(h,document.querySelector('#sform'),document.querySelector('#quick'));c.insertBefore(p,document.querySelector('.cornice').nextSibling)}},
atril:{css:`
 .case{grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:auto 1fr auto}
 .bay{grid-row:2}
 .shelf{height:196px}
 .desk{grid-column:1/-1;grid-row:3;flex-direction:row;align-items:center;gap:32px;padding:22px 34px 26px;background:linear-gradient(180deg,#3a2c1f 0,#2a2017 8px,#1c1610 9px,#15110d);border:0;border-top:1px solid rgba(255,220,170,.18);backdrop-filter:none;box-shadow:0 -18px 30px -12px rgba(0,0,0,.6)}
 .desk h1{font-size:30px;max-width:9ch;color:#f1e3c2;flex:none}
 .desk .lede,.desk .count{display:none}
 .desk .search{flex:1;max-width:620px}
 .desk .quick{margin:0;flex-wrap:nowrap}.desk .quick>*:nth-child(n+4){display:none}
 .desk .quick .qk,.desk .quick button{color:#f1e3c2;border-color:rgba(230,197,122,.3)}`,
 js:()=>{}}};
(async()=>{const b=await chromium.launch();
for(const [k,v] of Object.entries(V))for(const sc of ['dark','light']){if(sc==='light'&&k!=='cartela'&&k!=='actual')continue;
 const c=await b.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1.5,colorScheme:sc}),p=await c.newPage();
 await p.goto(B,{waitUntil:'networkidle'});await p.evaluate(v.js);if(v.css)await p.addStyleTag({content:v.css});
 await p.evaluate(()=>dispatchEvent(new Event('resize')));await p.waitForTimeout(1600);
 await p.screenshot({path:O+k+'-'+sc+'.jpg',type:'jpeg',quality:80});await c.close()}
await b.close()})();
