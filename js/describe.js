/**
 * Traduce una foto del motor a texto. Es la alternativa accesible al SVG:
 * lo que se ve en el grafo tiene que poder leerse con un lector de pantalla.
 *
 * Sin DOM, para poder testearlo en Node.
 */
(function (root) {
'use strict';
const G=root.GitSim||require('./engine.js');

/** @returns {{refs:string, commits:string[]}} punteros en una frase, y un renglón por commit */
function describe(S){
  const reach=G.reachable(S);
  const local=Object.keys(S.branches).sort((a,b)=>(b===S.head)-(a===S.head)||a.localeCompare(b));
  const refs=[`HEAD está en ${S.head}.`,
    ...local.map(n=>`${n} apunta a ${S.branches[n]}.`),
    ...Object.keys(S.remotes).sort().map(n=>`${n} apunta a ${S.remotes[n]}.`)].join(' ');
  const commits=Object.values(S.commits).sort((a,b)=>a.seq-b.seq).map(c=>{
    const who=c.author==='vos'?'':`, de ${c.author}`;
    const from=!c.parents.length?'Commit inicial.':c.parents.length===1?`Padre: ${c.parents[0]}.`:`Padres: ${c.parents.join(' y ')}.`;
    const state=!reach.has(c.id)?' Huérfano: ninguna rama lo alcanza.':c.remoteOnly?' Solo en GitHub.':'';
    return `${c.id}: ${c.msg}${who}. ${from}${state}`;
  });
  return {refs,commits};
}

root.GitSim=Object.assign(root.GitSim||{},{describe});
if(typeof module!=='undefined'&&module.exports)module.exports=root.GitSim;
})(typeof globalThis!=='undefined'?globalThis:this);
