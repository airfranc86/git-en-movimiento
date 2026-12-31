'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { S0, op, build, SC } = Object.assign({}, require('../js/engine.js'), require('../js/scenarios.js'));
const { describe } = require('../js/describe.js');

test('describe dice dónde está HEAD y a qué apunta cada rama', () => {
  const S = S0();
  op.commit(S, 'Init'); op.push(S, 'main'); op.swc(S, 'feature', 1); op.commit(S, 'Pago');
  assert.equal(describe(S).refs, 'HEAD está en feature. feature apunta a C2. main apunta a C1. origin/main apunta a C1.');
});

test('describe lista los commits con sus padres, en orden', () => {
  const S = S0();
  op.commit(S, 'a'); op.swc(S, 'feature', 1); op.commit(S, 'b'); op.sw(S, 'main'); op.commit(S, 'c');
  op.merge(S, 'feature', { msg: 'Merge' });
  assert.deepEqual(describe(S).commits, [
    'C1: a. Commit inicial.',
    'C2: b. Padre: C1.',
    'C3: c. Padre: C1.',
    'M1: Merge. Padres: C3 y C2.',
  ]);
});

test('describe distingue huérfanos y commits que solo están en GitHub', () => {
  const S = S0();
  op.commit(S, 'a'); op.push(S, 'main'); op.rcommit(S, 'main', 'fix', 'Ana', 0);
  assert.equal(describe(S).commits[1], 'C2: fix, de Ana. Padre: C1. Solo en GitHub.');
  op.push(S, 'main', 'force');
  assert.equal(describe(S).commits[1], 'C2: fix, de Ana. Padre: C1. Huérfano: ninguna rama lo alcanza.');
});

test('describe funciona en cada paso de cada escenario', () => {
  for (const sc of SC.filter(s => !s.compare))
    for (const s of build(sc)) {
      const d = describe(s);
      assert.match(d.refs, /^HEAD está en /);
      assert.equal(d.commits.length, Object.keys(s.commits).length);
    }
});
