import { deflateRawSync } from 'node:zlib';

export interface ZipFile {
  readonly name: string;
  readonly content: string | Uint8Array;
  readonly deflate?: boolean;
  // Overrides that make a broken or unsupported file.
  readonly flags?: number;
  readonly method?: number;
  readonly declaredSize?: number;
}

// Writes no checksums: the reader doesn't check them.
export function zip(files: readonly ZipFile[], { entryCount = files.length } = {}): ArrayBuffer {
  const locals: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name);
    const content = Buffer.from(file.content);
    const packed = file.deflate === false ? content : deflateRawSync(content);
    const method = file.method ?? (file.deflate === false ? 0 : 8);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(file.flags ?? 0, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(file.declaredSize ?? content.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, packed);
    directory.push(central, name);
    offset += 30 + name.length + packed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entryCount, 8);
  end.writeUInt16LE(entryCount, 10);
  end.writeUInt32LE(Buffer.concat(directory).length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, ...directory, end])).buffer;
}

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const escapeXml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

// A cell is a value, or `{ xml }` for a whole <c> element written by hand.
export type FixtureCell = string | number | boolean | null | { readonly xml: string };
export interface FixtureOptions {
  readonly sharedStrings?: string;
  readonly styles?: string;
  readonly workbookPr?: string;
  readonly targets?: Readonly<Record<string, string>>;
  readonly extra?: readonly ZipFile[];
}

export function columnName(index: number): string {
  return (index >= 26 ? columnName(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26));
}

function cellXml(cell: FixtureCell | undefined, reference: string): string {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'object') return cell.xml;
  if (typeof cell === 'number') return `<c r="${reference}"><v>${cell}</v></c>`;
  if (typeof cell === 'boolean') return `<c r="${reference}" t="b"><v>${Number(cell)}</v></c>`;
  return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>`;
}

export const sheetXml = (rows: readonly (readonly FixtureCell[])[]) => `<?xml version="1.0" encoding="UTF-8"?><worksheet><sheetData>${
  rows.map((row, index) => `<row r="${index + 1}">${row.map((cell, column) => cellXml(cell, `${columnName(column)}${index + 1}`)).join('')}</row>`).join('')
}</sheetData></worksheet>`;

export function xlsx(sheets: Readonly<Record<string, readonly (readonly FixtureCell[])[] | string>>, options: FixtureOptions = {}): ArrayBuffer {
  const names = Object.keys(sheets);
  const files: ZipFile[] = [
    { name: '_rels/.rels', content: `<Relationships><Relationship Id="r1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`, deflate: false },
    {
      name: 'xl/workbook.xml',
      content: `<workbook xmlns:r="${REL}">${options.workbookPr ?? ''}<sheets>${names.map((name, index) => `<sheet name="${escapeXml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')}</sheets></workbook>`
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: `<Relationships>${names.map((name, index) => `<Relationship Id="rId${index + 1}" Type="${REL}/worksheet" Target="${options.targets?.[name] ?? `worksheets/sheet${index + 1}.xml`}"/>`).join('')
      }<Relationship Id="s1" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="s2" Type="${REL}/styles" Target="/xl/styles.xml"/></Relationships>`
    },
    ...names.map((name, index): ZipFile => {
      const rows = sheets[name] ?? [];
      return { name: `xl/worksheets/sheet${index + 1}.xml`, content: typeof rows === 'string' ? rows : sheetXml(rows), deflate: index % 2 === 0 };
    }),
    ...(options.sharedStrings ? [{ name: 'xl/sharedStrings.xml', content: options.sharedStrings }] : []),
    ...(options.styles ? [{ name: 'xl/styles.xml', content: options.styles }] : []),
    ...(options.extra ?? [])
  ];
  return zip(files);
}
