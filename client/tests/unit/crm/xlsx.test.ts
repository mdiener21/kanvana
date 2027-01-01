import { describe, expect, it } from 'vitest';
import { readWorkbook } from '../../../src/modules/crm/xlsx.ts';
import { unwrap, expectFailure } from './api-harness.ts';
import { sheetXml, xlsx, zip } from './xlsx-fixture.ts';
import type { FixtureOptions } from './xlsx-fixture.ts';

const cell = (attributes: string, inner = '') => ({ xml: `<c ${attributes}>${inner}</c>` });
const rowsOf = async (sheet: Parameters<typeof sheetXml>[0] | string, options?: FixtureOptions) =>
  unwrap(await readWorkbook(xlsx({ Data: sheet }, options)))[0]?.rows;

describe('readWorkbook', () => {
  it('reads stored and deflated sheets by name in workbook order', async () => {
    const sheets = unwrap(await readWorkbook(xlsx({ First: [['a', 1]], 'R&D "x"': [[true]] })));
    expect(sheets).toEqual([{ name: 'First', rows: [['a', 1]] }, { name: 'R&D "x"', rows: [[true]] }]);
  });

  it('parses only the sheets asked for, so a broken other sheet does no harm', async () => {
    const bytes = xlsx({ Broken: '<worksheet><unclosed', Data: [[1]] });
    expect(unwrap(await readWorkbook(bytes, ['data', 'Absent']))).toEqual([{ name: 'Data', rows: [[1]] }]);
    expectFailure(await readWorkbook(bytes), 'INVALID_INPUT', /damaged/);
  });

  it.each(['/xl/worksheets/sheet1.xml', 'worksheets/sheet1.xml', './worksheets/../worksheets/sheet1.xml'])('follows the sheet target %s', async (target) => {
    expect(await rowsOf([[7]], { targets: { Data: target } })).toEqual([[7]]);
  });

  it('joins rich-text runs and leaves out phonetic hints', async () => {
    const sharedStrings = '<sst><si><t>plain</t></si><si><r><t>Example </t></r><r><rPr><b/></rPr><t>University</t></r><rPh sb="0" eb="1"><t>hint</t></rPh><phoneticPr/></si><si/></sst>';
    const rows = [[cell('r="A1" t="s"', '<v>1</v>'), cell('r="B1" t="s"', '<v>0</v>'), cell('r="C1" t="s"', '<v>2</v>'), cell('r="D1" t="s"', '<v>99</v>')]];
    expect(await rowsOf(rows, { sharedStrings })).toEqual([['Example University', 'plain', '']]);
  });

  it('decodes entities once, CDATA, comments, prefixes and Excel escapes', async () => {
    const xml = `<?xml version="1.0"?><x:worksheet xmlns:x="urn:x"><!-- <x:c> --><x:sheetData><x:row r="1">
      <x:c r="A1" t="inlineStr"><x:is><x:t>a &amp;lt; &#228;&#xE4; &quot;</x:t></x:is></x:c>
      <x:c r='B1' t='inlineStr'><x:is><x:t><![CDATA[<b> &amp;]]></x:t></x:is></x:c>
      <x:c r="C1" t="inlineStr" note="a > b"><x:is><x:t>one_x000D_&#10;two _x005F_x0041_</x:t></x:is></x:c>
    </x:row></x:sheetData></x:worksheet>`;
    expect(await rowsOf(xml)).toEqual([['a &lt; ää "', '<b> &amp;', 'one\ntwo _x0041_']]);
  });

  it('reads formula results, booleans and errors', async () => {
    expect(await rowsOf([[
      cell('r="A1" t="str"', '<f>A2&amp;"x"</f><v>text</v>'), cell('r="B1"', '<f>1+1</f><v>2</v>'), cell('r="C1"', '<f>1+1</f>'),
      cell('r="D1" t="e"', '<v>#N/A</v>'), cell('r="E1" t="b"', '<v>0</v>'), cell('r="F1"', '<f>1</f><v></v>'), cell('r="G1"', '<v>1.5E3</v>')
    ]])).toEqual([['text', 2, null, null, false, null, 1500]]);
  });

  it('keeps gaps and places cells without a reference after the previous one', async () => {
    const xml = '<worksheet><sheetData><row r="2"><c r="C2"><v>1</v></c><c><v>2</v></c></row><row><c><v>3</v></c></row></sheetData></worksheet>';
    expect(await rowsOf(xml)).toEqual([[], [null, null, 1, 2], [3]]);
  });

  describe('dates', () => {
    const formats = ['yyyy\\-mm\\-dd', '[$-407]d. mmmm yyyy;@', 'mmm', '0.0 "day"', '[Red]#,##0', 'h:mm AM/PM', '[h]:mm:ss', 'General'];
    const styles = `<styleSheet><numFmts>${formats.map((code, index) => `<numFmt numFmtId="${164 + index}" formatCode="${code.replaceAll('"', '&quot;')}"/>`).join('')
    }</numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="20"/>${formats.map((_code, index) => `<xf numFmtId="${164 + index}"/>`).join('')}</cellXfs></styleSheet>`;
    const serial = (value: number, style = 1) => [cell(`s="${style}"`, `<v>${value}</v>`)];

    it('tells date formats from number and time formats', async () => {
      const column = await rowsOf([0, 1, 2, ...formats.map((_code, index) => index + 3)].map((style) => serial(46388, style)), { styles });
      expect(column?.flat()).toEqual([46388, '2027-01-01', 46388, '2027-01-01', '2027-01-01', '2027-01-01', 46388, 46388, 46388, 46388, 46388]);
    });

    it('counts from 1900 with its false leap day, and drops the time', async () => {
      const days = await rowsOf([1, 59, 61, 46388.75, 0.5, -1].map((value) => serial(value)), { styles });
      expect(days?.flat()).toEqual(['1900-01-01', '1900-02-28', '1900-03-01', '2027-01-01', 0.5, -1]);
    });

    it('counts from 1904 when the workbook says so', async () => {
      const days = await rowsOf([0, 44926].map((value) => serial(value)), { styles, workbookPr: '<workbookPr date1904="1"/>' });
      expect(days?.flat()).toEqual(['1904-01-01', '2027-01-01']);
    });

    it('reads ISO date cells', async () => {
      expect(await rowsOf([[cell('t="d"', '<v>2027-01-31T00:00:00</v>')]])).toEqual([['2027-01-31']]);
    });
  });

  describe('bad files', () => {
    const read = (bytes: ArrayBuffer) => readWorkbook(bytes);
    const buffer = (...bytes: number[]) => new Uint8Array([...bytes, ...new Array(600).fill(0)]).buffer;

    it('refuses what is not a workbook', async () => {
      expectFailure(await read(new ArrayBuffer(0)), 'INVALID_INPUT', /not an Excel file/);
      expectFailure(await read(buffer(1, 2, 3, 4)), 'INVALID_INPUT', /not an Excel file/);
      expectFailure(await read(zip([{ name: 'readme.txt', content: 'hi' }])), 'INVALID_INPUT', /not an Excel workbook/);
    });

    it('names password protection, both as an OLE file and as an encrypted zip', async () => {
      expectFailure(await read(buffer(0xd0, 0xcf, 0x11, 0xe0)), 'INVALID_INPUT', /password/);
      expectFailure(await read(zip([{ name: 'xl/workbook.xml', content: 'x', flags: 1 }])), 'INVALID_INPUT', /password/);
    });

    it('refuses zip64', async () => {
      expectFailure(await read(zip([{ name: 'a', content: 'x' }], { entryCount: 0xffff })), 'INVALID_INPUT', /too large/);
      expectFailure(await read(zip([{ name: 'a', content: 'x', declaredSize: 0xffffffff }])), 'INVALID_INPUT', /too large/);
    });

    it('refuses a file that unpacks past the cap', async () => {
      expectFailure(await read(zip([{ name: 'xl/workbook.xml', content: 'x', declaredSize: 101 * 1024 * 1024 }])), 'INVALID_INPUT', /too large/);
    });

    it('stops inflating once a part is bigger than it claims', async () => {
      expectFailure(await read(zip([{ name: 'xl/workbook.xml', content: ' '.repeat(5_000_000), declaredSize: 10 }])), 'INVALID_INPUT', /damaged/);
    });

    it('reports cut-off files, unknown compression and corrupt data as damaged', async () => {
      const good = xlsx({ Data: [[1]] });
      expectFailure(await read(good.slice(0, good.byteLength - 30)), 'INVALID_INPUT', /damaged/);
      expectFailure(await read(zip([{ name: 'xl/workbook.xml', content: 'x', method: 12 }])), 'INVALID_INPUT', /damaged/);
      expectFailure(await read(zip([{ name: 'xl/workbook.xml', content: 'not deflated', deflate: false, method: 8 }])), 'INVALID_INPUT', /damaged/);
    });

    it('refuses a DOCTYPE', async () => {
      expectFailure(await readWorkbook(xlsx({ Data: '<!DOCTYPE x [<!ENTITY a "b">]><worksheet/>' })), 'INVALID_INPUT', /damaged/);
    });

    it('refuses values far outside the sheet but ignores formatted empty cells there', async () => {
      expect(await rowsOf([[1, cell('r="XFD1048576" s="1"')]])).toEqual([[1]]);
      expectFailure(await readWorkbook(xlsx({ Data: [[cell('r="A1048576"', '<v>1</v>')]] })), 'INVALID_INPUT', /“Data” has a value outside/);
      expectFailure(await readWorkbook(xlsx({ Data: [[cell('r="XFD1"', '<v>1</v>')]] })), 'INVALID_INPUT', /outside/);
      expectFailure(await readWorkbook(xlsx({ Data: [[cell('r="A0"', '<v>1</v>')]] })), 'INVALID_INPUT', /outside/);
    });
  });
});
