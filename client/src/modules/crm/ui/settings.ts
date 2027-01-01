import { h } from '../../dom.js';
import { createBackup } from '../backup.ts';
import { SCORE_FIELDS, STAGES, entityDef } from '../schema.ts';
import type { CrmSettings, Stage } from '../schema.ts';
import type { CrmContext, CrmView } from './context.ts';
import { button, section, viewHeader } from './elements.ts';
import { chooseImport } from './import-dialog.ts';

const OPEN_STAGES = STAGES.filter((stage) => stage !== 'Won' && stage !== 'Lost');

interface SettingInput {
  readonly element: HTMLElement;
  readonly control: HTMLInputElement;
  showError(message: string | null): void;
}

function settingInput(id: string, label: string, { unit, max, type = 'number' }: { unit?: string; max?: number; type?: 'number' | 'text' } = {}): SettingInput {
  const control = h('input', { id, class: 'tt-input', type, min: type === 'number' ? '0' : null, max: max === undefined ? null : String(max), step: 'any', inputmode: type === 'number' ? 'decimal' : null, 'aria-describedby': `${id}-error` }) as HTMLInputElement;
  const error = h('p', { id: `${id}-error`, class: 'crm-field-error', hidden: '' });
  const element = h('div', { class: 'crm-field' }, h('label', { for: id }, label),
    unit ? h('div', { class: 'crm-field-unit' }, control, h('span', {}, unit)) : control, error);
  return {
    element,
    control,
    showError(message) {
      error.hidden = message === null;
      error.textContent = message ?? '';
      if (message === null) control.removeAttribute('aria-invalid');
      else {
        control.setAttribute('aria-invalid', 'true');
        control.focus();
      }
    }
  };
}

const percent = (share: number): string => String(Math.round(share * 10_000) / 100);

function createSettingsForm(ctx: CrmContext): { element: HTMLElement; refresh(): void } {
  const includeArr = h('input', { id: 'crm-set-include-arr', type: 'checkbox' }) as HTMLInputElement;
  const servicesFactor = settingInput('crm-set-services', 'Share of expert services that counts', { unit: '%' });
  const lifetimeYears = settingInput('crm-set-years', 'Customer lifetime', { unit: 'years' });
  const arrGoal = settingInput('crm-set-goal', 'Goal for won revenue per year', { unit: 'EUR' });
  const defaultProbability = settingInput('crm-set-default', 'Default', { unit: '%', max: 100 });
  const stages = new Map(OPEN_STAGES.map((stage) => [stage, settingInput(`crm-set-stage-${STAGES.indexOf(stage)}`, stage, { unit: '%', max: 100 })]));
  const scores = new Map(SCORE_FIELDS.map((field) => [field, settingInput(`crm-set-${field}`, entityDef('account').fields[field]?.label ?? field, { unit: 'points' })]));
  const followUpDays = settingInput('crm-set-days', 'Business days after the first email', { type: 'text' });
  const inputs = [servicesFactor, lifetimeYears, arrGoal, defaultProbability, ...stages.values(), ...scores.values(), followUpDays];
  const scoreTotal = h('p', { class: 'crm-muted' });
  const save = h('button', { type: 'submit', class: 'crm-btn crm-btn-primary' }, 'Save settings');
  let dirty = false;

  const fields: Readonly<Partial<Record<keyof CrmSettings, SettingInput>>> = { servicesFactor, lifetimeYears, arrGoal, defaultProbability, followUpDays };

  function showTotal(): void {
    const total = [...scores.values()].reduce((sum, { control }) => sum + (Number(control.value) || 0), 0);
    scoreTotal.textContent = `Highest possible score: ${total} points. Priority A starts at 80% of that, B at 60%, C at 40%.`;
  }

  function fill(): void {
    const { settings } = ctx.state();
    includeArr.checked = settings.includeArr;
    servicesFactor.control.value = percent(settings.servicesFactor);
    lifetimeYears.control.value = String(settings.lifetimeYears);
    arrGoal.control.value = settings.arrGoal === null ? '' : String(settings.arrGoal);
    defaultProbability.control.value = percent(settings.defaultProbability);
    for (const [stage, { control }] of stages) {
      const own = settings.stageProbability[stage];
      control.value = own === undefined ? '' : percent(own);
      control.placeholder = percent(settings.defaultProbability);
    }
    for (const [field, { control }] of scores) control.value = String(settings.scoreMax[field]);
    followUpDays.control.value = settings.followUpDays.slice(1).join(', ');
    showTotal();
  }

  // Returns null after marking the field that can't be used.
  function read(): CrmSettings | null {
    const numberOf = (input: SettingInput, highest = Infinity): number | null => {
      const value = input.control.value.trim() === '' ? NaN : Number(input.control.value);
      if (value >= 0 && value <= highest) return value;
      input.showError(highest === Infinity ? 'Enter a number, zero or more.' : `Enter a number from 0 to ${highest}.`);
      return null;
    };
    const isBlank = (input: SettingInput) => input.control.value.trim() === '' && !input.control.validity?.badInput;

    const services = numberOf(servicesFactor);
    if (services === null) return null;
    const years = numberOf(lifetimeYears);
    if (years === null) return null;
    const goal = isBlank(arrGoal) ? null : numberOf(arrGoal);
    if (goal === null && !isBlank(arrGoal)) return null;
    const fallback = numberOf(defaultProbability, 100);
    if (fallback === null) return null;
    const stageProbability: Partial<Record<Stage, number>> = {};
    for (const [stage, input] of stages) {
      if (isBlank(input)) continue;
      const share = numberOf(input, 100);
      if (share === null) return null;
      stageProbability[stage] = share / 100;
    }
    const scoreMax = { ...ctx.state().settings.scoreMax };
    for (const [field, input] of scores) {
      const points = numberOf(input);
      if (points === null) return null;
      scoreMax[field] = points;
    }
    const days = followUpDays.control.value.split(/[\s,;]+/).filter(Boolean).map(Number);
    if (!days.every((day, index) => Number.isInteger(day) && day > (days[index - 1] ?? 0))) {
      followUpDays.showError('Enter whole numbers that go up, such as 5, 12, 25, 90.');
      return null;
    }
    return { includeArr: includeArr.checked, servicesFactor: services / 100, lifetimeYears: years, arrGoal: goal, defaultProbability: fallback / 100, stageProbability, scoreMax, followUpDays: [0, ...days] };
  }

  function submit(event: Event): void {
    event.preventDefault();
    for (const input of inputs) input.showError(null);
    const settings = read();
    if (!settings) return;
    const result = ctx.crm.updateSettings(settings);
    if (!result.ok) {
      fields[result.error.field as keyof CrmSettings]?.showError(result.error.message);
      ctx.notify(result.error.message);
      return;
    }
    dirty = false;
    fill();
    ctx.notify('Settings saved.');
  }

  const group = (title: string, hint: string | null, ...children: HTMLElement[]) => h('fieldset', { class: 'crm-section crm-settings-group' },
    h('legend', {}, title), hint ? h('p', { class: 'crm-muted' }, hint) : null, ...children);
  const grid = (items: Iterable<SettingInput>) => h('div', { class: 'crm-form-grid' }, ...[...items].map((item) => item.element));

  const element = h('form', { class: 'crm-stack', novalidate: '', onSubmit: submit, onInput: () => { dirty = true; showTotal(); } },
    group('Value of an opportunity', 'Yearly value = recurring revenue + the share of expert services. Lifetime value = yearly value × customer lifetime.',
      h('label', { class: 'crm-check' }, includeArr, 'Count recurring revenue'), grid([servicesFactor, lifetimeYears, arrGoal])),
    group('Probability of winning', 'Leave a stage empty to use the default.', grid([defaultProbability, ...stages.values()])),
    group('Follow-ups', 'When to follow up on an email without an answer.', grid([followUpDays])),
    group('Account score', 'The most points each criterion can get.', grid(scores.values()), scoreTotal),
    h('div', {}, save));
  fill();
  return { element, refresh: () => { if (!dirty) fill(); } };
}

function downloadBackup(ctx: CrmContext): void {
  const url = URL.createObjectURL(new Blob([createBackup(ctx.state())], { type: 'application/json' }));
  h('a', { href: url, download: `kanvana-crm-backup-${ctx.crm.today()}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  ctx.notify('Backup downloaded.');
}

export function createSettings(ctx: CrmContext): CrmView {
  const form = createSettingsForm(ctx);
  const data = section('Your data', {},
    h('p', {}, 'CRM data stays in this browser on this device. It does not sync to your other devices yet, and clearing the browser’s data deletes it. Download a backup regularly.'),
    h('div', { class: 'crm-actions' },
      button('Download backup', () => downloadBackup(ctx), { style: 'primary', icon: 'download' }),
      button('Restore backup', () => chooseImport(ctx, 'backup'), { icon: 'archive-restore' }),
      button('Import workbook', () => chooseImport(ctx, 'workbook'), { icon: 'upload' })));
  const element = h('div', { class: 'crm-view crm-settings' }, viewHeader('Settings'), h('div', { class: 'crm-stack' }, data, form.element));
  return { element, title: () => 'Settings', refresh: form.refresh };
}
