const {chromium,devices}=require('playwright');const B='http://127.0.0.1:4174/',O=process.argv[2]+'/';
const LOMOS=`.sp .lb:not(:has(+ .ab)){display:none}
.sp .tt{white-space:normal;text-overflow:clip;font-size:11px;line-height:1.04;max-width:calc(var(--w) - 8px);text-align:center;text-wrap:balance}`;
(async()=>{const b=await chromium.launch();
// 1) lomos antes / después
for(const [k,css] of [['lomos-antes',''],['lomos-despues',LOMOS]]){const c=await b.newContext({viewport:{width:1440,height:900},deviceScaleFactor:2,colorScheme:'dark'}),p=await c.newPage();await p.goto(B,{waitUntil:'networkidle'});if(css)await p.addStyleTag({content:css});await p.waitForTimeout(1400);
 await p.screenshot({path:O+k+'.jpg',type:'jpeg',quality:80,clip:{x:957,y:130,width:430,height:490}});await c.close()}
// 2) ficha con estado del texto y cómo citar (datos reales del catálogo)
{const c=await b.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1.5,colorScheme:'dark'}),p=await c.newPage();await p.goto(B+'#ficha-n3',{waitUntil:'networkidle'});await p.waitForTimeout(1200);
 await p.addStyleTag({content:`.estado{display:flex;flex-wrap:wrap;gap:10px 22px;align-items:center;border:1px solid var(--glassline);border-left:3px solid var(--gold);border-radius:6px;padding:12px 16px;margin:0 0 26px;font-size:14px;background:var(--panel)}
 .estado b{font-weight:600}.cita{background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:16px 18px}.cita p{font:400 17px/1.5 Newsreader,serif;margin:6px 0 12px}.cita .row{display:flex;gap:8px;flex-wrap:wrap}.cita button{border:1px solid var(--line);background:none;border-radius:6px;padding:7px 12px;font-size:14px;color:var(--ink)}.err{margin-top:12px;font-size:14px;color:var(--mute)}.err a{color:var(--gold)}`});
 await p.evaluate(async()=>{const cat=await (await fetch('biblioteca/catalogo.json')).json();const d=cat.normas[2];
  const art=document.querySelector('#ficha .fm')||document.querySelector('#ficha article');
  const e=document.createElement('div');e.className='estado';e.innerHTML=`<span><b>Texto enlazado:</b> ${d.edition||'—'}</span><span><b>Enlace revisado:</b> ${d.review||'—'}</span><span class="bd pend">Reformas posteriores: pendiente de verificación</span>`;
  art.prepend(e);
  const s=document.createElement('section');s.id='s-cita';s.innerHTML=`<h2>Cómo citar</h2><div class="cita"><small style="color:var(--mute)">Formato de referencia (APA 7, adaptado a normas ecuatorianas)</small><p>${d.title}. Registro Oficial [Suplemento, n.º y fecha por verificar]. Texto consultado en Lex Studium; fuente: ${new URL(d.url).host}.</p><div class="row"><button>Copiar cita</button><button>Copiar enlace a esta ficha</button></div><p class="err">¿Ves un dato incorrecto? <a href="#">Reportar un error en esta ficha</a></p></div>`;
  const fuentes=document.querySelector('#s-fuentes');fuentes.after(s);document.querySelector('#ficha').scrollTop=0});
 await p.waitForTimeout(300);await p.screenshot({path:O+'ficha-estado.jpg',type:'jpeg',quality:80});
 await p.evaluate(()=>document.querySelector('#s-cita').scrollIntoView({block:'center'}));await p.waitForTimeout(300);await p.screenshot({path:O+'ficha-cita.jpg',type:'jpeg',quality:80});await c.close()}
// 3) móvil compacto
for(const [k,css] of [['movil-compacto',`@media(max-width:760px){.desk{padding:16px 16px 14px}.desk h1{font-size:26px;line-height:1.05}.count{display:none}.quick{margin-top:10px}.search input{padding:9px 0}.hall{padding-top:8px}.cornice{height:14px}.lamp{display:none}}`+LOMOS]]){const c=await b.newContext({...devices['iPhone 13'],colorScheme:'dark'}),p=await c.newPage();await p.goto(B,{waitUntil:'networkidle'});await p.addStyleTag({content:css});await p.evaluate(()=>dispatchEvent(new Event('resize')));await p.waitForTimeout(1500);await p.screenshot({path:O+k+'.jpg',type:'jpeg',quality:78});await c.close()}
await b.close()})();
