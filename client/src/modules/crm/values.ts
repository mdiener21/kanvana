// Turns outside input (forms, files, stored events) into field values. Everything past this point trusts its types.
import { DEFAULT_SETTINGS, SCORE_FIELDS, STAGES, fieldEntries } from './schema.ts';
import type { CrmSettings, EntityKind, FieldDef, ScoreField, Stage } from './schema.ts';

export type Parsed = { ok: true; value: string | number | null } | { ok: false; message: string };

const MAX_TEXT = 20_000;
// Ten years; dates are counted day by day, so a huge number would freeze the page.
const MAX_FOLLOW_UP_DAYS = 2_600;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/;
const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;

const valid = (value: string | number | null): Parsed => ({ ok: true, value });
const invalid = (message: string): Parsed => ({ ok: false, message });

function parseDate(text: string): string | null {
  const match = ISO_DATE.exec(text);
  if (!match) return null;
  const day = `${match[1]}-${match[2]}-${match[3]}`;
  const time = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(day) ? day : null;
}

// Links become href attributes, so only web addresses pass.
function parseUrl(text: string): string | null {
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(candidate);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname.includes('.') ? candidate : null;
  } catch {
    return null;
  }
}

export function parseField(def: FieldDef, raw: unknown): Parsed {
  if (raw === null || raw === undefined) return valid(null);
  if (typeof raw !== 'string' && typeof raw !== 'number') return invalid(`${def.label} has the wrong type.`);
  const text = String(raw).trim();
  if (text === '') return valid(null);
  if (text.length > MAX_TEXT) return invalid(`${def.label} is too long.`);
  switch (def.type) {
    case 'number': {
      const number = Number(text);
      if (!Number.isFinite(number) || number < 0) return invalid(`${def.label} must be a number, zero or more.`);
      if (def.integer && !Number.isInteger(number)) return invalid(`${def.label} must be a whole number.`);
      return valid(number);
    }
    case 'date': {
      const day = parseDate(text);
      return day ? valid(day) : invalid(`${def.label} must be a date such as 2027-01-31.`);
    }
    case 'url': {
      const url = parseUrl(text);
      return url ? valid(url) : invalid(`${def.label} must be a web address.`);
    }
    case 'email':
      return EMAIL.test(text) ? valid(text) : invalid(`${def.label} must be an email address.`);
    case 'enum':
      return def.options.includes(text) ? valid(text) : invalid(`${def.label} can't be “${text}”.`);
    default:
      return valid(text);
  }
}

// Drops unknown keys and values that don't parse, so one bad field can't lose the rest of a stored record.
export function cleanFields(kind: EntityKind, raw: Readonly<Record<string, unknown>>): Record<string, string | number | null> {
  const clean: Record<string, string | number | null> = {};
  for (const [key, def] of fieldEntries(kind)) {
    if (!Object.hasOwn(raw, key)) continue;
    const parsed = parseField(def, raw[key]);
    if (parsed.ok && !(def.required && parsed.value === null)) clean[key] = parsed.value;
  }
  return clean;
}

export function emptyFields(kind: EntityKind): Record<string, string | number | null> {
  return Object.fromEntries(fieldEntries(kind).map(([key, def]) => [key, (def.type === 'enum' && def.default) || null]));
}

export const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isShare = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1;
const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

// Keeps the valid settings of a patch; anything else is left out.
export function cleanSettings(raw: unknown): Partial<CrmSettings> {
  if (!isPlainObject(raw)) return {};
  const clean: { -readonly [Key in keyof CrmSettings]?: CrmSettings[Key] } = {};
  if (typeof raw.includeArr === 'boolean') clean.includeArr = raw.includeArr;
  if (isAmount(raw.servicesFactor)) clean.servicesFactor = raw.servicesFactor;
  if (isAmount(raw.lifetimeYears)) clean.lifetimeYears = raw.lifetimeYears;
  if (raw.arrGoal === null || isAmount(raw.arrGoal)) clean.arrGoal = raw.arrGoal;
  if (isShare(raw.defaultProbability)) clean.defaultProbability = raw.defaultProbability;
  if (isPlainObject(raw.stageProbability)) {
    const given = raw.stageProbability;
    const shares = STAGES.filter((stage) => stage !== 'Won' && stage !== 'Lost' && isShare(given[stage]));
    clean.stageProbability = Object.fromEntries(shares.map((stage) => [stage, given[stage]])) as Partial<Record<Stage, number>>;
  }
  if (isPlainObject(raw.scoreMax)) {
    const given = raw.scoreMax;
    clean.scoreMax = Object.fromEntries(SCORE_FIELDS.map((field) => [field, isAmount(given[field]) ? given[field] : DEFAULT_SETTINGS.scoreMax[field]])) as Record<ScoreField, number>;
  }
  if (Array.isArray(raw.followUpDays) && raw.followUpDays.length > 0 && raw.followUpDays.every((day, index, days) => (
    Number.isInteger(day) && day <= MAX_FOLLOW_UP_DAYS && (index === 0 ? day === 0 : day > days[index - 1])
  ))) clean.followUpDays = [...raw.followUpDays];
  return clean;
}
