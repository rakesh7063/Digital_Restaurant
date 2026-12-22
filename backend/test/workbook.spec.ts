import ExcelJS from '@protobi/exceljs';
import { workbook, samples, headers } from '../src/modules/menu/workbook';
import { readWorkbook } from '../src/modules/menu/read-workbook';
test('template and 500 row limit', async () => {
  const data = await workbook(samples);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Uint8Array.from(data).buffer);
  expect(book.getWorksheet('Instructions')).toBeDefined();
  expect(book.getWorksheet('Menu')?.getCell('F501').dataValidation.type).toBe(
    'list',
  );
  expect(
    await readWorkbook(await workbook(Array(500).fill(samples[0]))),
  ).toHaveLength(500);
  await expect(
    readWorkbook(await workbook(Array(501).fill(samples[0]))),
  ).rejects.toThrow('500');
});
test('reject formula cells and malformed workbooks', async () => {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Menu');
  sheet.addRow(headers);
  sheet.addRow(samples[0]);
  sheet.getCell('E2').value = { formula: '1+1', result: 2 };
  await expect(
    readWorkbook(Buffer.from(await book.xlsx.writeBuffer())),
  ).rejects.toThrow('Formulas');
  await expect(readWorkbook(Buffer.from('broken'))).rejects.toThrow(
    'Malformed',
  );
});

test('Sample Menu maps reordered INR and preparation columns and rejects ambiguous headers', async () => {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Sample Menu');
  sheet.addConditionalFormatting({
    ref: 'A2:A19',
    rules: [
      {
        type: 'expression',
        priority: 1,
        formulae: ['AND(A2<>"",COUNTIF($A$2:$A$19,A2)>1)'],
        style: { font: { bold: true } },
      },
    ],
  });
  sheet.addRow([
    'Item Code',
    'Category',
    'Dish Name',
    'Price (INR)',
    'Dietary',
    'Available',
    'Description',
    'Image URL',
    'Preparation Time (min)',
    'Display Order',
  ]);
  sheet.addRow([
    'D010',
    'Pizza',
    'Margherita Pizza',
    299,
    'VEGETARIAN',
    'No',
    'Basil',
    '',
    15,
    3,
  ]);
  const read = async () =>
    readWorkbook(Buffer.from(await book.xlsx.writeBuffer()));
  expect(await read()).toEqual([
    {
      line: 2,
      values: [
        'D010',
        'Pizza',
        'Margherita Pizza',
        'Basil',
        '299',
        'VEGETARIAN',
        'No',
        '',
        '15',
        '3',
      ],
    },
  ]);
  sheet.getCell('G1').value = 'Price';
  await expect(read()).rejects.toThrow('Description');
  sheet.getCell('G1').value = 'Description';
  book.addWorksheet('Menu').addRow(headers);
  await expect(read()).rejects.toThrow('one menu sheet');
});
