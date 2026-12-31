'use strict';
/**
 * Contrasta con el Git instalado las afirmaciones de los escenarios que
 * dependen de su comportamiento real. Usa repos descartables y una
 * configuración aislada, así que no lee ni toca la tuya.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

/** `git pull` corta ante ramas divergentes desde Git 2.33. */
function gitVersionOk() {
  const m = /(\d+)\.(\d+)/.exec(spawnSync('git', ['--version'], { encoding: 'utf8' }).stdout || '');
  return !!m && (+m[1] > 2 || (+m[1] === 2 && +m[2] >= 33));
}
const skip = gitVersionOk() ? false : 'requiere Git 2.33 o superior';

function sandbox(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'git-en-movimiento-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cfg = path.join(root, 'config');
  fs.writeFileSync(cfg, '[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n');
  // Sin variables GIT_* heredadas: si no, un hook podría apuntar los comandos a otro repo.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  Object.assign(env, { GIT_CONFIG_GLOBAL: cfg, GIT_CONFIG_NOSYSTEM: '1', GIT_EDITOR: 'true', LC_ALL: 'C' });
  const run = (dir, ...args) => {
    const r = spawnSync('git', args, { cwd: path.join(root, dir), env, encoding: 'utf8' });
    return { ok: r.status === 0, out: r.stdout + r.stderr };
  };
  const git = (dir, ...args) => {
    const r = run(dir, ...args);
    assert.ok(r.ok, `git ${args.join(' ')}: ${r.out}`);
    return r.out.trim();
  };
  const write = (dir, name, text) => fs.writeFileSync(path.join(root, dir, name), text);
  const commit = (dir, name) => {
    write(dir, name, name);
    git(dir, 'add', '.');
    git(dir, 'commit', '-m', name);
  };
  git('.', 'init', '--bare', 'app.git');
  git('.', 'clone', 'app.git', 'vos');
  commit('vos', 'c1');
  git('vos', 'push', '-u', 'origin', 'main');
  return { run, git, commit, write };
}

test('git pull sin configurar corta si las ramas divergieron, pero ya hizo el fetch', { skip }, t => {
  const { run, git, commit } = sandbox(t);
  git('.', 'clone', 'app.git', 'ana');
  commit('ana', 'c3');
  git('ana', 'push');
  commit('vos', 'c4');

  const pull = run('vos', 'pull');
  assert.equal(pull.ok, false);
  assert.match(pull.out, /Need to specify how to reconcile divergent branches/);
  assert.equal(git('vos', 'log', '-1', '--format=%s', 'origin/main'), 'c3');

  git('vos', 'pull', '--no-rebase');
  assert.equal(git('vos', 'log', '-1', '--format=%P').split(' ').length, 2);
});

/** Un PR squasheado en GitHub, con feature pusheada y con upstream. */
function squashedPr(t) {
  const s = sandbox(t);
  s.git('vos', 'switch', '-c', 'feature');
  s.commit('vos', 'c3');
  s.git('vos', 'push', '-u', 'origin', 'feature');
  s.git('vos', 'switch', 'main');
  s.git('.', 'clone', 'app.git', 'github');
  s.git('github', 'merge', '--squash', 'origin/feature');
  s.git('github', 'commit', '-m', 'S1');
  s.git('github', 'push');
  return s;
}

test('tras un squash, -d falla si la rama remota se borró y se hizo prune', { skip }, t => {
  const { run, git } = squashedPr(t);
  git('github', 'push', 'origin', '--delete', 'feature');
  git('vos', 'pull', '--prune');
  const del = run('vos', 'branch', '-d', 'feature');
  assert.equal(del.ok, false);
  assert.match(del.out, /not fully merged/);
  git('vos', 'branch', '-D', 'feature');
});

test('tras un squash, -d borra la rama con un warning si origin/feature sigue ahí', { skip }, t => {
  const { run, git } = squashedPr(t);
  git('vos', 'pull');
  const del = run('vos', 'branch', '-d', 'feature');
  assert.equal(del.ok, true);
  assert.match(del.out, /not yet merged to HEAD/);
});

/* Lo que afirman las preguntas de predicción y más fácil sería enseñar mal */

test('force-with-lease protege antes del fetch y deja de proteger después', { skip }, t => {
  const { run, git, commit } = sandbox(t);
  git('vos', 'switch', '-c', 'feature');
  commit('vos', 'c4');
  git('vos', 'push', '-u', 'origin', 'feature');
  git('.', 'clone', '-b', 'feature', 'app.git', 'ana');
  commit('ana', 'c6');
  git('ana', 'push');
  git('vos', 'commit', '--amend', '-m', 'c4 bis');

  const before = run('vos', 'push', '--force-with-lease');
  assert.equal(before.ok, false);
  assert.match(before.out, /rejected/);
  git('vos', 'fetch');
  assert.match(git('vos', 'push', '--force-with-lease'), /forced update/);
  assert.doesNotMatch(git('app.git', 'log', '--all', '--format=%s'), /c6/);
});

test('reset: soft deja en staging, mixed en el directorio y hard descarta solo lo no commiteado', { skip }, t => {
  const { git, commit, write } = sandbox(t);
  commit('vos', 'c2');
  git('vos', 'reset', '--soft', 'HEAD~1');
  assert.equal(git('vos', 'status', '--porcelain'), 'A  c2');
  git('vos', 'reset', '--hard', 'ORIG_HEAD');
  git('vos', 'reset', 'HEAD~1');
  assert.equal(git('vos', 'status', '--porcelain'), '?? c2');
  git('vos', 'add', '.');
  git('vos', 'reset', '--hard', 'ORIG_HEAD');

  write('vos', 'c1', 'sin commitear');
  git('vos', 'reset', '--hard', 'HEAD~1');
  git('vos', 'reset', '--hard', 'HEAD@{1}');
  assert.equal(git('vos', 'log', '-1', '--format=%s'), 'c2', 'el commit se recupera');
  assert.equal(git('vos', 'show', 'HEAD:c1'), 'c1');
  assert.equal(git('vos', 'status', '--porcelain'), '', 'lo no commiteado no vuelve');
});

test('cherry-pick y después merge: el fix queda dos veces en la historia, sin conflicto', { skip }, t => {
  const { git, commit } = sandbox(t);
  git('vos', 'switch', '-c', 'feature');
  commit('vos', 'fix');
  commit('vos', 'wip');
  git('vos', 'switch', 'main');
  commit('vos', 'c5');
  git('vos', 'cherry-pick', 'feature~1');
  git('vos', 'merge', '--no-edit', 'feature');
  assert.equal(git('vos', 'log', '--format=%s').split('\n').filter(s => s === 'fix').length, 2);
});
