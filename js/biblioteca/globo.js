/* Lex Studium · globo de la Sala internacional
   Proyección ortográfica dibujada en <canvas>, con arcos desde Quito hasta la sede de cada organismo.
   Movimiento ambiental, sin giro completo:
   - vaivén lento cuyo eje pasa por Quito: Ecuador queda quieto y el resto del globo oscila a su alrededor;
   - leve respiración de profundidad y halo con paralaje;
   - pulso dorado sobre Quito y partículas que recorren los arcos;
   - en computadora, el globo se inclina un poco hacia el cursor y el organismo señalado se ilumina.
   Cada punto se proyecta desde su latitud y longitud en cada fotograma: las conexiones conservan su geografía.
   Solo hay fotogramas mientras el globo está a la vista, la pestaña es visible y no se pide movimiento reducido.
   Se carga bajo demanda (import dinámico) la primera vez que se abre la Sala internacional. */

const RAD=Math.PI/180;
const LAT0=18*RAD,LON0=-38*RAD;            /* centro de la vista: el Atlántico, entre América y Europa */
const QUITO=[-0.18,-78.47];
const ORO='#e6c57a',FONDO='#080c18',RED='#2a3a6a',LINEA_ECUADOR='#3d528f',TEXTO='#e9ecf5';
/* sedes y colocación de las etiquetas: lado y desplazamiento vertical (normal y cuando el borde obliga a correrla) */
const SEDES=[
 {org:'ONU',ciudad:'Nueva York',lat:40.75,lon:-73.97,lado:-1,dy:-6,dyJunto:-11},
 {org:'OEA',ciudad:'Washington',lat:38.9,lon:-77.04,lado:-1,dy:12,dyJunto:19},
 {org:'OIT',ciudad:'Ginebra',lat:46.2,lon:6.14,lado:1,dy:10,dyJunto:10},
 {org:'HCCH',ciudad:'La Haya',lat:52.08,lon:4.3,lado:1,dy:-8,dyJunto:-8},
 {org:'CAN',ciudad:'Lima',lat:-12.05,lon:-77.04,lado:-1,dy:4,dyJunto:4}];
/* amplitudes, en grados y segundos: sutiles a propósito */
const VAIVEN=4.5,T_VAIVEN=26,CABECEO=1.6,T_CABECEO=37,RESPIRO=.01,T_RESPIRO=19,GIRO_CURSOR=5,CABECEO_CURSOR=3.5;

/* latitud y longitud → coordenadas de la vista base (x a la derecha, y hacia arriba, z hacia quien mira) */
function base(la,lo){const f=la*RAD,l=lo*RAD-LON0,cf=Math.cos(f),gx=cf*Math.cos(l),gy=cf*Math.sin(l),gz=Math.sin(f);
 return[gy,Math.cos(LAT0)*gz-Math.sin(LAT0)*gx,Math.sin(LAT0)*gz+Math.cos(LAT0)*gx]}
const mul=(A,B)=>{const C=new Array(9);for(let i=0;i<3;i++)for(let j=0;j<3;j++)C[i*3+j]=A[i*3]*B[j]+A[i*3+1]*B[3+j]+A[i*3+2]*B[6+j];return C};
const rot=([x,y,z],a)=>{const c=Math.cos(a),s=Math.sin(a),t=1-c;
 return[t*x*x+c,t*x*y-s*z,t*x*z+s*y, t*x*y+s*z,t*y*y+c,t*y*z-s*x, t*x*z-s*y,t*y*z+s*x,t*z*z+c]};
/* arco de círculo máximo entre dos puntos, en n tramos */
function slerp(a,b,n){const A=base(...a),B=base(...b),om=Math.acos(Math.min(1,A[0]*B[0]+A[1]*B[1]+A[2]*B[2])),s=Math.sin(om)||1,out=new Float32Array((n+1)*3);
 for(let k=0;k<=n;k++){const t=k/n,k1=Math.sin((1-t)*om)/s,k2=Math.sin(t*om)/s;for(let c=0;c<3;c++)out[k*3+c]=k1*A[c]+k2*B[c]}return out}
function linea(pts){const out=new Float32Array(pts.length*3);pts.forEach((p,k)=>out.set(base(...p),k*3));return out}
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const suave=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
const salida=t=>1-Math.pow(1-t,3);
const acotar=(v,a,b)=>v<a?a:v>b?b:v;

/* retícula: meridianos cada 15° y paralelos cada 15°, en coordenadas de la vista base, calculada una sola vez */
const MERIDIANOS=[],PARALELOS=[];let ECUADOR_L=null;
for(let lo=-180;lo<180;lo+=15){const p=[];for(let la=-90;la<=90;la+=4)p.push([la,lo]);MERIDIANOS.push(linea(p))}
for(let la=-75;la<=75;la+=15){const p=[];for(let lo=-180;lo<=180;lo+=4)p.push([la,lo]);(la===0?(ECUADOR_L=linea(p)):PARALELOS.push(linea(p)))}
const N_ARCO=25,ARCOS=SEDES.map(s=>slerp(QUITO,[s.lat,s.lon],N_ARCO));
const VQ=base(...QUITO);                    /* eje del vaivén: pasa por Quito */

function brillo(rgbc,tam){const c=document.createElement('canvas');c.width=c.height=tam;const g=c.getContext('2d'),r=tam/2,gr=g.createRadialGradient(r,r,0,r,r,r);
 const [R,G,B]=rgbc;gr.addColorStop(0,`rgba(${R},${G},${B},1)`);gr.addColorStop(.3,`rgba(${R},${G},${B},.38)`);gr.addColorStop(1,`rgba(${R},${G},${B},0)`);g.fillStyle=gr;g.fillRect(0,0,tam,tam);return c}

export function montarGlobo(box,{colores,reducido=()=>false,fino=false}){
 /* dos capas: la base (esfera, retícula, arcos, sedes y etiquetas) cambia muy despacio y se redibuja a 15 cuadros por segundo,
    salvo durante la entrada o la interacción; los efectos (partículas y pulso) van a 60 y solo se borran las zonas que ocupan */
 const cv=document.createElement('canvas'),fx=document.createElement('canvas');
 for(const c of [cv,fx])c.setAttribute('aria-hidden','true');box.replaceChildren(cv,fx);
 const ctx=cv.getContext('2d'),fxc=fx.getContext('2d');if(!ctx||!fxc)return null;
 const n=SEDES.length,hl=new Float32Array(n),llegada=new Float32Array(n).fill(-1);
 const sprites=SEDES.map(s=>brillo(rgb(colores[s.org].punto),48)),spriteOro=brillo(rgb(ORO),64);
 const pos=SEDES.map(()=>({x:0,y:0})),cajas=SEDES.map(()=>({x0:0,y0:0,x1:0,y1:0})),xy=ARCOS.map(()=>new Float32Array((N_ARCO+1)*2)),largo=ARCOS.map(()=>new Float32Array(N_ARCO+1));
 let W=0,H=0,R0=0,cx=0,cy=0,dpr=1,fondo=null,fuente='',etq=[],etqQuito=null,junto=SEDES.map(()=>false),q=[0,0];
 let raf=0,ult=0,reloj=0,visto=false,lleno=false,pendiente=true,ent0=null,anim=false,ultBase=-1,forzar=true,sucio=[];
 let giro=0,cabeceo=0,giroObj=0,cabeceoObj=0,sobre=null,fijado=null,costo=0,lento=0,cuadros=0,ligero=false,impar=false;
 const snap=v=>Math.round(v*dpr)/dpr;
 /* el organismo iluminado queda a la vista en data-resaltado (para estilos o pruebas) */
 let ultRes=null;const marcarRes=()=>{const o=sobre??fijado;if(o!==ultRes){ultRes=o;if(o)box.dataset.resaltado=o;else delete box.dataset.resaltado}forzar=true;pedir()};

 function cacheFondo(){const m=Math.ceil(R0+2),c=document.createElement('canvas');c.width=c.height=Math.ceil(2*m*dpr);const g=c.getContext('2d');g.scale(dpr,dpr);
  const gr=g.createRadialGradient(m-.24*R0,m-.36*R0,0,m-.24*R0,m-.36*R0,1.5*R0);gr.addColorStop(0,'#1c2b55');gr.addColorStop(1,'#070b18');
  g.beginPath();g.arc(m,m,R0,0,2*Math.PI);g.fillStyle=gr;g.fill();g.strokeStyle=RED;g.lineWidth=1;g.stroke();fondo={c,m}}
 /* cada etiqueta se rasteriza una vez (contorno oscuro y texto) y luego solo se copia, alineada al píxel para que se lea nítida */
 function etiqueta(txt){ctx.font=fuente;const m=ctx.measureText(txt),as=Math.ceil(m.fontBoundingBoxAscent||13),de=Math.ceil(m.fontBoundingBoxDescent||4),pad=3;
  const c=document.createElement('canvas');c.width=Math.ceil((m.width+2*pad)*dpr);c.height=Math.ceil((as+de+2*pad)*dpr);const g=c.getContext('2d');g.scale(dpr,dpr);
  g.font=fuente;g.lineJoin='round';g.lineWidth=4;g.strokeStyle=FONDO;g.fillStyle=TEXTO;g.strokeText(txt,pad,pad+as);g.fillText(txt,pad,pad+as);
  return{c,w:m.width,ox:pad,oy:pad+as,cw:c.width/dpr,ch:c.height/dpr}}
 function medirTextos(){fuente=`600 ${W<340?12:13}px Archivo, system-ui, sans-serif`;
  etq=SEDES.map(s=>etiqueta(`${s.org} · ${s.ciudad}`));etqQuito=etiqueta('Quito');
  /* con el globo en reposo: si una etiqueta no cabe junto a su punto, se corre y se aparta en vertical (decisión fija, sin saltos) */
  proyectarArcos([1,0,0,0,1,0,0,0,1],R0);junto=SEDES.map((s,i)=>s.lado<0?xEtiqueta(i)-etq[i].w<4:xEtiqueta(i)+etq[i].w>W-4);forzar=true}
 function medir(){const w=box.clientWidth,h=box.clientHeight;if(!w||!h)return false;
  if(w===W&&h===H&&dpr===Math.min(devicePixelRatio||1,2))return true;
  W=w;H=h;dpr=Math.min(devicePixelRatio||1,2);for(const c of [cv,fx]){c.width=Math.round(W*dpr);c.height=Math.round(H*dpr)}sucio=[];
  R0=Math.min(W*.42,H*.46);cx=W/2;cy=H/2;cacheFondo();medirTextos();return true}

 /* proyección con recorte en el borde del disco: los extremos de las líneas no saltan al girar */
 function trazar(pl,M,R){let px=0,py=0,pz=0,pv=false;
  for(let k=0;k<pl.length;k+=3){const x=pl[k],y=pl[k+1],z=pl[k+2],X=M[0]*x+M[1]*y+M[2]*z,Y=M[3]*x+M[4]*y+M[5]*z,Z=M[6]*x+M[7]*y+M[8]*z,v=Z>0;
   if(k&&v!==pv){const t=pz/(pz-Z);let lx=px+(X-px)*t,ly=py+(Y-py)*t;const d=Math.hypot(lx,ly)||1;lx/=d;ly/=d;
    if(v){ctx.moveTo(cx+R*lx,cy-R*ly);ctx.lineTo(cx+R*X,cy-R*Y)}else ctx.lineTo(cx+R*lx,cy-R*ly)}
   else if(v){if(k&&pv)ctx.lineTo(cx+R*X,cy-R*Y);else ctx.moveTo(cx+R*X,cy-R*Y)}
   px=X;py=Y;pz=Z;pv=v}}
 /* arcos elevados sobre la superficie (elevación radial en pantalla, como el diseño original) */
 function proyectarArcos(M,R){for(let i=0;i<n;i++){const a=ARCOS[i],o=xy[i],L=largo[i];
  for(let k=0;k<=N_ARCO;k++){const x=a[k*3],y=a[k*3+1],z=a[k*3+2],sx=cx+R*(M[0]*x+M[1]*y+M[2]*z),sy=cy-R*(M[3]*x+M[4]*y+M[5]*z);
   const dx=sx-cx,dy=sy-cy,dd=Math.hypot(dx,dy)||1,lift=Math.sin(k/N_ARCO*Math.PI)*R0*.1;o[k*2]=sx+dx/dd*lift;o[k*2+1]=sy+dy/dd*lift;
   L[k]=k?L[k-1]+Math.hypot(o[k*2]-o[k*2-2],o[k*2+1]-o[k*2-1]):0}
  pos[i].x=o[N_ARCO*2];pos[i].y=o[N_ARCO*2+1]}q=[xy[0][0],xy[0][1]]}
 function xEtiqueta(i){const s=SEDES[i];
  /* ONU y OEA comparten esquina: ambas etiquetas se alinean a la izquierda del par de puntos */
  const x0=s.org==='ONU'||s.org==='OEA'?Math.min(pos[0].x,pos[1].x):pos[i].x;return s.lado<0?x0-11:x0+10}
 function punto(o,L,s){/* punto a la fracción s del largo del arco */const T=L[N_ARCO]*s;let k=1;while(k<N_ARCO&&L[k]<T)k++;
  const t=(T-L[k-1])/((L[k]-L[k-1])||1);return[o[k*2-2]+(o[k*2]-o[k*2-2])*t,o[k*2-1]+(o[k*2+1]-o[k*2-1])*t]}

 const quieto=()=>reducido();
 function progreso(i){if(quieto())return 1;if(ent0===null)return 0;return acotar((reloj-ent0-.25-.18*i)/1.5,0,1)}
 const FIN_ENTRADA=.25+.18*(SEDES.length-1)+1.5+1;

 function dibujarBase(){const mov=!quieto(),t=mov?reloj:0;ultBase=reloj;forzar=false;
  const sway=mov?VAIVEN*RAD*Math.sin(2*Math.PI*t/T_VAIVEN):0,pitchA=mov?CABECEO*RAD*Math.sin(2*Math.PI*t/T_CABECEO+1.3):0;
  const esc=mov?1+RESPIRO*Math.sin(2*Math.PI*t/T_RESPIRO+.7):1,R=R0*esc;
  const M=mul(rot([0,1,0],giro*RAD),mul(rot([1,0,0],pitchA+cabeceo*RAD),rot(VQ,sway)));
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
  /* halo con paralaje: se corre al revés que la inclinación, como un plano más lejano */
  ctx.globalAlpha=.06;ctx.fillStyle='#4f8cff';ctx.beginPath();ctx.arc(cx-giro*1.1,cy+cabeceo*1.1,(R0+26)*(1+(esc-1)*.5),0,2*Math.PI);ctx.fill();ctx.globalAlpha=1;
  const m=fondo.m*esc;ctx.drawImage(fondo.c,cx-m,cy-m,2*m,2*m);
  ctx.lineCap='round';ctx.lineJoin='round';
  ctx.beginPath();for(const l of MERIDIANOS)trazar(l,M,R);for(const l of PARALELOS)trazar(l,M,R);ctx.strokeStyle=RED;ctx.lineWidth=.8;ctx.stroke();
  ctx.beginPath();trazar(ECUADOR_L,M,R);ctx.strokeStyle=LINEA_ECUADOR;ctx.lineWidth=1.2;ctx.stroke();
  proyectarArcos(M,R);
  let D=0;for(let i=0;i<n;i++)D=Math.max(D,hl[i]);
  /* arcos: aparición progresiva y luz suave del organismo señalado, que se dibuja encima */
  const orden=[...Array(n).keys()].sort((a,b)=>hl[a]-hl[b]);
  for(const i of orden){const p=progreso(i);if(p<=0)continue;const o=xy[i],L=largo[i],T=L[N_ARCO]*p,h=hl[i],dim=Math.max(0,D-h);
   ctx.beginPath();ctx.moveTo(o[0],o[1]);for(let k=1;k<=N_ARCO;k++){if(L[k]>=T){const [ex,ey]=punto(o,L,p);ctx.lineTo(ex,ey);break}ctx.lineTo(o[k*2],o[k*2+1])}
   const col=colores[SEDES[i].org].arco;
   if(h>.01){ctx.globalAlpha=.22*h;ctx.strokeStyle=col;ctx.lineWidth=6;ctx.stroke()}
   ctx.globalAlpha=.92-.5*dim+.08*h;ctx.strokeStyle=col;ctx.lineWidth=1.6+1*h;ctx.stroke();
   if(p>=1&&llegada[i]<0&&mov)llegada[i]=reloj}
  ctx.globalAlpha=1;
  /* sedes: brillo al llegar su conexión y al señalarlas */
  for(let i=0;i<n;i++){const {x,y}=pos[i],h=hl[i],dim=Math.max(0,D-h);
   const fl=llegada[i]>=0&&mov?Math.max(0,1-(reloj-llegada[i])/.9):0,g=Math.max(h*.75,fl*.6);
   if(g>.01){ctx.globalCompositeOperation='lighter';ctx.globalAlpha=g;const r=15+5*h;ctx.drawImage(sprites[i],x-r,y-r,2*r,2*r);ctx.globalCompositeOperation='source-over'}
   ctx.globalAlpha=1-.3*dim;ctx.beginPath();ctx.arc(x,y,4.5+h,0,2*Math.PI);ctx.fillStyle=colores[SEDES[i].org].punto;ctx.fill();ctx.lineWidth=2;ctx.strokeStyle=FONDO;ctx.stroke()}
  /* Quito: brillo dorado que respira despacio (el pulso que se expande va en la capa de efectos) */
  ctx.globalCompositeOperation='lighter';ctx.globalAlpha=mov?.32+.08*Math.sin(2*Math.PI*reloj/3.2):.3;ctx.drawImage(spriteOro,q[0]-20,q[1]-20,40,40);ctx.globalCompositeOperation='source-over';
  if(!mov){ctx.globalAlpha=.28;ctx.beginPath();ctx.arc(q[0],q[1],12,0,2*Math.PI);ctx.strokeStyle=ORO;ctx.lineWidth=1.4;ctx.stroke()}
  ctx.globalAlpha=1;ctx.beginPath();ctx.arc(q[0],q[1],7,0,2*Math.PI);ctx.fillStyle=ORO;ctx.fill();ctx.lineWidth=2;ctx.strokeStyle=FONDO;ctx.stroke();
  /* etiquetas: siempre legibles y dentro del recuadro */
  for(let i=0;i<n;i++){const s=SEDES[i],e=etq[i],dim=Math.max(0,D-hl[i]);let x=xEtiqueta(i);x=s.lado<0?Math.max(4+e.w,x):Math.min(W-4-e.w,x);
   const y=pos[i].y+(junto[i]?s.dyJunto:s.dy),x0=s.lado<0?x-e.w:x;cajas[i]={x0:x0-3,y0:y-13,x1:x0+e.w+3,y1:y+4};
   ctx.globalAlpha=1-.35*dim;ctx.drawImage(e.c,snap(x0-e.ox),snap(y-e.oy),e.cw,e.ch)}
  ctx.globalAlpha=1;ctx.drawImage(etqQuito.c,snap(q[0]-12-etqQuito.w-etqQuito.ox),snap(q[1]+4-etqQuito.oy),etqQuito.cw,etqQuito.ch)}

 /* efectos: se borran solo los recuadros del cuadro anterior */
 function dibujarFx(){fxc.setTransform(dpr,0,0,dpr,0,0);for(const [x,y,w,h] of sucio)fxc.clearRect(x,y,w,h);sucio=[];if(quieto())return;
  let D=0;for(let i=0;i<n;i++)D=Math.max(D,hl[i]);
  fxc.globalCompositeOperation='lighter';
  /* partículas: una por conexión, de ida y de vuelta, con estela corta */
  for(let i=0;i<n;i++){if(llegada[i]<0)continue;const per=6+.7*i,tr=3,tl=reloj-llegada[i]-.6-.55*i;if(tl<0)continue;
   const ciclo=Math.floor(tl/per),tau=tl-ciclo*per;if(tau>tr)continue;const u=suave(tau/tr),ida=ciclo%2===0;
   const a=Math.min(1,tau/.35,(tr-tau)/.5)*(1-.5*Math.max(0,D-hl[i]))*(.75+.25*hl[i]),sp=sprites[i],pasos=ligero?2:4;
   let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
   for(let k=pasos;k>=0;k--){const s=acotar(u-(ida?1:-1)*k*.018,0,1),[x,y]=punto(xy[i],largo[i],ida?s:1-s),r=(k?5.5-k*.8:7);
    fxc.globalAlpha=a*(k?.5*Math.pow(.6,k):1);fxc.drawImage(sp,x-r,y-r,2*r,2*r);x0=Math.min(x0,x-r);y0=Math.min(y0,y-r);x1=Math.max(x1,x+r);y1=Math.max(y1,y+r)}
   sucio.push([x0-2,y0-2,x1-x0+4,y1-y0+4])}
  fxc.globalCompositeOperation='source-over';
  /* pulso dorado sobre Quito */
  const f=(reloj%3.2)/3.2;fxc.globalAlpha=.55*(1-f)*(1-f);fxc.beginPath();fxc.arc(q[0],q[1],7+17*salida(f),0,2*Math.PI);fxc.strokeStyle=ORO;fxc.lineWidth=1.4;fxc.stroke();
  sucio.push([q[0]-27,q[1]-27,54,54]);fxc.globalAlpha=1}

 /* bucle: solo con el globo visible; en movimiento reducido, un cuadro por cambio */
 const activo=()=>visto&&document.visibilityState==='visible';
 const marcar=on=>{if(on!==anim){anim=on;box.dataset.anim=on?'1':'0'}};
 function cuadro(now){raf=0;if(!activo()||!medir()){ult=0;marcar(false);return}
  const dt=ult?Math.min(now-ult,50)/1000:1/60;ult=now;const mov=!quieto();
  if(mov){reloj+=dt;if(pendiente&&lleno){pendiente=false;ent0=reloj;llegada.fill(-1);forzar=true}}
  else if(pendiente&&lleno){pendiente=false;ent0=-1e9}
  const k=mov?1-Math.exp(-dt/.14):1,kc=mov?1-Math.exp(-dt/.35):1,obj=sobre??fijado;let quietos=true;
  for(let i=0;i<n;i++){const o=SEDES[i].org===obj?1:0;hl[i]+=(o-hl[i])*k;if(Math.abs(o-hl[i])>.004)quietos=false;else hl[i]=o}
  giro+=(giroObj-giro)*kc;cabeceo+=(cabeceoObj-cabeceo)*kc;if(Math.abs(giroObj-giro)+Math.abs(cabeceoObj-cabeceo)>.01)quietos=false;
  const entrando=ent0!==null&&reloj-ent0<FIN_ENTRADA;
  impar=!impar;const t0=performance.now();
  if(!mov||forzar||!quietos||entrando||reloj-ultBase>=(ligero?.1:1/15))dibujarBase();
  if(!(ligero&&impar))dibujarFx();
  /* si el equipo no da abasto (más de 6 ms de dibujo o menos de unos 45 cuadros por segundo, de media), la base pasa a
     10 cuadros por segundo y los efectos a 30 */
  const c=performance.now()-t0;costo=costo?costo*.95+c*.05:c;lento=lento?lento*.95+dt*50:dt*1000;
  if(++cuadros>90&&!ligero&&(costo>6||lento>22))ligero=true;
  if(mov||!quietos){raf=requestAnimationFrame(cuadro);marcar(mov)}else{ult=0;marcar(false)}}
 function pedir(){if(!raf&&activo())raf=requestAnimationFrame(cuadro)}
 function parar(){if(raf)cancelAnimationFrame(raf);raf=0;ult=0;marcar(false)}

 const io=new IntersectionObserver(es=>{const e=es[es.length-1];visto=e.isIntersecting;lleno=e.intersectionRatio>=.3||(visto&&e.boundingClientRect.height>innerHeight*.6);
  if(visto)pedir();else parar()},{threshold:[0,.3,.6]});io.observe(box);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')pedir();else parar()});
 new ResizeObserver(()=>{if(medir())pedir()}).observe(box);
 document.fonts?.load(`600 13px Archivo`).then(()=>{if(W){medirTextos();pedir()}}).catch(()=>{});

 /* computadora: inclinación hacia el cursor y luz sobre el organismo señalado */
 if(fino){const zona=box.parentElement||box;
  zona.addEventListener('pointermove',e=>{if(e.pointerType!=='mouse')return;const r=box.getBoundingClientRect();
   if(!quieto()){giroObj=acotar((e.clientX-r.left-r.width/2)/(r.width/2),-1,1)*GIRO_CURSOR;cabeceoObj=acotar((e.clientY-r.top-r.height/2)/(r.height/2),-1,1)*CABECEO_CURSOR}
   const x=e.clientX-r.left,y=e.clientY-r.top;let s=null;
   if(x>=0&&y>=0&&x<=r.width&&y<=r.height)for(let i=0;i<n;i++){const c=cajas[i];if(Math.hypot(x-pos[i].x,y-pos[i].y)<14||(x>=c.x0&&x<=c.x1&&y>=c.y0&&y<=c.y1)){s=SEDES[i].org;break}}
   if(s!==sobre){sobre=s;marcarRes()}else if(!quieto())pedir()},{passive:true});
  zona.addEventListener('pointerleave',()=>{giroObj=cabeceoObj=0;sobre=null;marcarRes()})}

 return{
  /* al entrar en la Sala internacional: las conexiones vuelven a trazarse cuando el globo está a la vista */
  entrar(){pendiente=true;ent0=null;llegada.fill(-1);forzar=true;pedir()},
  /* organismo resaltado desde fuera (filtro o botón señalado); null para ninguno */
  resaltar(org){sobre=org||null;marcarRes()},
  fijar(org){fijado=org||null;marcarRes()},
  refrescar(){forzar=true;if(quieto()){giro=cabeceo=giroObj=cabeceoObj=0}else if(ent0!==null&&ent0<-1e8){ent0=reloj-10;llegada.fill(reloj-10)}pedir()}}
}
