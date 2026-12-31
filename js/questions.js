/**
 * Preguntas de predicción: datos puros. Cada una se hace ANTES de ejecutar
 * el paso `at`, para que la persona se juegue por una respuesta y después
 * vea en el grafo si acertó.
 *
 * Cada opción es {t, ok} o {t, why}. `why` explica el error de esa opción
 * en particular; la explicación de la correcta ya está en el paso.
 */
(function (root) {
'use strict';
const G=root.GitSim||require('./scenarios.js');

const QUESTIONS={
  basics:[
    {at:1, q:`¿Qué cambia con |git add login.py|?`, a:[
      {t:`Se crea un commit con el cambio`, why:`Preparar no es guardar: el commit recién lo crea |git commit|.`},
      {t:`El cambio pasa a staging, sin commit`, ok:true},
      {t:`El cambio se sube a GitHub`, why:`|git add| es local. A GitHub solo llega lo que pusheás.`}]},
    {at:4, q:`|main| y |feature| apuntan a C2 y estás en |feature|. Si hacés un commit, ¿qué rama avanza?`, a:[
      {t:`Solo |feature|`, ok:true},
      {t:`Las dos, porque están en el mismo commit`, why:`Compartir commit no las ata: avanza solo la rama donde está |HEAD|.`},
      {t:`Ninguna hasta hacer |git push|`, why:`|push| publica en GitHub. Tu rama local avanza en el momento del commit.`}]},
  ],
  ff:[
    {at:1, q:`|main| está en C2 y |feature| en C4. ¿Dónde queda |main| después de |git merge feature|?`, a:[
      {t:`En un commit nuevo con dos padres`, why:`Eso pasa cuando las dos ramas avanzaron. Acá |main| no tiene nada propio para combinar.`},
      {t:`En copias de C3 y C4 con otro SHA`, why:`Copiar commits es lo que hace un rebase. El merge no toca los que ya existen.`},
      {t:`En C4, el mismo commit que |feature|`, ok:true}]},
  ],
  merge:[
    {at:1, q:`¿Qué pasa con C3 y C4 al hacer |git merge feature|?`, a:[
      {t:`Siguen igual y un commit nuevo une las ramas`, ok:true},
      {t:`Se copian a |main| con otro SHA`, why:`Eso es un rebase. El merge conserva los commits originales y sus SHAs.`},
      {t:`Se comprimen en un solo commit`, why:`Eso es un squash. El merge común deja cada commit como estaba.`}]},
  ],
  'pull-merge':[
    {at:1, q:`Ana ya pusheó C3 y vos no lo tenés. ¿Qué pasa con tu |git push|?`, a:[
      {t:`GitHub combina C3 y C4 por vos`, why:`Un push nunca integra: GitHub solo acepta que la rama avance. La integración la hacés vos.`},
      {t:`GitHub lo rechaza`, ok:true},
      {t:`Tu C4 reemplaza a C3`, why:`Eso solo pasaría con |--force|. El push común no borra trabajo ajeno.`}]},
  ],
  revert:[
    {at:2, q:`C3 ya estaba en GitHub y lo revertiste. ¿Cómo tiene que ser el push?`, a:[
      {t:`Con |--force|, porque deshiciste un commit`, why:`El force hace falta cuando reescribís historia. Revert no quitó nada: C3 sigue ahí.`},
      {t:`No hace falta, revert ya cambió GitHub`, why:`Revert creó R1 en tu repo. GitHub no lo ve hasta que pusheás.`},
      {t:`Normal, sin |--force|`, ok:true}]},
  ],
  'pr-merge':[
    {at:1, q:`Mergeás el PR con el botón de GitHub. ¿Qué pasa con tu |main| local?`, a:[
      {t:`Avanza en el momento`, why:`Tu repo no se entera de lo que pasa en GitHub hasta que hacés |fetch| o |pull|.`},
      {t:`Sigue en C5 hasta que hagas |git pull|`, ok:true},
      {t:`Queda en conflicto con GitHub`, why:`No tiene commits propios: solo está atrasada, y un |git pull| la adelanta.`}]},
  ],
  rebase:[
    {at:2, q:`Rebaseás |feature| sobre |main|. ¿Qué pasa con C3 y C4?`, a:[
      {t:`Se mueven: los mismos commits, en otro lugar`, why:`Un commit no se puede mover: su SHA depende de su padre. Con otro padre, es otro commit.`},
      {t:`Se crean copias con otro SHA encima de C5`, ok:true},
      {t:`Quedan igual y aparece un merge commit`, why:`Eso hace |git merge|. El rebase no une ramas: re-aplica commits.`}]},
  ],
  'pull-rebase':[
    {at:2, q:`GitHub tiene C3 y vos tenés C4 sin pushear. ¿Cómo queda la historia con |git pull --rebase|?`, a:[
      {t:`Primero C3 y después lo tuyo`, ok:true},
      {t:`Primero lo tuyo y después C3`, why:`Es al revés: tu trabajo se re-aplica encima de lo que ya está en GitHub. C3 no cambia.`},
      {t:`C3 y C4 unidos por un merge commit`, why:`Eso hace |git pull --no-rebase|.`}]},
    {at:3, q:`C4 cambió de SHA con el rebase. ¿Necesitás |--force| para pushear?`, a:[
      {t:`Sí, después de un rebase siempre hay que forzar`, why:`Solo si los commits originales ya estaban en GitHub. C4 nunca salió de tu máquina.`},
      {t:`Sí, porque hay que reemplazar C3`, why:`C3 no se toca: C4' se apoya encima, así que la rama solo avanza.`},
      {t:`No, porque GitHub nunca recibió C4`, ok:true}]},
  ],
  squash:[
    {at:1, q:`¿Qué deja |git merge --squash feature|?`, a:[
      {t:`Los cambios en staging, sin commit`, ok:true},
      {t:`Un commit nuevo en |main|`, why:`Squash prepara los cambios y se detiene. El commit lo hacés vos.`},
      {t:`Un merge commit con dos padres`, why:`Squash no registra la relación con la rama: no hay segundo padre.`}]},
    {at:3, q:`S1 ya tiene todos los cambios de |feature|. ¿Qué hace |git branch -d feature|?`, a:[
      {t:`La borra: los cambios ya están en |main|`, why:`Git no compara contenidos. Mira si C4 es ancestro de |main|, y no lo es.`},
      {t:`Se niega a borrarla`, ok:true},
      {t:`La borra y deja huérfanos C3 y C4`, why:`Eso hace |-D|. |-d| está justamente para evitarlo.`}]},
  ],
  'pr-squash':[
    {at:2, q:`Borrás la rama del PR en GitHub. ¿Qué pasa con tu |feature| local?`, a:[
      {t:`Se borra también`, why:`GitHub no puede tocar tu repo. Las ramas locales las borrás vos.`},
      {t:`Pasa a apuntar a S1`, why:`Nada mueve tu rama desde afuera: S1 está en |main|.`},
      {t:`Sigue intacta en C4`, ok:true}]},
  ],
  'pr-rebase':[
    {at:1, q:`Usás «Rebase and merge». ¿Los commits que llegan a |main| son los que revisaste en el PR?`, a:[
      {t:`No, son copias con otro SHA`, ok:true},
      {t:`Sí, son C3 y C4`, why:`Al apoyarse en C5 cambia el padre, y con él cambia el SHA.`},
      {t:`Solo C4 cambia, por ser el último`, why:`Cada commit incluye el SHA de su padre: si cambia C3, cambia también C4.`}]},
  ],
  cherry:[
    {at:2, q:`Copiaste C3 a |main|. Semanas después mergeás |feature|. ¿Cuántos commits de ese fix quedan en la historia?`, a:[
      {t:`Uno: Git reconoce que es el mismo cambio`, why:`Para Git son commits distintos, porque tienen otro SHA. El merge conserva los dos.`},
      {t:`Dos: C3 y C3'`, ok:true},
      {t:`Ninguno: se anulan entre sí`, why:`El mismo cambio en los dos lados no se cancela: el fix queda aplicado una vez.`}]},
  ],
  'rebase-noff':[
    {at:4, q:`|main| podría avanzar en línea recta hasta C4'. ¿Qué hace |git merge --no-ff feature|?`, a:[
      {t:`Adelanta |main| hasta C4'`, why:`Eso haría sin la opción. |--no-ff| significa «sin fast-forward».`},
      {t:`Se niega, porque no hay nada que unir`, why:`La que puede negarse es |--ff-only|, cuando las ramas divergieron.`},
      {t:`Crea un merge commit igual`, ok:true}]},
  ],
  reset:[
    {at:1, q:`¿Dónde quedan los cambios de C4 después de |git reset --soft HEAD~1|?`, a:[
      {t:`En staging, listos para commitear`, ok:true},
      {t:`En el working directory, sin preparar`, why:`Eso hace |--mixed|. |--soft| solo mueve la rama: lo preparado sigue preparado.`},
      {t:`En ningún lado: se descartan`, why:`Eso hace |--hard|. |--soft| es el modo más conservador.`}]},
    {at:3, q:`Ahora sin opción: |git reset HEAD~1|. ¿Dónde quedan los cambios de C4?`, a:[
      {t:`En staging`, why:`Eso hace |--soft|. Sin opción, Git usa |--mixed|, que vacía el staging.`},
      {t:`En el working directory`, ok:true},
      {t:`En ningún lado: se descartan`, why:`Git no descarta tus archivos si no se lo pedís con |--hard|.`}]},
    {at:5, q:`¿Qué se pierde para siempre con |git reset --hard HEAD~1|?`, a:[
      {t:`C4 y lo que no habías commiteado`, why:`C4 queda huérfano, pero sigue en tu repo un tiempo: lo recuperás con |git reflog|.`},
      {t:`Nada: |git reflog| recupera todo`, why:`|reflog| registra commits. Lo que nunca commiteaste no está ahí.`},
      {t:`Solo lo que no habías commiteado`, ok:true}]},
  ],
  force:[
    {at:4, q:`¿Qué pasa con C6, el commit de Ana, si hacés |git push --force|?`, a:[
      {t:`GitHub lo integra antes de sobrescribir`, why:`|--force| no integra nada: reemplaza lo que hay por lo tuyo.`},
      {t:`Queda fuera de todas las ramas de GitHub`, ok:true},
      {t:`Nada: GitHub rechaza el push`, why:`Esa comprobación la hace |--force-with-lease|. |--force| la saltea.`}]},
  ],
  lease:[
    {at:3, q:`Ana movió |feature| a C6 en GitHub y no te enteraste. ¿Qué hace |git push --force-with-lease|?`, a:[
      {t:`Se rechaza y C6 queda a salvo`, ok:true},
      {t:`Sobrescribe y se pierde C6`, why:`Eso haría |--force|. El lease comprueba antes que el remoto siga donde lo viste.`},
      {t:`Integra C6 y después pushea`, why:`Un push nunca integra. Si algo cambió, frena y te deja decidir.`}]},
    {at:4, q:`Hacés |git fetch|. Si repetís |--force-with-lease| sin integrar C6, ¿te protege?`, a:[
      {t:`Sí, porque C6 sigue sin estar en tu rama`, why:`El lease no mira qué integraste, solo si el remoto está donde lo viste. Después del fetch, lo viste en C6.`},
      {t:`No, porque ahora C6 cuenta como visto`, ok:true},
      {t:`No, porque el lease sirve una sola vez`, why:`No se gasta: compara en cada push. Lo que cambió es tu última foto del remoto.`}]},
  ],
};

const questionKey=(id,at)=>`${id}/${at}`;
/** La pregunta que corresponde hacer antes de ejecutar el paso `at`, o null. */
const questionBefore=(id,at)=>(QUESTIONS[id]||[]).find(q=>q.at===at)||null;
/** Un escenario está practicado cuando acertaste todas sus predicciones. @param {Set<string>} hits claves acertadas */
const isPracticed=(id,hits)=>!!QUESTIONS[id]&&QUESTIONS[id].every(q=>hits.has(questionKey(id,q.at)));

Object.assign(G,{QUESTIONS,questionKey,questionBefore,isPracticed});
if(typeof module!=='undefined'&&module.exports)module.exports=G;
})(typeof globalThis!=='undefined'?globalThis:this);
