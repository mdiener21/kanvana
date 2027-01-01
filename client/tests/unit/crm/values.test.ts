import { describe, expect, it } from 'vitest';
import { CRM_SCHEMA } from '../../../src/modules/crm/schema.ts';
import { cleanFields, cleanSettings, emptyFields, parseField } from '../../../src/modules/crm/values.ts';

const { account, contact } = CRM_SCHEMA;
const parsed = (def: Parameters<typeof parseField>[0], raw: unknown) => {
  const result = parseField(def, raw);
  return result.ok ? result.value : 'refused';
};

describe('parseField', () => {
  it('reads blanks as null and trims text', () => {
    for (const blank of [null, undefined, '', '  ']) expect(parsed(account.fields.name, blank)).toBeNull();
    expect(parsed(account.fields.name, ' Example University ')).toBe('Example University');
    expect(parsed(account.fields.postcode, 1010)).toBe('1010');
  });

  it('refuses wrong types and overlong text', () => {
    for (const bad of [true, {}, [], 'x'.repeat(20_001)]) expect(parsed(account.fields.name, bad)).toBe('refused');
  });

  it('accepts plain numbers from zero', () => {
    expect([0, '12', '1.5', '-1', '1 200', 'many', Infinity].map((raw) => parsed(account.fields.employeesFte, raw))).toEqual([0, 12, 1.5, 'refused', 'refused', 'refused', 'refused']);
    expect(parsed(account.fields.students, 1.5)).toBe('refused');
  });

  it('accepts real days only', () => {
    expect(['2028-02-29', '2027-01-31T10:00:00Z', '2027-02-29', '31.01.2027', 46388].map((raw) => parsed(account.fields.lastResearched, raw)))
      .toEqual(['2028-02-29', '2027-01-31', 'refused', 'refused', 'refused']);
  });

  it('accepts web addresses and refuses other schemes', () => {
    expect(parsed(account.fields.website, 'www.example.org/a')).toBe('https://www.example.org/a');
    expect(parsed(account.fields.website, 'http://example.org')).toBe('http://example.org');
    for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,x', 'file:///etc', 'localhost', 'n/a']) expect(parsed(account.fields.website, bad)).toBe('refused');
  });

  it('checks email addresses and choices', () => {
    expect(['a@example.org', 'a@example', '<a@example.org>'].map((raw) => parsed(contact.fields.email, raw))).toEqual(['a@example.org', 'refused', 'refused']);
    expect(['Customer', 'customer'].map((raw) => parsed(account.fields.lifecycle, raw))).toEqual(['Customer', 'refused']);
  });
});

describe('cleanFields', () => {
  it('drops unknown keys, bad values and empty required fields', () => {
    const raw = JSON.parse('{"name":"","students":"x","city":null,"extra":1,"__proto__":{"website":"example.org"}}');
    expect(cleanFields('account', raw)).toEqual({ city: null });
  });

  it('starts records from their defaults', () => {
    expect(emptyFields('task')).toMatchObject({ status: 'Open', title: null, dueDate: null });
  });
});

describe('cleanSettings', () => {
  it('keeps valid values only', () => {
    expect(cleanSettings({ includeArr: 1, servicesFactor: -1, lifetimeYears: 3, arrGoal: null, defaultProbability: 1.5, other: 1 })).toEqual({ lifetimeYears: 3, arrGoal: null });
    expect(cleanSettings('x')).toEqual({});
  });

  it('drops unknown stages and the fixed ones', () => {
    expect(cleanSettings({ stageProbability: { Contacted: 0.4, Won: 0.5, Lost: 0.5, Nurture: 2, Other: 0.1 } })).toEqual({ stageProbability: { Contacted: 0.4 } });
  });

  it('wants a follow-up schedule that starts at 0, rises and stays within ten years', () => {
    expect(cleanSettings({ followUpDays: [0, 3, 10] })).toEqual({ followUpDays: [0, 3, 10] });
    for (const followUpDays of [[], [1, 2], [0, 5, 5], [0, 1.5], ['0'], [0, 1e12]]) expect(cleanSettings({ followUpDays })).toEqual({});
  });
});
