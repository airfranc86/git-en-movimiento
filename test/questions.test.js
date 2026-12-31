'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../js/questions.js');
const { QUESTIONS, ROUTE, SC, build, reachable, op } = G;

const scenario = id => SC.find(s => s.id === id);
const all = Object.entries(QUESTIONS).flatMap(([id, qs]) => qs.map(q => ({ id, ...q, key: G.questionKey(id, q.at) })));

test('todos los escenarios de la ruta tienen al menos una pregunta, y no sobra ninguno', () => {
  assert.deepEqual(Object.keys(QUESTIONS).sort(), [...ROUTE].sort());
});

for (const q of all) {
  test(`pregunta ${q.key}: tres opciones, una correcta y cada error explicado`, () => {
    const steps = scenario(q.id).steps;
    assert.ok(q.at >= 1 && q.at < steps.length, 'el paso tiene que existir y tener uno anterior');
    assert.equal(q.a.length, 3);
    assert.equal(new Set(q.a.map(o => o.t)).size, 3, 'opciones repetidas');
    assert.equal(q.a.filter(o => o.ok).length, 1);
    for (const o of q.a) assert.ok(o.ok ? !o.why : o.why, `falta explicar "${o.t}"`);
    // los |code| tienen que cerrar, o se verían las barras en pantalla
    for (const s of [q.q, ...q.a.flatMap(o => [o.t, o.why || ''])]) assert.equal(s.split('|').length % 2, 1, s);
  });
}

test('la respuesta correcta no se adivina por su posición ni por ser la más larga', () => {
  const n = [0, 0, 0];
  let longest = 0;
  for (const q of all) {
    const k = q.a.findIndex(o => o.ok), len = q.a.map(o => o.t.length);
    n[k]++;
    if (len[k] === Math.max(...len)) longest++;
  }
  for (const c of n) assert.ok(c >= all.length / 5 && c <= all.length / 2, `posiciones: ${n}`);
  assert.ok(longest <= all.length / 2, `la más larga es la correcta en ${longest} de ${all.length}`);
});

/* Cada respuesta correcta, comprobada contra lo que hace el motor en ese paso. */
const parents = (s, id) => s.commits[id].parents;
const TRUE_IN_ENGINE = {
  'basics/1': (s, p) => s.area.idx.includes('login.py') && Object.keys(s.commits).length === Object.keys(p.commits).length,
  'basics/4': (s, p) => s.branches.main === p.branches.main && s.branches.feature !== p.branches.feature,
  'ff/1': s => s.branches.main === 'C4' && s.branches.feature === 'C4',
  'merge/1': s => parents(s, 'M1').join() === 'C5,C4' && reachable(s).has('C3'),
  'pull-merge/1': (s, p) => /rejected/.test(s.out) && s.remotes['origin/main'] === p.remotes['origin/main'],
  'revert/2': s => !/forced/.test(s.out) && s.remotes['origin/main'] === 'R1' && reachable(s).has('C3'),
  'pr-merge/1': s => s.branches.main === 'C5' && s.remotes['origin/main'] === 'M1',
  'rebase/2': s => parents(s, "C3'").join() === 'C5' && !reachable(s).has('C3'),
  'pull-rebase/2': s => s.branches.main === "C4'" && parents(s, "C4'").join() === 'C3',
  'pull-rebase/3': s => !/rejected|forced/.test(s.out) && s.remotes['origin/main'] === "C4'",
  'squash/1': (s, p) => s.area.idx.length > 0 && s.branches.main === p.branches.main,
  'squash/3': s => 'feature' in s.branches && !/^Deleted/.test(s.out || ''),
  'pr-squash/2': s => s.branches.feature === 'C4' && !('origin/feature' in s.remotes),
  'pr-rebase/1': s => s.remotes['origin/main'] === "C4'" && parents(s, "C4'").join() === "C3'",
  'cherry/2': s => ['C3', "C3'"].every(c => reachable(s).has(c)),
  'rebase-noff/4': s => parents(s, 'M1').join() === "C5,C4'",
  'reset/1': s => s.area.idx.length > 0 && !s.area.wd.length && s.branches.main === 'C3',
  'reset/3': s => s.area.wd.length > 0 && !s.area.idx.length && s.branches.main === 'C3',
  'reset/5': s => !s.area.wd.length && !s.area.idx.length && !!s.commits.C4 && !reachable(s).has('C4'),
  'force/4': s => s.remotes['origin/feature'] === "C4'" && !reachable(s).has('C6'),
  'lease/3': s => /rejected/.test(s.out) && s.remotes['origin/feature'] === 'C6',
  // repetir el push justo después del fetch, sin el cherry-pick: pasa y borra C6
  'lease/4': s => {
    const S = structuredClone(s);
    op.push(S, 'feature', 'lease');
    return /forced update/.test(S.out) && !reachable(S).has('C6');
  },
};

test('cada respuesta correcta coincide con el motor', () => {
  assert.deepEqual(Object.keys(TRUE_IN_ENGINE).sort(), all.map(q => q.key).sort());
  for (const q of all) {
    const snaps = build(scenario(q.id));
    assert.ok(TRUE_IN_ENGINE[q.key](snaps[q.at], snaps[q.at - 1]), q.key);
  }
});

test('un escenario queda practicado solo cuando se aciertan todas sus preguntas', () => {
  assert.equal(G.isPracticed('reset', new Set()), false);
  assert.equal(G.isPracticed('reset', new Set(['reset/1', 'reset/3'])), false);
  assert.equal(G.isPracticed('reset', new Set(['reset/1', 'reset/3', 'reset/5'])), true);
  assert.equal(G.isPracticed('compare', new Set()), false);
  assert.equal(G.questionBefore('ff', 1).at, 1);
  assert.equal(G.questionBefore('ff', 2), null);
  assert.equal(G.questionBefore('compare', 0), null);
});
