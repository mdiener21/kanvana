// The installed optional applications (#389). Loads no storage or UI, so the reducer and the sync engine can import it.
import type { ModuleManifest, Projection } from './module-contracts.ts';
import { crmManifest } from '../modules/crm/manifest.ts';
import { crmProjection } from '../modules/crm/projection.ts';
import { EVENT_SCOPE } from '../modules/constants.js';

export interface InstalledModule {
  readonly manifest: ModuleManifest;
  readonly projection: Projection<unknown> | null;
}

const PLATFORM_SCOPES: readonly string[] = Object.values(EVENT_SCOPE);

function findDuplicate(values: readonly string[]): string | undefined {
  return values.find((value, index) => values.indexOf(value) !== index);
}

function findCycle(manifests: readonly ModuleManifest[]): string | null {
  const requires = new Map(manifests.map((manifest) => [manifest.id, manifest.requires]));
  const done = new Set<string>();
  const visit = (id: string, path: readonly string[]): string | null => {
    if (path.includes(id)) return [...path.slice(path.indexOf(id)), id].join(' -> ');
    if (done.has(id)) return null;
    for (const next of requires.get(id) ?? []) {
      const cycle = visit(next, [...path, id]);
      if (cycle) return cycle;
    }
    done.add(id);
    return null;
  };
  for (const { id } of manifests) {
    const cycle = visit(id, []);
    if (cycle) return cycle;
  }
  return null;
}

export function findModuleProblem(modules: readonly InstalledModule[]): string | null {
  const manifests = modules.map((module) => module.manifest);
  const projections = modules.flatMap((module) => module.projection ?? []);
  const id = findDuplicate(manifests.map((manifest) => manifest.id));
  if (id) return `duplicate module id ${id}`;
  const scope = findDuplicate([...PLATFORM_SCOPES, ...projections.map((projection) => projection.scope)]);
  if (scope) return `duplicate scope ${scope}`;
  const snapshotKey = findDuplicate([...PLATFORM_SCOPES.map((name) => `__${name}__`), ...projections.map((projection) => projection.snapshotKey)]);
  if (snapshotKey) return `duplicate snapshot key ${snapshotKey}`;
  const persistKey = findDuplicate(projections.map((projection) => projection.persistKey));
  if (persistKey) return `duplicate persist key ${persistKey}`;
  // Any other key would be read as a board id.
  const badKey = projections.find((projection) => !/^__.+__$/.test(projection.snapshotKey));
  if (badKey) return `snapshot key ${badKey.snapshotKey} is not a __sentinel__`;
  for (const manifest of manifests) {
    const missing = manifest.requires.find((required) => !manifests.some((other) => other.id === required));
    if (missing) return `${manifest.id} requires ${missing}, which is not installed`;
  }
  const cycle = findCycle(manifests);
  return cycle ? `modules require each other: ${cycle}` : null;
}

const INSTALLED: readonly InstalledModule[] = [
  { manifest: crmManifest, projection: crmProjection }
];

const problem = findModuleProblem(INSTALLED);
if (problem) throw new Error(`[Kanvana] Invalid module registry: ${problem}`);

export const installedModules: readonly InstalledModule[] = INSTALLED;
export const installedManifests: readonly ModuleManifest[] = INSTALLED.map((module) => module.manifest);

const PROJECTIONS: readonly Projection<unknown>[] = INSTALLED.flatMap((module) => module.projection ?? []);
const BY_SCOPE: ReadonlyMap<unknown, Projection<unknown>> = new Map(PROJECTIONS.map((projection) => [projection.scope, projection]));
const BY_SNAPSHOT_KEY: ReadonlyMap<unknown, Projection<unknown>> = new Map(PROJECTIONS.map((projection) => [projection.snapshotKey, projection]));

export const registeredProjections = () => PROJECTIONS;
export const projectionForScope = (scope: unknown): Projection<unknown> | null => BY_SCOPE.get(scope) ?? null;
export const projectionForSnapshotKey = (key: unknown): Projection<unknown> | null => BY_SNAPSHOT_KEY.get(key) ?? null;
export const isLocalOnlyScope = (scope: unknown) => projectionForScope(scope)?.sync === 'local-only';
