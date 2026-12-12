/* Catálogo público: los archivos se publican desde la carpeta materiales/ del repositorio. */
const LEX_MATERIALS_OWNER='cuentautmach-svg';
const LEX_MATERIALS_REPO='lex-studium';
let lexMaterials=[];
let lexMaterialsLoaded=false;
const lexMaterialTypes=/\.(pdf|docx?|pptx?|xlsx?|odt|ods|txt|md|png|jpe?g|webp|zip|epub)$/i;
function lexSwitchShelf(which){ openLibrary(which); }
function lexNiceFileName(path){
  return path.split('/').pop().replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').trim();
}
function lexFileURL(path){
  return 'https://'+LEX_MATERIALS_OWNER+'.github.io/'+LEX_MATERIALS_REPO+'/'+path.split('/').map(encodeURIComponent).join('/');
}
function lexFileSize(n){
  if(n<1024)return n+' B';
  if(n<1024*1024)return (n/1024).toFixed(1)+' KB';
  return (n/(1024*1024)).toFixed(1)+' MB';
}
function lexRenderDocuments(){
  const box=document.getElementById('lexDocsGrid'),status=document.getElementById('lexDocsStatus');
  if(!box||!status)return;
  if(!lexMaterialsLoaded)return;
  const q=document.getElementById('lexDocsSearch').value.toLocaleLowerCase('es');
  const filtered=lexMaterials.filter(x=>x.path.toLocaleLowerCase('es').includes(q)||lexNiceFileName(x.path).toLocaleLowerCase('es').includes(q));
  status.textContent=filtered.length+' archivo'+(filtered.length===1?' disponible':'s disponibles')+' para ver y descargar.';
  if(!filtered.length){
    box.innerHTML='<div class="lex-docs-empty"><strong>'+(q?'No encontramos archivos con esa búsqueda.':'Todavía no hay archivos compartidos.')+'</strong>'+(q?'Prueba otra palabra.':'La administración puede cargar el primer documento desde el botón de GitHub que aparece abajo.')+'</div>';
    return;
  }
  box.innerHTML=filtered.map(x=>{
    const extension=x.path.split('.').pop().toUpperCase();
    const url=lexFileURL(x.path);
    const folder=x.path.split('/').slice(1,-1).join(' / ')||'Material general';
    const filename=x.path.split('/').pop();
    const name=esc(lexNiceFileName(x.path));
    return '<article class="lex-doc">'+
      '<div class="lex-doc-text"><h3 class="lex-doc-name">'+name+'</h3>'+
      '<p class="lex-doc-context">'+esc(extension)+' · '+lexFileSize(x.size)+' · '+esc(folder)+'</p></div>'+
      '<div class="lex-doc-actions"><a class="lex-button" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" aria-label="Ver '+name+'">Ver<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M7 17 17 7M8 7h9v9"/></svg></a><a class="lex-button primary" href="'+esc(url)+'" download="'+esc(filename)+'" aria-label="Descargar '+name+'">Descargar<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/></svg></a></div>'+
      '</article>';
  }).join('');
}
async function lexLoadDocuments(force){
  if(lexMaterialsLoaded&&!force){lexRenderDocuments();return}
  const status=document.getElementById('lexDocsStatus'),box=document.getElementById('lexDocsGrid');
  if(!status||!box)return;
  status.textContent='Consultando los archivos compartidos en GitHub…';box.innerHTML='';
  try{
    const api='https://api.github.com/repos/'+LEX_MATERIALS_OWNER+'/'+LEX_MATERIALS_REPO+'/git/trees/main?recursive=1';
    const response=await fetch(api,{headers:{Accept:'application/vnd.github+json'}});
    if(!response.ok)throw new Error('GitHub respondió '+response.status);
    const data=await response.json();
    if(!Array.isArray(data.tree))throw new Error('Listado no disponible');
    lexMaterials=data.tree.filter(x=>x.type==='blob'&&x.path.startsWith('materiales/')&&lexMaterialTypes.test(x.path)&&!/^(_|README\.)/i.test(x.path.split('/').pop()));
    lexMaterials.sort((a,b)=>a.path.localeCompare(b.path,'es',{sensitivity:'base'}));
    lexMaterialsLoaded=true;
    lexRenderDocuments();
    if(data.truncated)status.textContent+=' Algunos elementos pueden faltar porque el repositorio es muy grande.';
  }catch(err){
    lexMaterialsLoaded=false;
    status.textContent='Ahora no se pudo consultar el catálogo ('+err.message+'). Puedes reintentar.';
    box.innerHTML='<div class="lex-docs-empty">También puedes consultar los documentos directamente en <a href="https://github.com/'+LEX_MATERIALS_OWNER+'/'+LEX_MATERIALS_REPO+'/tree/main/materiales" target="_blank" rel="noopener noreferrer">la carpeta de materiales en GitHub</a>.</div>';
  }
}
