// The CRM's own backup file: the whole read model as JSON, restored through the import path.
import type { Failure, Result } from '../../core/module-contracts.ts';
import type { ImportBundle, ImportRecord } from './api.ts';
import { decodeCrmState } from './projection.ts';
import { recordsOf } from './queries.ts';
import { ENTITY_KINDS, fieldEntries } from './schema.ts';
import type { CrmState } from './schema.ts';
import { isPlainObject } from './values.ts';

const BACKUP_FORMAT = 'kanvana-crm-backup';
const BACKUP_VERSION = 1;
const MAX_BACKUP_LENGTH = 100 * 1024 * 1024;

export interface CrmBackup extends ImportBundle {
  // Records in the file that could not be read.
  readonly dropped: number;
}

const fail = (message: string): Failure => ({ ok: false, error: { code: 'INVALID_INPUT', message } });

export function createBackup(state: CrmState, now: Date = new Date()): string {
  return JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now.toISOString(), state }, null, 2);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

function countRecords(state: Readonly<Record<string, unknown>>): number {
  const kinds = isPlainObject(state.records) ? Object.values(state.records) : [];
  return kinds.reduce<number>((sum, records) => sum + (isPlainObject(records) ? Object.keys(records).length : 0), 0);
}

// Keeps the original ids, so a restore brings back the same records instead of copies.
export function readBackup(text: string): Result<CrmBackup> {
  if (text.length > MAX_BACKUP_LENGTH) return fail('This backup file is too large to read.');
  const file = parseJson(text);
  if (!isPlainObject(file) || file.format !== BACKUP_FORMAT) return fail('This isn’t a Kanvana CRM backup file.');
  const decoded = decodeCrmState(file.state);
  if ((typeof file.version === 'number' && file.version > BACKUP_VERSION) || decoded.kind === 'unsupported') {
    return fail('This backup was made by a newer version of Kanvana. Update this page to restore it.');
  }
  if (typeof file.version !== 'number' || !isPlainObject(file.state) || decoded.kind !== 'valid') return fail('This CRM backup file is damaged.');
  const state = decoded.value;
  const records = ENTITY_KINDS.flatMap((kind) => recordsOf(state, kind).map((record): ImportRecord => {
    const values = record as unknown as Readonly<Record<string, string | number | null>>;
    return { kind, id: record.id, ref: record.ref, fields: Object.fromEntries(fieldEntries(kind).map(([key]) => [key, values[key] ?? null])) };
  }));
  return { ok: true, value: { records, settings: state.settings, dropped: countRecords(file.state) - records.length } };
}
