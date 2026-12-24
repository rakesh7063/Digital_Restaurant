import ExcelJS from '@protobi/exceljs';
export const headers = [
  'Item code',
  'Category',
  'Dish name',
  'Description',
  'Price',
  'Dietary',
  'Available',
  'Image URL',
  'Preparation minutes',
  'Display order',
];
export const samples = [
  [
    'BRK-01',
    'Breakfast',
    'Ghee Roast Dosa',
    'Potato filling',
    125.5,
    'VEGETARIAN',
    'YES',
    '',
    12,
    1,
  ],
  [
    'DRK-01',
    'Coolers',
    'Mint Lime Soda',
    '',
    45,
    'VEGETARIAN',
    'YES',
    '',
    5,
    2,
  ],
];
export async function workbook(rows: (string | number)[][]) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Menu', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = (
    rows.some((row) => row[10]) ? [...headers, 'Size prices'] : headers
  ).map((header, i) => ({
    header,
    width: [41, 22, 30, 44, 18, 24, 16, 44, 25, 18, 46][i],
  }));
  // Plain strings are shared text cells, including values beginning with =, +, - or @.
  sheet.addRows(rows);
  sheet.getColumn(1).numFmt = '@';
  sheet.getColumn(5).numFmt = '0.00';
  for (let r = 2; r <= 501; r++) {
    for (const [col, list] of [
      [6, 'VEGETARIAN,NON_VEGETARIAN,UNKNOWN'],
      [7, 'YES,NO'],
    ] as const)
      sheet.getCell(r, col).dataValidation = {
        type: 'list',
        formulae: ['"' + list + '"'],
        showErrorMessage: true,
        error: 'Select a value from the list.',
      };
    for (const [col, max] of [
      [5, 9999999999.99],
      [9, 1440],
      [10, 999999],
    ])
      sheet.getCell(r, col).dataValidation = {
        type: col === 5 ? 'decimal' : 'whole',
        operator: 'between',
        formulae: [col === 5 ? 0.01 : 0, max],
        allowBlank: col !== 5,
        showErrorMessage: true,
        error: 'Enter a value within the allowed range.',
      };
  }
  const help = book.addWorksheet('Instructions');
  help.getColumn(1).width = 115;
  for (const note of [
    'TadkaTap   /   Menu workbook',
    'Keep the Menu header. Replace sample rows before uploading. Use up to 500 dishes per file.',
    'Required fields are item code, category, dish name, price, dietary and available.',
    'Keep existing codes unchanged. New codes use 1–64 letters or digits, dots, hyphens and underscores. Start with a letter or digit.',
    'Use a unique dish name per category. New categories require approval in the preview.',
    'Price in INR must be positive with at most two decimal places. Use the dropdowns for dietary and availability.',
    'Optional fields are description, HTTPS image URL, preparation minutes (0–1440) and display order (0–999999, lowest first).',
    'Blank optional cells clear those values. Missing dishes stay unchanged. Sizes and extras are preserved.',
    'Paste values only. Formulas and macros are unsupported.',
  ])
    help.addRow([note]);
  for (const page of [sheet, help]) {
    const first = page.getRow(1);
    first.height = 27;
    first.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    first.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF105852' },
    };
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}
