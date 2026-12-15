/* Lex Studium · cómo se nombra cada parte de una norma (artículos y disposiciones): igual en el lector, en las citas y en Mi espacio */
export const ZL={dg:'Disposición general',dt:'Disposición transitoria',dr:'Disposición reformatoria',dd:'Disposición derogatoria',df:'Disposición final'};
export const cuerpo=p=>!p.zona||p.zona==='cuerpo';
/* disposición única («Disposición final»), sin número propio */
export const solo=p=>!cuerpo(p)&&p.zona!=='rt'&&!/^[a-z]{2}-\d+$/.test(p.id);
const ord=p=>p.num.toLowerCase();
export const lab=p=>cuerpo(p)?`Art. ${p.num}`:p.zona==='rt'?`Régimen de transición, art. ${p.num}`:solo(p)?(p.et||p.num):`${ZL[p.zona]} ${ord(p)}`;
export const corto=p=>cuerpo(p)||p.zona==='rt'?`Art. ${p.num}`:lab(p);
export const enCita=p=>cuerpo(p)?`art. ${p.num}`:p.zona==='rt'?`Régimen de Transición, art. ${p.num}`:lab(p).toLowerCase();
/* solo con el identificador, cuando no se tiene el texto de la norma (Mi espacio) */
export const etiquetaId=pid=>{const m=/^(art|rt|dt|dg|dr|dd|df)-(\d+)$/.exec(pid);if(!m)return pid==='dd'?ZL.dd:pid==='df'?ZL.df:pid;
 return m[1]==='art'?`Art. ${m[2]}`:m[1]==='rt'?`Régimen de transición, art. ${m[2]}`:`${ZL[m[1]]} ${m[2]}`};
