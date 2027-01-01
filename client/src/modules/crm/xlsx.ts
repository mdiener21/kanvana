// A small read-only .xlsx reader: cell values only, no formatting, no formulas.
import type { Result } from '../../core/module-contracts.ts';

// Dates arrive as `YYYY-MM-DD`; a time of day is dropped.
export type CellValue = string | number | boolean | null;
export interface Sheet {
  readonly name: string;
  // rows[0] is row 1, and index 0 of a row is column A. Rows end at their last filled cell.
  readonly rows: readonly (readonly CellValue[])[];
}

const MAX_UNPACKED_BYTES = 100 * 1024 * 1024;
const MAX_ROWS = 50_000;
const MAX_COLUMNS = 256;

const READABLE = Symbol('readable');
const stop = (message: string): never => { throw new Error(message, { cause: READABLE }); };
const DAMAGED = 'This Excel file is damaged or incomplete. Open it in Excel, save it again and retry.';
const TOO_LARGE = 'This Excel file is too large to read.';
const PROTECTED = 'This Excel file is protected with a password or in the old .xls format. Save it as .xlsx without a password and retry.';

// ── ZIP

interface ZipEntry {
  readonly encrypted: boolean;
  readonly method: number;
  readonly packedSize: number;
  readonly size: number;
  readonly offset: number;
}
type ReadPart = (path: string) => Promise<string | null>;

function findDirectoryEnd(view: DataView): number {
  // The record is 22 bytes plus a comment of up to 65535.
  for (let at = view.byteLength - 22; at >= Math.max(0, view.byteLength - 22 - 0xffff); at -= 1) {
    if (view.getUint32(at, true) === 0x06054b50 && at + 22 + view.getUint16(at + 20, true) <= view.byteLength) return at;
  }
  return stop(DAMAGED);
}

function readDirectory(view: DataView): Map<string, ZipEntry> {
  const end = findDirectoryEnd(view);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  if (count === 0xffff || at === 0xffffffff) stop(TOO_LARGE);
  const entries = new Map<string, ZipEntry>();
  for (let index = 0; index < count; index += 1) {
    if (view.getUint32(at, true) !== 0x02014b50) stop(DAMAGED);
    const nameLength = view.getUint16(at + 28, true);
    const entry: ZipEntry = {
      encrypted: (view.getUint16(at + 8, true) & 1) === 1,
      method: view.getUint16(at + 10, true),
      packedSize: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true)
    };
    if ([entry.packedSize, entry.size, entry.offset].includes(0xffffffff)) stop(TOO_LARGE);
    const name = new TextDecoder().decode(new Uint8Array(view.buffer, at + 46, nameLength));
    entries.set(partKey(name), entry);
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return entries;
}

// Part names are case-insensitive, and some writers use backslashes.
const partKey = (path: string) => path.replaceAll('\\', '/').replace(/^\/+/, '').toLowerCase();

async function inflate(packed: Uint8Array<ArrayBuffer>, size: number): Promise<Uint8Array> {
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  // A failure here also fails the read below, which reports it.
  writer.write(packed).catch(() => {});
  writer.close().catch(() => {});
  const reader = stream.readable.getReader();
  const unpacked = new Uint8Array(size);
  let filled = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    // The declared size was checked against the cap, so a file that holds more than it says stops here.
    if (filled + value.byteLength > size) {
      reader.cancel().catch(() => {});
      stop(DAMAGED);
    }
    unpacked.set(value, filled);
    filled += value.byteLength;
  }
  return filled === size ? unpacked : stop(DAMAGED);
}

function openZip(bytes: ArrayBuffer): ReadPart {
  const view = new DataView(bytes);
  const signature = view.byteLength >= 22 ? view.getUint32(0, true) : 0;
  if (signature === 0xe011cfd0) stop(PROTECTED);
  if (signature !== 0x04034b50) stop('This is not an Excel file (.xlsx).');
  const entries = readDirectory(view);
  let budget = MAX_UNPACKED_BYTES;
  return async (path) => {
    const entry = entries.get(partKey(path));
    if (!entry) return null;
    if (entry.encrypted) stop(PROTECTED);
    budget -= entry.size;
    if (budget < 0) stop(TOO_LARGE);
    if (view.getUint32(entry.offset, true) !== 0x04034b50) stop(DAMAGED);
    const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
    const packed = new Uint8Array(bytes, start, entry.packedSize);
    if (entry.method === 0) return new TextDecoder().decode(packed.byteLength === entry.size ? packed : stop(DAMAGED));
    if (entry.method === 8) return new TextDecoder().decode(await inflate(packed, entry.size));
    return stop(DAMAGED);
  };
}

// ── XML. A tokenizer rather than DOMParser, so it also runs in workers and Node.

type Attributes = ReadonlyMap<string, string>;
interface XmlHandler {
  open?(name: string, attributes: Attributes): void;
  text?(text: string): void;
  close?(name: string): void;
}

const TAG = /<(\/?)([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y;
const ATTRIBUTE = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const localName = (name: string) => name.slice(name.indexOf(':') + 1);

function decodeEntities(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (whole, hex?: string, decimal?: string, name?: string) => {
    if (name) return ENTITIES[name] ?? whole;
    const code = hex ? parseInt(hex, 16) : Number(decimal);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

function readAttributes(raw: string): Attributes {
  const attributes = new Map<string, string>();
  for (const [, name = '', double, single] of raw.matchAll(ATTRIBUTE)) {
    const key = localName(name);
    // `id` wins over `r:id` if an element carries both.
    if (key === name || !attributes.has(key)) attributes.set(key, decodeEntities(double ?? single ?? ''));
  }
  return attributes;
}

function parseXml(xml: string, handler: XmlHandler): void {
  const closing = (from: number, mark: string) => {
    const found = xml.indexOf(mark, from);
    return found < 0 ? stop(DAMAGED) : found;
  };
  let at = 0;
  while (at < xml.length) {
    const next = xml.indexOf('<', at);
    if (next !== at) handler.text?.(decodeEntities(xml.slice(at, next < 0 ? xml.length : next).replace(/\r\n?/g, '\n')));
    if (next < 0) return;
    if (xml.startsWith('<![CDATA[', next)) {
      const end = closing(next, ']]>');
      handler.text?.(xml.slice(next + 9, end));
      at = end + 3;
    } else if (xml.startsWith('<!--', next)) {
      at = closing(next + 4, '-->') + 3;
    } else if (xml.startsWith('<?', next)) {
      at = closing(next, '?>') + 2;
    } else {
      // A DOCTYPE doesn't match either: Office files have none, and its entities could blow up the text.
      TAG.lastIndex = next;
      const tag = TAG.exec(xml) ?? stop(DAMAGED);
      const name = localName(tag[2] ?? '');
      if (tag[1]) {
        handler.close?.(name);
      } else {
        handler.open?.(name, readAttributes(tag[3] ?? ''));
        if (tag[4]) handler.close?.(name);
      }
      at = TAG.lastIndex;
    }
  }
}

// ── Workbook parts

interface Relationship {
  readonly id: string;
  readonly type: string;
  readonly path: string;
}

function resolveTarget(base: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/').slice(0, -1);
  for (const part of target.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.' && part !== '') parts.push(part);
  }
  return parts.join('/');
}

async function readRelationships(read: ReadPart, source: string): Promise<Relationship[]> {
  const slash = source.lastIndexOf('/') + 1;
  const xml = await read(`${source.slice(0, slash)}_rels/${source.slice(slash)}.rels`);
  const found: Relationship[] = [];
  parseXml(xml ?? '', {
    open(name, attributes) {
      if (name !== 'Relationship' || attributes.get('TargetMode') === 'External') return;
      const type = attributes.get('Type') ?? '';
      found.push({ id: attributes.get('Id') ?? '', type: type.slice(type.lastIndexOf('/') + 1), path: resolveTarget(source, attributes.get('Target') ?? '') });
    }
  });
  return found;
}

// Excel writes characters that XML can't hold as _x000D_.
const decodeExcelEscapes = (text: string) => (text.includes('_x')
  ? text.replace(/_x([0-9a-f]{4})_/gi, (_whole, hex: string) => String.fromCharCode(parseInt(hex, 16))).replaceAll('\r\n', '\n')
  : text);

// Collects the text of an <si> or <is>, leaving out the pronunciation hints in <rPh>.
function createRichText() {
  let text = '';
  let inText = false;
  let inHint = false;
  return {
    reset() { text = ''; inText = false; inHint = false; },
    open(name: string) {
      if (name === 'rPh') inHint = true;
      else if (name === 't') inText = !inHint;
    },
    text(part: string) { if (inText) text += part; },
    close(name: string) {
      if (name === 'rPh') inHint = false;
      else if (name === 't') inText = false;
    },
    value: () => decodeExcelEscapes(text)
  };
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const rich = createRichText();
  parseXml(xml, {
    open(name) {
      if (name === 'si') rich.reset();
      else rich.open(name);
    },
    text: rich.text,
    close(name) {
      if (name === 'si') strings.push(rich.value());
      else rich.close(name);
    }
  });
  return strings;
}

// Built-in formats with a day in them, including the East Asian ones.
const DATE_FORMAT_IDS = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 36, 50, 51, 52, 53, 54, 57, 58]);

function isDateFormat(code: string): boolean {
  const bare = code.replace(/"[^"]*"|\\.|\[[^\]]*\]|[_*]./g, '').replace(/AM\/PM|A\/P/gi, '').split(';')[0] ?? '';
  // An `m` next to hours or seconds means minutes.
  return /[yd]/i.test(bare) || (/m/i.test(bare) && !/[hs]/i.test(bare));
}

// For each cell style, whether it shows its number as a date.
function parseDateStyles(xml: string): boolean[] {
  const custom = new Map<number, boolean>();
  const styles: boolean[] = [];
  let inCellFormats = false;
  parseXml(xml, {
    open(name, attributes) {
      const id = Number(attributes.get('numFmtId') ?? 0);
      if (name === 'numFmt') custom.set(id, isDateFormat(attributes.get('formatCode') ?? ''));
      else if (name === 'cellXfs') inCellFormats = true;
      else if (name === 'xf' && inCellFormats) styles.push(custom.get(id) ?? DATE_FORMAT_IDS.has(id));
    },
    close(name) { if (name === 'cellXfs') inCellFormats = false; }
  });
  return styles;
}

const DAY_MS = 86_400_000;

function serialToDay(serial: number, date1904: boolean): string | number {
  const days = Math.floor(serial);
  if (days < (date1904 ? 0 : 1) || days > 2_958_465) return serial;
  // Excel's 1900 calendar has a 29 February that never was, so its epoch moves by a day there.
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, days >= 60 ? 30 : 31);
  return new Date(epoch + days * DAY_MS).toISOString().slice(0, 10);
}

interface CellContext {
  readonly strings: readonly string[];
  readonly dateStyles: readonly boolean[];
  readonly date1904: boolean;
}

function cellValue(attributes: Attributes, value: string, inline: string, context: CellContext): CellValue {
  switch (attributes.get('t') ?? 'n') {
    case 's': return value.trim() === '' ? null : context.strings[Number(value)] ?? null;
    case 'inlineStr': return inline;
    case 'str': return decodeExcelEscapes(value);
    case 'b': return value.trim() === '' ? null : ['1', 'true'].includes(value.trim());
    case 'd': return value.slice(0, 10) || null;
    case 'n': {
      const number = Number(value);
      if (value.trim() === '' || !Number.isFinite(number)) return null;
      return context.dateStyles[Number(attributes.get('s') ?? 0)] ? serialToDay(number, context.date1904) : number;
    }
    default: return null;
  }
}

function columnIndex(letters: string): number {
  let index = 0;
  for (const letter of letters.toUpperCase()) index = index * 26 + letter.charCodeAt(0) - 64;
  return index - 1;
}

function parseSheet(name: string, xml: string, context: CellContext): Sheet {
  const rows: CellValue[][] = [];
  const rich = createRichText();
  let row = -1;
  let column = -1;
  let cell: Attributes | null = null;
  let value = '';
  let inValue = false;
  const store = (content: CellValue) => {
    if (content === null) return;
    // Checked for filled cells only: Excel may format cells far outside the data.
    if (!(row >= 0 && row < MAX_ROWS && column >= 0 && column < MAX_COLUMNS)) {
      stop(`The sheet “${name}” has a value outside the first ${MAX_ROWS} rows and ${MAX_COLUMNS} columns. Remove it and retry.`);
    }
    while (rows.length <= row) rows.push([]);
    const cells = rows[row] ?? [];
    while (cells.length < column) cells.push(null);
    cells[column] = content;
  };
  parseXml(xml, {
    open(tag, attributes) {
      if (tag === 'row') {
        row = attributes.has('r') ? Number(attributes.get('r')) - 1 : row + 1;
        column = -1;
      } else if (tag === 'c') {
        const reference = attributes.get('r');
        const match = reference === undefined ? null : /^([a-z]{1,7})(\d{1,9})$/i.exec(reference) ?? stop(DAMAGED);
        column = match ? columnIndex(match[1] ?? '') : column + 1;
        if (match) row = Number(match[2]) - 1;
        cell = attributes;
        value = '';
        rich.reset();
      } else if (cell && tag === 'v') {
        inValue = true;
      } else if (cell) {
        rich.open(tag);
      }
    },
    text(text) {
      if (inValue) value += text;
      else if (cell) rich.text(text);
    },
    close(tag) {
      if (tag === 'v') {
        inValue = false;
      } else if (tag === 'c' && cell) {
        store(cellValue(cell, value, rich.value(), context));
        cell = null;
      } else if (cell) {
        rich.close(tag);
      }
    }
  });
  return { name, rows };
}

const sheetKey = (name: string) => name.trim().toLowerCase();

async function readSheets(bytes: ArrayBuffer, only?: readonly string[]): Promise<Sheet[]> {
  const read = openZip(bytes);
  const main = (await readRelationships(read, '')).find((part) => part.type === 'officeDocument')?.path ?? 'xl/workbook.xml';
  if (main.endsWith('.bin')) stop('Binary Excel files (.xlsb) can’t be read. Save the file as .xlsx and retry.');
  const workbook = await read(main) ?? stop('This file is not an Excel workbook (.xlsx).');
  const listed: { name: string; id: string }[] = [];
  let date1904 = false;
  parseXml(workbook, {
    open(name, attributes) {
      if (name === 'workbookPr') date1904 = ['1', 'true'].includes(attributes.get('date1904') ?? '');
      else if (name === 'sheet') listed.push({ name: attributes.get('name') ?? '', id: attributes.get('id') ?? '' });
    }
  });
  const parts = await readRelationships(read, main);
  const readByType = async (type: string) => {
    const part = parts.find((candidate) => candidate.type === type);
    return (part && await read(part.path)) ?? '';
  };
  const context: CellContext = {
    strings: parseSharedStrings(await readByType('sharedStrings')),
    dateStyles: parseDateStyles(await readByType('styles')),
    date1904
  };
  const wanted = only && new Set(only.map(sheetKey));
  const sheets: Sheet[] = [];
  for (const { name, id } of listed) {
    if (wanted && !wanted.has(sheetKey(name))) continue;
    const part = parts.find((candidate) => candidate.id === id);
    // Chart sheets hold no cells.
    if (part && part.type !== 'worksheet') continue;
    const xml = (part && await read(part.path)) ?? stop(DAMAGED);
    sheets.push(parseSheet(name, xml, context));
  }
  return sheets;
}

// Reads the sheets named in `only`, in workbook order, or all of them. A name that isn't there is left out.
export async function readWorkbook(bytes: ArrayBuffer, only?: readonly string[]): Promise<Result<Sheet[]>> {
  try {
    return { ok: true, value: await readSheets(bytes, only) };
  } catch (error) {
    // Anything unplanned, such as an offset past the end of the file, comes from damaged contents.
    const message = error instanceof Error && error.cause === READABLE ? error.message : DAMAGED;
    return { ok: false, error: { code: 'INVALID_INPUT', message } };
  }
}

export const findSheet = (sheets: readonly Sheet[], name: string): Sheet | null =>
  sheets.find((sheet) => sheetKey(sheet.name) === sheetKey(name)) ?? null;
