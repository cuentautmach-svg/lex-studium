/* Páginas secundarias: aplica el tema elegido en la biblioteca (lexv2.theme) */
try{const t=JSON.parse(localStorage.getItem('lexv2.theme'));if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}

/* Lector: el tema de lectura elegido (papel, sepia, noche) se aplica antes de pintar */
if(/lector\.html$/.test(location.pathname))try{const p=JSON.parse(localStorage.getItem('lexv2.lectorpref'));if(p&&['papel','sepia','noche'].includes(p.tema))document.documentElement.dataset.lectura=p.tema}catch(e){}
