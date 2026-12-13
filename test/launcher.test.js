'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { normalizeUpdateBranch, planUpdate, lockIsFresh } = require('../launcher/update-core');

const base = { gitAvailable: true, isRepository: true, dirty: false, currentBranch: 'main', targetBranch: 'main' };

test('only a clean checkout of the update branch is updated', () => {
  assert.strictEqual(planUpdate(base).action, 'update');
  assert.strictEqual(planUpdate({ ...base, enabled: false }).action, 'skip');
  assert.strictEqual(planUpdate({ ...base, gitAvailable: false }).action, 'skip');
  assert.strictEqual(planUpdate({ ...base, isRepository: false }).action, 'skip');
  assert.strictEqual(planUpdate({ ...base, dirty: true }).action, 'skip');
  assert.strictEqual(planUpdate({ ...base, currentBranch: '' }).action, 'skip');
  assert.match(planUpdate({ ...base, currentBranch: 'feature' }).reason, /feature/);
});

test('update branch names are checked', () => {
  assert.strictEqual(normalizeUpdateBranch('main'), 'main');
  assert.strictEqual(normalizeUpdateBranch(' desktop-dev \n'), 'desktop-dev');
  assert.strictEqual(normalizeUpdateBranch('../evil'), 'main');
  assert.strictEqual(normalizeUpdateBranch('a..b'), 'main');
  assert.strictEqual(normalizeUpdateBranch(''), 'main');
});

test('a stale lock does not block updates forever', () => {
  assert.strictEqual(lockIsFresh(null, 1000, 500), false);
  assert.strictEqual(lockIsFresh({ mtimeMs: 900 }, 1000, 500), true);
  assert.strictEqual(lockIsFresh({ mtimeMs: 100 }, 1000, 500), false);
});
