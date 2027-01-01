// Reads the CRM workbook into an import bundle. Nothing is saved here; planImport() and applyImport() do that.
import type { Result } from '../../core/module-contracts.ts';
import type { ImportBundle, ImportRecord } from './api.ts';
import { DEFAULT_SETTINGS, ENTITY_KINDS, SCORE_FIELDS, STAGES, entityDef, fieldEntries } from './schema.ts';
import type { CrmSettings, EntityKind, FieldDef } from './schema.ts';
import { cleanSettings, parseField } from './values.ts';
import { findSheet, readWorkbook } from './xlsx.ts';
import type { CellValue, Sheet } from './xlsx.ts';

export interface CrmWorkbook {
  readonly bundle: ImportBundle;
  readonly warnings: string[];
}

const SETTINGS_SHEET = 'Settings';
const NAMED_PER_WARNING = 5;

const isBlank = (value: CellValue | undefined) => value === null || value === undefined || String(value).trim() === '';
const cellText = (value: CellValue | undefined) => (isBlank(value) ? '' : String(value).trim());
const cellKey = (value: CellValue | undefined) => cellText(value).toLowerCase();

// One line per problem, naming the first few rows that have it.
function createWarnings() {
  const places = new Map<string, string[]>();
  return {
    add(problem: string, place?: string) {
      const list = places.get(problem) ?? [];
      places.set(problem, list);
      if (place) list.push(place);
    },
    list: () => [...places].map(([problem, found]) => {
      if (found.length === 0) return problem;
      const rest = found.length - NAMED_PER_WARNING;
      return `${problem} (${found.slice(0, NAMED_PER_WARNING).join(', ')}${rest > 0 ? ` and ${rest} more` : ''})`;
    })
  };
}
type Warnings = ReturnType<typeof createWarnings>;

const EXPECTED: Readonly<Record<FieldDef['type'], string>> = {
  text: 'is too long or not text',
  longtext: 'is too long or not text',
  url: 'is not a web address',
  email: 'is not an email address',
  date: 'is not a date',
  number: 'is not a number this field accepts',
  enum: 'is not one of the allowed values',
  ref: 'is not an id'
};

// New ids by workbook id, for the links of later sheets.
type IdsByRef = Readonly<Record<EntityKind, Map<string, string>>>;

function readRecords(kind: EntityKind, sheet: Sheet, ids: IdsByRef, newId: () => string, warnings: Warnings): ImportRecord[] {
  const { idColumn } = entityDef(kind);
  const headers = (sheet.rows[0] ?? []).map(cellKey);
  const idAt = headers.indexOf(idColumn);
  if (idAt < 0) {
    warnings.add(`${sheet.name}: there is no ${idColumn} column in row 1, so the sheet was skipped.`);
    return [];
  }
  const columns = fieldEntries(kind).map(([key, def]) => ({ key, def, at: headers.indexOf(def.column) }));
  const present = columns.filter(({ at }) => at >= 0);
  // The workbook template has no score columns; scores are entered in the app.
  const isScore = (key: string) => (SCORE_FIELDS as readonly string[]).includes(key);
  const missing = columns.filter(({ key, at }) => at < 0 && !isScore(key)).map(({ def }) => def.column);
  if (missing.length > 0) warnings.add(`${sheet.name}: columns not found and left out: ${missing.join(', ')}.`);

  const seen = new Set<string>();
  const records: ImportRecord[] = [];
  sheet.rows.slice(1).forEach((row, index) => {
    const ref = cellText(row[idAt]);
    if (ref === '') {
      if (present.some(({ at }) => !isBlank(row[at]))) warnings.add(`${sheet.name}: rows without ${idColumn} were skipped.`, `row ${index + 2}`);
      return;
    }
    if (seen.has(ref)) {
      warnings.add(`${sheet.name}: ${idColumn} is used more than once; only the first row was kept.`, ref);
      return;
    }
    seen.add(ref);
    const fields: Record<string, string | number | null> = {};
    for (const { key, def, at } of present) {
      const cell = row[at] ?? null;
      let value: string | number | null = null;
      if (def.type === 'ref') {
        value = ids[def.ref].get(cellText(cell)) ?? null;
        if (value === null && !isBlank(cell) && !def.required) warnings.add(`${sheet.name}, ${def.column}: the linked record is not in the workbook, so the link was left empty.`, ref);
      } else {
        const parsed = parseField(def, cell);
        if (parsed.ok) value = parsed.value;
        else warnings.add(`${sheet.name}, ${def.column}: the value ${EXPECTED[def.type]} and was left out.`, ref);
      }
      // Without a value the field is left out, so the record gets the default.
      if (value !== null || !(def.type === 'enum' && def.default)) fields[key] = value;
    }
    const lacking = columns.find(({ key, def }) => def.required && !(def.type === 'enum' && def.default) && (fields[key] ?? null) === null);
    if (lacking) {
      const reason = lacking.def.type === 'ref' ? 'is empty or not in the workbook' : 'is missing';
      warnings.add(`${sheet.name}: rows were skipped because ${lacking.def.column} ${reason}.`, ref);
      return;
    }
    const id = newId();
    ids[kind].set(ref, id);
    records.push({ kind, id, ref, fields });
  });
  return records;
}

// ── Settings

type Rows = Sheet['rows'];

// Returns the cells below the named headers, down to the first row that is empty in the first of them.
function findTable(rows: Rows, headers: readonly string[]): CellValue[][] | null {
  for (const [index, row] of rows.entries()) {
    const keys = row.map(cellKey);
    const at = headers.map((header) => keys.indexOf(header));
    if (at.includes(-1)) continue;
    const below = rows.slice(index + 1);
    const end = below.findIndex((cells) => isBlank(cells[at[0] ?? 0]));
    return (end < 0 ? below : below.slice(0, end)).map((cells) => at.map((column) => cells[column] ?? null));
  }
  return null;
}

const SETTING_LABELS = [
  ['includeArr', 'include arr in customer value'],
  ['servicesFactor', 'expert services factor per year'],
  ['lifetimeYears', 'customer lifetime in years'],
  ['arrGoal', 'arr goal in eur'],
  ['defaultProbability', 'default win probability']
] as const satisfies readonly (readonly [keyof CrmSettings, string])[];

// In the order of SCORE_FIELDS.
const CRITERIA = [
  'student population', 'managed building area', 'existing navigation shortcomings', 'existing relationships',
  'identified buying signals', 'technical integration fit', 'access to relevant stakeholders'
];

function readSettings({ name, rows }: Sheet, warnings: Warnings): Partial<CrmSettings> | null {
  const raw: Record<string, unknown> = {};
  for (const [key, label] of SETTING_LABELS) {
    const value = rows.find((row) => cellKey(row[0]).startsWith(label))?.[1];
    if (isBlank(value)) continue;
    raw[key] = key === 'includeArr' && (value === 1 || value === 0) ? value === 1 : value;
  }

  const stages = findTable(rows, ['stage', 'probability']);
  if (stages) {
    const fallback = cleanSettings(raw).defaultProbability ?? DEFAULT_SETTINGS.defaultProbability;
    const shares: Record<string, CellValue> = {};
    for (const [label = null, share = null] of stages) {
      const stage = STAGES.find((candidate) => candidate.toLowerCase() === cellKey(label));
      if (stage === 'Won' || stage === 'Lost' || isBlank(share)) continue;
      if (!stage || typeof share !== 'number' || share < 0 || share > 1) warnings.add(`${name}: probabilities were left out because the stage is unknown or the value is not between 0 and 1.`, cellText(label));
      else if (share !== fallback) shares[stage] = share;
    }
    raw.stageProbability = shares;
  }

  const criteria = findTable(rows, ['criterion', 'max_points']);
  if (criteria) {
    const points = SCORE_FIELDS.flatMap((field, index) => {
      const given = criteria.find(([label]) => cellKey(label).startsWith(CRITERIA[index] ?? ''))?.[1];
      return typeof given === 'number' ? [[field, given] as const] : [];
    });
    if (points.length < SCORE_FIELDS.length) warnings.add(`${name}: some criteria have no max_points, so their standard points are used.`);
    if (points.length > 0) raw.scoreMax = Object.fromEntries(points);
  }

  const steps = findTable(rows, ['follow_up_step', 'business_day']);
  if (steps) raw.followUpDays = steps.map(([, day]) => day);

  const clean = cleanSettings(raw);
  for (const key of Object.keys(raw)) {
    if (!Object.hasOwn(clean, key)) warnings.add(`${name}: these settings have values that can’t be used and were left out.`, SETTING_LABELS.find(([setting]) => setting === key)?.[1] ?? 'follow_up_step');
  }
  return Object.keys(clean).length > 0 ? clean : null;
}

export async function readCrmWorkbook(bytes: ArrayBuffer, newId: () => string): Promise<Result<CrmWorkbook>> {
  const read = await readWorkbook(bytes, [...ENTITY_KINDS.map((kind) => entityDef(kind).sheet), SETTINGS_SHEET]);
  if (!read.ok) return read;
  const accounts = findSheet(read.value, entityDef('account').sheet);
  if (!accounts?.rows[0]?.some((header) => cellKey(header) === entityDef('account').idColumn)) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'This isn’t a CRM workbook: it needs a sheet named “Accounts” with an account_id column in row 1.' } };
  }
  const warnings = createWarnings();
  const ids = Object.fromEntries(ENTITY_KINDS.map((kind) => [kind, new Map()])) as unknown as IdsByRef;
  // ENTITY_KINDS lists every kind after the ones it links to, so links resolve in one pass.
  const records = ENTITY_KINDS.flatMap((kind) => {
    const sheet = findSheet(read.value, entityDef(kind).sheet);
    if (sheet) return readRecords(kind, sheet, ids, newId, warnings);
    warnings.add(`The sheet “${entityDef(kind).sheet}” is missing.`);
    return [];
  });
  const settingsSheet = findSheet(read.value, SETTINGS_SHEET);
  if (!settingsSheet) warnings.add(`The sheet “${SETTINGS_SHEET}” is missing.`);
  const settings = settingsSheet && readSettings(settingsSheet, warnings);
  return { ok: true, value: { bundle: { records, settings }, warnings: warnings.list() } };
}
