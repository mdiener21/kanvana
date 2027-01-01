import { describe, expect, it } from 'vitest';
import {
  findModuleProblem, installedManifests, installedModules, isLocalOnlyScope, projectionForScope, projectionForSnapshotKey
} from '../../../src/core/registry.ts';

const manifest = (id, requires = []) => ({ id, name: id, description: '', kind: 'app', requires, entry: './x.html', icon: 'x', enabledByDefault: false });
const projection = (scope, overrides = {}) => ({ scope, snapshotKey: `__${scope}__`, persistKey: `kanvana:${scope}`, sync: 'synced', ...overrides });
const app = (id, { requires, ...overrides } = {}) => ({ manifest: manifest(id, requires), projection: projection(id, overrides) });

describe('the installed modules', () => {
  it('are valid, and the CRM is found by its scope and its snapshot key', () => {
    expect(findModuleProblem(installedModules)).toBeNull();
    expect(installedManifests.map(({ id }) => id)).toEqual(['crm']);
    expect(projectionForScope('crm')).toBe(projectionForSnapshotKey('__crm__'));
    expect(isLocalOnlyScope('crm')).toBe(true);
  });

  it('claim no board, platform scope or object property name', () => {
    for (const scope of ['board', 'global', 'timetracking', 'toString', undefined]) {
      expect(projectionForScope(scope)).toBeNull();
      expect(isLocalOnlyScope(scope)).toBe(false);
    }
  });
});

describe('findModuleProblem', () => {
  it.each([
    ['two modules with one id', [app('a'), { ...app('b'), manifest: manifest('a') }], 'duplicate module id a'],
    ['two modules with one scope', [app('a'), app('b', { scope: 'a' })], 'duplicate scope a'],
    ['a platform scope', [app('board')], 'duplicate scope board'],
    ['two modules with one snapshot key', [app('a'), app('b', { snapshotKey: '__a__' })], 'duplicate snapshot key __a__'],
    ['a platform snapshot key', [app('a', { snapshotKey: '__global__' })], 'duplicate snapshot key __global__'],
    ['two modules with one storage key', [app('a'), app('b', { persistKey: 'kanvana:a' })], 'duplicate persist key kanvana:a'],
    ['a snapshot key that reads as a board id', [app('a', { snapshotKey: 'a' })], 'snapshot key a is not a __sentinel__'],
    ['a missing requirement', [app('a', { requires: ['b'] })], 'a requires b, which is not installed'],
    ['a cycle', [app('a', { requires: ['b'] }), app('b', { requires: ['c'] }), app('c', { requires: ['b'] })], 'modules require each other: b -> c -> b']
  ])('reports %s', (_, modules, problem) => {
    expect(findModuleProblem(modules)).toBe(problem);
  });

  it('accepts modules that share a requirement, and one without a projection', () => {
    const plain = { manifest: manifest('d'), projection: null };
    expect(findModuleProblem([app('a', { requires: ['c'] }), app('b', { requires: ['c', 'a'] }), app('c'), plain])).toBeNull();
  });
});
