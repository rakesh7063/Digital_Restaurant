import { BadRequestException } from '@nestjs/common';
import { fromBufferPromise } from 'yauzl';
import { SaxesParser } from 'saxes';
import { crc32 } from 'node:zlib';
import { headers } from './workbook';

export const maxBytes = 2 * 1024 * 1024;
function fail(
  message = 'Malformed workbook. Use the TadkaTap template.',
): never {
  throw new BadRequestException(message);
}
// Never extract files or expand Excel style, merge or validation ranges.
async function archive(data: Buffer) {
  if (data.length > maxBytes || data.readUInt32LE(0) !== 0x04034b50) fail();
  const zip = await fromBufferPromise(data, {
    lazyEntries: true,
    strictFileNames: true,
  });
  const files = new Map<string, string>();
  let remaining = 12 * 1024 * 1024;
  try {
    if (zip.entryCount > 64) fail('Too many workbook parts.');
    for await (const entry of zip.eachEntry()) {
      const name = entry.fileName;
      if (name.endsWith('/') && !entry.uncompressedSize) continue;
      if (
        !/\.(xml|rels)$/i.test(name) ||
        /vba|macrosheet|activeX|embeddings|externalLinks/i.test(name) ||
        entry.isEncrypted() ||
        files.has(name)
      )
        fail(
          'Only plain XLSX files without macros or attachments are supported.',
        );
      if (entry.uncompressedSize > remaining)
        fail('Workbook exceeds the expanded size limit.');
      const chunks: Buffer[] = [];
      const stream = await zip.openReadStreamPromise(entry);
      for await (const chunk of stream) {
        remaining -= chunk.length;
        if (remaining < 0) fail();
        chunks.push(chunk);
      }
      const bytes = Buffer.concat(chunks);
      if (
        bytes.length !== entry.uncompressedSize ||
        crc32(bytes) !== entry.crc32
      )
        fail();
      files.set(name, new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    }
  } finally {
    zip.close();
  }
  return files;
}
type Cell = { column: number; type: string; value: string };
export async function readWorkbook(data: Buffer) {
  try {
    const parts = await archive(data);
    const strings: string[] = [];
    const sheets = new Map<string, Map<number, Cell[]>>();
    const names = new Map<string, string>();
    const targets = new Map<string, string>();
    if (
      !parts
        .get('[Content_Types].xml')
        ?.includes('spreadsheetml.sheet.main+xml') ||
      !parts.has('_rels/.rels')
    )
      fail();
    for (const [path, xml] of parts) {
      const rows = new Map<number, Cell[]>();
      const worksheet = /^xl\/worksheets\/sheet\d+\.xml$/.test(path);
      if (worksheet) sheets.set(path, rows);
      const parser = new SaxesParser({ xmlns: true });
      let row = 0,
        cell: Cell | undefined,
        shared: string | undefined,
        depth = 0,
        count = 0;
      const stack: string[] = [];
      parser.on('doctype', () => fail());
      parser.on('opentag', (tag) => {
        const name = tag.local,
          a = tag.attributes;
        if (++depth > 64 || ++count > 60000) fail();
        stack.push(name);
        // Conditional formatting is display metadata. Never evaluate it or read it as cell data.
        const formatting =
          worksheet &&
          !cell &&
          name === 'formula' &&
          stack.at(-2) === 'cfRule' &&
          stack.at(-3) === 'conditionalFormatting';
        if (
          !formatting &&
          ['f', 'formula', 'arrayFormula', 'definedNameX'].includes(name)
        )
          fail('Formulas are unsupported. Paste values only.');
        if (
          /macroEnabled|vbaProject|macroSheet/i.test(a.ContentType?.value ?? '')
        )
          fail('Macros are unsupported.');
        if (
          name === 'Relationship' &&
          a.TargetMode?.value === 'External' &&
          !a.Type?.value.endsWith('/hyperlink')
        )
          fail();
        if (
          path === 'xl/_rels/workbook.xml.rels' &&
          name === 'Relationship' &&
          a.Type.value.endsWith('/worksheet')
        ) {
          if (targets.has(a.Id.value)) fail();
          targets.set(
            a.Id.value,
            a.Target.value.startsWith('/')
              ? a.Target.value.slice(1)
              : 'xl/' + a.Target.value,
          );
        }
        if (path === 'xl/workbook.xml' && name === 'sheet') {
          const id = Object.values(a).find(
            (attr) => attr.local === 'id',
          )?.value;
          if (
            !id ||
            names.has(a.name.value) ||
            !['Menu', 'Sample Menu', 'Instructions'].includes(a.name.value)
          )
            fail('Use Menu or Sample Menu and optionally Instructions.');
          names.set(a.name.value, id);
        }
        if (path === 'xl/sharedStrings.xml' && name === 'si') shared = '';
        if (!worksheet) return;
        if (name === 'row') {
          row = Number(a.r.value);
          if (!Number.isInteger(row) || row < 1 || rows.has(row)) fail();
          if (row > 501) fail('Limit is 500 dishes in rows 2–501.');
          rows.set(row, []);
        }
        if (name === 'c') {
          const ref = /^([A-K])([1-9]\d*)$/.exec(a.r.value);
          if (!ref || Number(ref[2]) !== row || cell)
            fail('Keep cells in columns A–K.');
          const column = ref[1].charCodeAt(0) - 65;
          if (rows.get(row)?.some((c) => c.column === column)) fail();
          cell = { column, type: a.t?.value ?? 'n', value: '' };
          rows.get(row)!.push(cell);
        }
      });
      function content(text: string) {
        const current = stack.at(-1);
        if (shared !== undefined && current === 't') shared += text;
        if (cell && (current === 'v' || current === 't')) cell.value += text;
      }
      parser.on('text', content);
      parser.on('cdata', content);
      parser.on('closetag', (tag) => {
        depth--;
        stack.pop();
        if (tag.local === 'si' && shared !== undefined) {
          strings.push(shared);
          shared = undefined;
        }
        if (tag.local === 'c') cell = undefined;
        if (tag.local === 'row') row = 0;
      });
      parser.write(xml).close();
    }
    if (names.has('Menu') && names.has('Sample Menu'))
      fail('Keep just one menu sheet.');
    const menu = sheets.get(
      targets.get(names.get('Menu') ?? names.get('Sample Menu') ?? '') ?? '',
    );
    if (!menu || names.size !== sheets.size) fail('Missing Menu worksheet.');
    const result: { line: number; values: string[] }[] = [];
    let budget = 4 * 1024 * 1024;
    function decode(line: number, cells: Cell[]) {
      const values: string[] = Array(headers.length).fill('');
      for (const c of cells) {
        if (!c.value) continue;
        if (!['s', 'inlineStr', 'n', 'str', 'b'].includes(c.type))
          fail('Unsupported cell on row ' + line + '. Paste plain values.');
        const v = c.type === 's' ? strings[Number(c.value)] : c.value;
        if (v === undefined || (budget -= v.length) < 0 || v.length > 32767)
          fail();
        values[c.column] = v;
      }
      return values;
    }
    const heading = decode(1, menu.get(1) ?? []).map((value) =>
      value
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .replace(/^price \(inr\)$/, 'price')
        .replace(/^preparation time \(min\)$/, 'preparation minutes'),
    );
    const order = headers.map((h) => heading.indexOf(h.toLowerCase()));
    const missing = headers.filter((_, i) => order[i] < 0);
    if (missing.length)
      fail(
        'Row 1 must include each heading once. Missing: ' + missing.join(', '),
      );
    if (heading.length > headers.length && heading[10] !== 'size prices')
      fail('Unknown column K.');
    if (heading[10] === 'size prices') order.push(10);
    for (const [line, cells] of menu) {
      if (line === 1) continue;
      const row = decode(line, cells);
      if (row[10] && order.length === 10) fail('Missing size prices header.');
      if (row.some((v) => v.trim()))
        result.push({ line, values: order.map((i) => row[i]) });
    }
    if (!result.length) fail('Include a header and at least one dish.');
    return result;
  } catch (e) {
    if (e instanceof BadRequestException) throw e;
    return fail();
  }
}
