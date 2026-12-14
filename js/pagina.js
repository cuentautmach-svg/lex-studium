/* Páginas secundarias: aplica el tema elegido en la biblioteca (lexv2.theme) */
try{const t=JSON.parse(localStorage.getItem('lexv2.theme'));if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}
